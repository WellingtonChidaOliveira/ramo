import { buildPartialHunkPatch } from "../../shared/partial-patch.ts";
import { buildSingleHunkPatch, parseUnifiedDiff, type ParsedDiff } from "../../shared/unified-diff.ts";
import { assertFilePathList, assertRepoFilePath, readOptionalFlag } from "../git-args.ts";
import { InvalidParamError } from "../ramo-errors.ts";
import { runSequence, type ActionParams, type RepoAction, type RepoGit } from "./action-types.ts";

/** Prepara (stage) arquivos, inclusive remoções. Ex.: { caminhos: ["a.ts"] } */
export const stageFiles: RepoAction = (git, params) => git(["add", "-A", "--", ...assertFilePathList(params.caminhos, "caminhos")]);

export const stageAll: RepoAction = (git) => git(["add", "-A"]);

/** Tira da área de stage. Sem HEAD (repo sem commits) o `restore --staged` não funciona; cai para `rm --cached`. */
export const unstageFiles: RepoAction = async (git, params) => {
  const paths = assertFilePathList(params.caminhos, "caminhos");
  if (await hasHead(git)) return git(["restore", "--staged", "--", ...paths]);
  return git(["rm", "--cached", "-r", "-q", "--", ...paths]);
};

export const unstageAll: RepoAction = async (git) => {
  if (await hasHead(git)) return git(["reset", "-q"]);
  return git(["rm", "--cached", "-r", "-q", "--", "."]);
};

/** Descarta mudanças NÃO preparadas de arquivos rastreados (o stage fica intacto). */
export const discardFiles: RepoAction = (git, params) => git(["restore", "--worktree", "--", ...assertFilePathList(params.caminhos, "caminhos")]);

/** Apaga arquivos não rastreados. O front sempre pede confirmação antes. */
export const deleteUntracked: RepoAction = (git, params) => git(["clean", "-f", "--", ...assertFilePathList(params.caminhos, "caminhos")]);

/** Volta tudo ao último commit, inclusive apagando não rastreados. O front sempre pede confirmação. */
export const discardEverything: RepoAction = (git) => runSequence(git, [["reset", "--hard", "-q", "HEAD"], ["clean", "-fd"]]);

/**
 * Commit com a mensagem via stdin (preserva várias linhas). amend sem mensagem mantém a anterior.
 * Ex.: { mensagem: "Corrige login\n\nDetalhes", amend: false }
 */
export const commit: RepoAction = (git, params) => {
  const amend = readOptionalFlag(params.amend, "amend");
  const message = typeof params.mensagem === "string" ? params.mensagem.trim() : "";
  if (amend && message === "") return git(["commit", "--amend", "--no-edit"]);
  if (message === "") throw new InvalidParamError("mensagem", params.mensagem, "mensagem de commit não vazia");
  return git(["commit", ...(amend ? ["--amend"] : []), "-F", "-"], { input: message + "\n" });
};

/** Resolve conflito ficando com um lado inteiro. "ours" = versão atual (HEAD), "theirs" = a que está entrando. */
export const resolveWithSide: RepoAction = (git, params) => {
  const path = assertRepoFilePath(params.caminho, "caminho");
  const side = params.lado;
  if (side !== "ours" && side !== "theirs") throw new InvalidParamError("lado", side, '"ours" ou "theirs"');
  return runSequence(git, [["checkout", `--${side}`, "--", path], ["add", "--", path]]);
};

/** Marca conflito como resolvido depois de editar o arquivo à mão. */
export const markResolved: RepoAction = (git, params) => git(["add", "--", assertRepoFilePath(params.caminho, "caminho")]);

type PatchBuilder = (diff: ParsedDiff, hunkIndex: number) => string;

const wholeHunk: PatchBuilder = buildSingleHunkPatch;

/** Monta o patch só com as linhas escolhidas; reverse quando o patch é aplicado com -R. */
function selectedLines(params: ActionParams, reverse: boolean): PatchBuilder {
  const lines = params.linhas;
  const valid = Array.isArray(lines) && lines.length > 0 && lines.every((line) => Number.isInteger(line) && line >= 0);
  if (!valid) throw new InvalidParamError("linhas", lines, "lista não vazia de índices de linha do hunk");
  return (diff, hunkIndex) => buildPartialHunkPatch(diff, hunkIndex, new Set(lines as number[]), reverse);
}

/** Prepara só um trecho (hunk) do arquivo. Ex.: { caminho: "a.ts", hunk: 0 } */
export const stageHunk: RepoAction = (git, params) => applyPatch(git, params, ["diff"], ["apply", "--cached"], wholeHunk);

/** Tira do stage só um trecho. */
export const unstageHunk: RepoAction = (git, params) => applyPatch(git, params, ["diff", "--cached"], ["apply", "--cached", "-R"], wholeHunk);

/** Descarta só um trecho da pasta de trabalho. */
export const discardHunk: RepoAction = (git, params) => applyPatch(git, params, ["diff"], ["apply", "-R"], wholeHunk);

/** Prepara só algumas linhas de um trecho. Ex.: { caminho: "a.ts", hunk: 0, linhas: [2, 3] } */
export const stageLines: RepoAction = (git, params) => applyPatch(git, params, ["diff"], ["apply", "--cached"], selectedLines(params, false));

export const unstageLines: RepoAction = (git, params) => applyPatch(git, params, ["diff", "--cached"], ["apply", "--cached", "-R"], selectedLines(params, true));

export const discardLines: RepoAction = (git, params) => applyPatch(git, params, ["diff"], ["apply", "-R"], selectedLines(params, true));

async function applyPatch(git: RepoGit, params: ActionParams, diffArgs: string[], applyArgs: string[], buildPatch: PatchBuilder): Promise<string> {
  const path = assertRepoFilePath(params.caminho, "caminho");
  const hunkIndex = params.hunk;
  if (typeof hunkIndex !== "number" || !Number.isInteger(hunkIndex) || hunkIndex < 0) throw new InvalidParamError("hunk", hunkIndex, "índice inteiro >= 0");
  const diffText = await git([...diffArgs, "--no-color", "--no-ext-diff", "--", path]);
  const patch = buildPatch(parseUnifiedDiff(diffText), hunkIndex);
  return git([...applyArgs, "--whitespace=nowarn", "-"], { input: patch });
}

async function hasHead(git: RepoGit): Promise<boolean> {
  return git(["rev-parse", "--verify", "--quiet", "HEAD"]).then(() => true, () => false);
}
