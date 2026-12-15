import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import type { DiffSource } from "../shared/ramo-types.ts";
import type { RepoActionTable } from "./actions/action-registry.ts";
import type { RepoGit } from "./actions/action-types.ts";
import { assertCommitHash, assertRepoFilePath, assertRevision, assertStashRef } from "./git-args.ts";
import { readBlame } from "./git-blame.ts";
import { readFileDiff, readStashFiles } from "./git-diff.ts";
import { readCommitDetail, readCommitPage, readFileHistory } from "./git-log.ts";
import { readRefsSnapshot } from "./git-refs.ts";
import type { GitRunner } from "./git-runner.ts";
import { readWorkingStatus } from "./git-status.ts";
import { readRebasePlan } from "./interactive-rebase.ts";
import { assertTrustedRequest, readIntParam, readJsonBody, sendJson, sendText } from "./http-helpers.ts";
import { InvalidParamError, RamoError } from "./ramo-errors.ts";
import type { RepoRegistry } from "./repo-registry.ts";
import type { StaticAssetReader } from "./static-files.ts";

const DIFF_SOURCES: readonly DiffSource[] = ["commit", "staged", "unstaged", "stash"];

export interface RamoApiDependencies {
  runner: GitRunner;
  registry: RepoRegistry;
  actions: RepoActionTable;
  assets: StaticAssetReader;
  homeFolder: string;
  log: (event: Record<string, unknown>) => void;
}

type RouteHandler = (deps: RamoApiDependencies, url: URL, request: IncomingMessage) => Promise<unknown>;

/** Rotas por "MÉTODO /caminho". Rotas de repo pedem ?repo= (GET) ou {repo} (POST), sempre de um repo aberto. */
const ROUTES: Readonly<Record<string, RouteHandler>> = {
  "GET /api/saude": async () => ({ ok: true }),
  "GET /api/repos": async (deps) => ({ repos: await deps.registry.list(), home: deps.homeFolder }),
  "GET /api/repos/descobrir": async (deps) => ({ repos: await deps.registry.discover(deps.homeFolder) }),
  "POST /api/repos": async (deps, _url, request) => deps.registry.open((await readJsonBody(request)).caminho),
  "POST /api/repos/remover": async (deps, _url, request) => deps.registry.remove(String((await readJsonBody(request)).caminho)).then(() => ({ ok: true })),
  "POST /api/repos/iniciar": async (deps, _url, request) => deps.registry.init((await readJsonBody(request)).caminho),
  "POST /api/repos/clonar": async (deps, _url, request) => {
    const body = await readJsonBody(request);
    return deps.registry.clone(body.url, body.destino);
  },
  "GET /api/commits": async (deps, url) => {
    const page = { limit: readIntParam(url, "limite", 400, 1, 20000), skip: readIntParam(url, "pular", 0, 0, 10_000_000) };
    return { commits: await readCommitPage(deps.runner, await repoFromQuery(deps, url), page) };
  },
  "GET /api/refs": async (deps, url) => readRefsSnapshot(deps.runner, await repoFromQuery(deps, url)),
  "GET /api/status": async (deps, url) => readWorkingStatus(deps.runner, await repoFromQuery(deps, url)),
  "GET /api/commit": async (deps, url) => readCommitDetail(deps.runner, await repoFromQuery(deps, url), assertCommitHash(url.searchParams.get("hash"), "hash")),
  "GET /api/stash": async (deps, url) => ({ files: await readStashFiles(deps.runner, await repoFromQuery(deps, url), assertStashRef(url.searchParams.get("stash"), "stash")) }),
  "GET /api/historico": async (deps, url) => ({ commits: await readFileHistory(deps.runner, await repoFromQuery(deps, url), assertRepoFilePath(url.searchParams.get("caminho"), "caminho")) }),
  "GET /api/blame": async (deps, url) => {
    const revision = url.searchParams.get("revisao");
    const path = assertRepoFilePath(url.searchParams.get("caminho"), "caminho");
    return readBlame(deps.runner, await repoFromQuery(deps, url), path, revision === null ? undefined : assertRevision(revision, "revisao"));
  },
  "GET /api/rebase-plano": async (deps, url) => {
    const repo = await repoFromQuery(deps, url);
    return readRebasePlan((args, options) => deps.runner.run(repo, args, options), assertRevision(url.searchParams.get("base"), "base"));
  },
  "GET /api/diff": async (deps, url) => ({ diff: await readDiffFromQuery(deps, url) }),
  "POST /api/acao": runRepoAction,
};

/**
 * Listener HTTP do app: /api/* para o git, o resto é o build do front.
 * Ex.: http.createServer(createRamoListener(deps)).listen(8480, "127.0.0.1")
 */
export function createRamoListener(deps: RamoApiDependencies): RequestListener {
  return (request, response) => {
    routeRequest(deps, request, response).catch((error: unknown) => sendError(deps, response, error));
  };
}

async function routeRequest(deps: RamoApiDependencies, request: IncomingMessage, response: ServerResponse): Promise<void> {
  const url = new URL(request.url ?? "/", "http://localhost");
  if (!url.pathname.startsWith("/api/")) return sendStatic(deps.assets, url.pathname, response);
  assertTrustedRequest(request);
  const handler = ROUTES[`${request.method ?? "GET"} ${url.pathname}`];
  if (handler === undefined) return sendJson(response, 404, { erro: `rota desconhecida: ${request.method} ${url.pathname}` });
  sendJson(response, 200, await handler(deps, url, request));
}

async function repoFromQuery(deps: RamoApiDependencies, url: URL): Promise<string> {
  return deps.registry.resolve(url.searchParams.get("repo"));
}

async function readDiffFromQuery(deps: RamoApiDependencies, url: URL): Promise<string> {
  const repo = await repoFromQuery(deps, url);
  const source = url.searchParams.get("origem") as DiffSource;
  if (!DIFF_SOURCES.includes(source)) throw new InvalidParamError("origem", source, DIFF_SOURCES.join(" | "));
  const path = assertRepoFilePath(url.searchParams.get("caminho"), "caminho");
  const revisionParam = url.searchParams.get("revisao");
  const revision = revisionParam === null ? undefined : source === "stash" ? assertStashRef(revisionParam, "revisao") : assertRevision(revisionParam, "revisao");
  const parents = (url.searchParams.get("pais") ?? "").split(",").filter(Boolean).map((hash) => assertCommitHash(hash, "pais"));
  return readFileDiff(deps.runner, repo, { source, path, revision, parents, untracked: url.searchParams.get("naoRastreado") === "1" });
}

async function runRepoAction(deps: RamoApiDependencies, _url: URL, request: IncomingMessage): Promise<unknown> {
  const body = await readJsonBody(request);
  const repo = await deps.registry.resolve(body.repo);
  const action = typeof body.acao === "string" ? deps.actions[body.acao] : undefined;
  if (action === undefined) throw new InvalidParamError("acao", body.acao, Object.keys(deps.actions).join(" | "));
  const git: RepoGit = (args, options) => deps.runner.run(repo, args, options);
  const started = Date.now();
  const output = await action(git, body);
  deps.log({ evento: "acao_git", acao: body.acao, repo, ms: Date.now() - started });
  return { ok: true, output: output.trim() };
}

async function sendStatic(assets: StaticAssetReader, pathname: string, response: ServerResponse): Promise<void> {
  // Qualquer rota que não é arquivo cai no index.html (app de página única).
  const asset = (await assets.read(pathname)) ?? (await assets.read("/index.html"));
  if (asset === null) return sendText(response, 503, "build do front não encontrado: rode `npm run build`", "text/plain");
  const cache = pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache";
  response.writeHead(200, { "content-type": asset.contentType, "cache-control": cache });
  response.end(asset.body);
}

function sendError(deps: RamoApiDependencies, response: ServerResponse, error: unknown): void {
  const status = error instanceof RamoError ? error.httpStatus : error instanceof RangeError ? 400 : 500;
  const message = error instanceof Error ? error.message : String(error);
  if (status === 500) deps.log({ nivel: "erro", evento: "falha_na_requisicao", mensagem: message });
  if (!response.headersSent) sendJson(response, status, { erro: message });
}
