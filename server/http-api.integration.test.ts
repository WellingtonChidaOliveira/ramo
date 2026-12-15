import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import type { CommitSummary, RefsSnapshot, WorkingStatus } from "../shared/ramo-types.ts";
import { NodeGitRunner } from "./git-runner.ts";
import { createRamoListener } from "./http-api.ts";
import { createRepoActions } from "./actions/action-registry.ts";
import { JsonRepoListFile, NodeFolderBrowser, NodeRebaseScratch } from "./node-repo-storage.ts";
import { RepoRegistry } from "./repo-registry.ts";
import type { StaticAssetReader } from "./static-files.ts";

/** Sem build do front nos testes. */
class NoAssets implements StaticAssetReader {
  async read(): Promise<null> {
    return null;
  }
}

const TEN_LINES = Array.from({ length: 10 }, (_, index) => `linha ${index + 1}`);

function git(repo: string, ...args: string[]): string {
  return execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" });
}

function makeRepo(root: string): string {
  const repo = join(root, "proj");
  execFileSync("git", ["init", "-q", "-b", "main", repo]);
  for (const [key, value] of [["user.name", "Teste"], ["user.email", "t@x"], ["commit.gpgsign", "false"]]) git(repo, "config", key, value);
  writeFileSync(join(repo, "a.txt"), TEN_LINES.join("\n") + "\n");
  git(repo, "add", ".");
  git(repo, "commit", "-q", "-m", "Primeiro");
  git(repo, "switch", "-q", "-c", "feature");
  writeFileSync(join(repo, "b.txt"), "b\n");
  git(repo, "add", ".");
  git(repo, "commit", "-q", "-m", "Feature");
  git(repo, "switch", "-q", "main");
  git(repo, "merge", "-q", "--no-ff", "--no-edit", "feature");
  return repo;
}

describe("API HTTP com git de verdade", () => {
  let root: string;
  let repo: string;
  let server: Server;
  let baseUrl: string;

  before(async () => {
    root = mkdtempSync(join(realpathSync(tmpdir()), "ramo-teste-"));
    repo = makeRepo(root);
    const runner = new NodeGitRunner();
    const registry = new RepoRegistry(runner, new JsonRepoListFile(join(root, "repos.json")), new NodeFolderBrowser());
    server = createServer(createRamoListener({ runner, registry, actions: createRepoActions(new NodeRebaseScratch()), assets: new NoAssets(), homeFolder: root, log: () => undefined }));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(() => {
    // Sem isso o node --test trava: o fetch mantém conexões keep-alive abertas.
    server.closeAllConnections();
    server.close();
    rmSync(root, { recursive: true, force: true });
  });

  const get = async <T,>(path: string): Promise<T> => (await fetch(baseUrl + path)).json() as Promise<T>;
  const post = (path: string, body: unknown, headers: Record<string, string> = { "x-ramo": "1" }) =>
    fetch(baseUrl + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  const action = async (acao: string, params: Record<string, unknown> = {}) => {
    const response = await post("/api/acao", { repo, acao, ...params });
    assert.equal(response.status, 200, `${acao}: ${await response.clone().text()}`);
  };

  it("recusa POST sem x-ramo e repo que não foi aberto", async () => {
    assert.equal((await post("/api/repos", { caminho: repo }, {})).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/status?repo=${encodeURIComponent(repo)}`)).status, 404);
  });

  it("abre o repo e lista commits do merge em ordem topológica, com refs", async () => {
    assert.equal((await post("/api/repos", { caminho: repo })).status, 200);
    const { commits } = await get<{ commits: CommitSummary[] }>(`/api/commits?repo=${encodeURIComponent(repo)}`);
    assert.deepEqual(commits.map((commit) => commit.subject), ["Merge branch 'feature'", "Feature", "Primeiro"]);
    assert.equal(commits[0].parents.length, 2);
    const refs = await get<RefsSnapshot>(`/api/refs?repo=${encodeURIComponent(repo)}`);
    assert.equal(refs.currentBranch, "main");
    assert.deepEqual(refs.refs.map((ref) => ref.shortName).sort(), ["feature", "main"]);
  });

  it("prepara só um trecho do arquivo e faz commit dele", async () => {
    const changed = [...TEN_LINES];
    changed[0] = "LINHA 1";
    changed[9] = "LINHA 10";
    writeFileSync(join(repo, "a.txt"), changed.join("\n") + "\n");
    // Com 10 linhas e 3 de contexto, as mudanças nas pontas viram 2 hunks.
    await action("stage-hunk", { caminho: "a.txt", hunk: 0 });
    const status = await get<WorkingStatus>(`/api/status?repo=${encodeURIComponent(repo)}`);
    assert.deepEqual(status.files.map((file) => [file.path, file.indexStatus, file.worktreeStatus]), [["a.txt", "M", "M"]]);
    await action("commit", { mensagem: "Só o começo" });
    assert.match(git(repo, "show", "HEAD", "--format="), /\+LINHA 1\n/);
    assert.doesNotMatch(git(repo, "show", "HEAD", "--format="), /LINHA 10/);
    assert.match(git(repo, "diff"), /\+LINHA 10/);
  });

  it("stash, branch nova, checkout e desfazer commit", async () => {
    await action("stash-save", { mensagem: "guardado", incluirNaoRastreados: true });
    assert.equal(git(repo, "status", "--porcelain"), "");
    await action("create-branch", { nome: "outra", trocar: true });
    assert.equal(git(repo, "branch", "--show-current").trim(), "outra");
    await action("stash-pop", {});
    await action("stage-all");
    await action("commit", { mensagem: "Fim" });
    await action("undo-commit");
    assert.equal(git(repo, "log", "-1", "--format=%s").trim(), "Só o começo");
    assert.match(git(repo, "diff", "--cached"), /LINHA 10/);
  });

  it("prepara só uma linha de um trecho", async () => {
    git(repo, "commit", "-q", "-m", "Limpa", "--allow-empty");
    const committed = git(repo, "show", "HEAD:a.txt");
    writeFileSync(join(repo, "a.txt"), "nova A\nnova B\n" + committed);
    // linhas do hunk: +nova A (0), +nova B (1), contexto...
    await action("stage-lines", { caminho: "a.txt", hunk: 0, linhas: [1] });
    assert.match(git(repo, "diff", "--cached"), /^\+nova B$/m);
    assert.doesNotMatch(git(repo, "diff", "--cached"), /nova A/);
    await action("unstage-lines", { caminho: "a.txt", hunk: 0, linhas: [0] });
    assert.equal(git(repo, "diff", "--cached"), "");
    await action("discard-lines", { caminho: "a.txt", hunk: 0, linhas: [0] });
    assert.match(git(repo, "diff"), /^\+nova B$/m);
    assert.doesNotMatch(git(repo, "diff"), /nova A/);
    git(repo, "checkout", "-q", "--", ".");
  });

  it("blame liga cada linha ao commit que a criou", async () => {
    const blame = await get<{ lines: Array<{ hash: string; text: string }>; commits: Record<string, { summary: string }> }>(`/api/blame?repo=${encodeURIComponent(repo)}&caminho=a.txt`);
    assert.equal(blame.lines.length, 10);
    assert.equal(blame.commits[blame.lines[0].hash].summary, "Só o começo");
    assert.equal(blame.commits[blame.lines[1].hash].summary, "Primeiro");
  });

  it("rebase interativo: reordena, renomeia, junta e remove commits", async () => {
    git(repo, "switch", "-q", "-c", "rebase-teste");
    for (const name of ["um", "dois", "tres", "quatro"]) {
      writeFileSync(join(repo, `${name}.txt`), name + "\n");
      git(repo, "add", ".");
      git(repo, "commit", "-q", "-m", name);
    }
    const base = git(repo, "rev-parse", "HEAD~4").trim();
    const plan = await get<{ commits: Array<{ hash: string; subject: string }>; hasMerges: boolean }>(`/api/rebase-plano?repo=${encodeURIComponent(repo)}&base=${base}`);
    assert.deepEqual(plan.commits.map((commit) => commit.subject), ["um", "dois", "tres", "quatro"]);
    const [um, dois, tres, quatro] = plan.commits.map((commit) => commit.hash);
    await action("interactive-rebase", {
      base,
      passos: [
        { hash: dois, acao: "reword", mensagem: "Dois renomeado" },
        { hash: um, acao: "squash", mensagem: "Dois e um juntos" },
        { hash: tres, acao: "drop" },
        { hash: quatro, acao: "pick" },
      ],
    });
    assert.deepEqual(git(repo, "log", "--format=%s", `${base}..HEAD`).trim().split("\n"), ["quatro", "Dois e um juntos"]);
    assert.deepEqual(git(repo, "show", "--name-only", "--format=", "HEAD~1").trim().split("\n").sort(), ["dois.txt", "um.txt"]);
    assert.equal(git(repo, "status", "--porcelain"), "");
  });

  it("erro do git volta como 409 com a mensagem do git", async () => {
    const response = await post("/api/acao", { repo, acao: "checkout", alvo: "nao-existe", tipo: "local" });
    assert.equal(response.status, 409);
    assert.match(((await response.json()) as { erro: string }).erro, /nao-existe/);
  });
});
