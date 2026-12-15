import { assertNonEmptyText, assertRefName, assertStashRef, readOptionalFlag } from "../git-args.ts";
import { InvalidParamError } from "../ramo-errors.ts";
import type { RepoAction } from "./action-types.ts";

const PULL_MODES: Readonly<Record<string, string>> = { "ff-only": "--ff-only", merge: "--no-rebase", rebase: "--rebase" };

/** Busca tudo de todos os remotos e limpa branches remotas apagadas. */
export const fetchAll: RepoAction = (git) => git(["fetch", "--all", "--prune", "--tags"]);

/** Ex.: { modo: "rebase" } — padrão "ff-only" (nunca cria merge sem o usuário pedir). */
export const pull: RepoAction = (git, params) => {
  const mode = params.modo ?? "ff-only";
  const flag = PULL_MODES[String(mode)];
  if (flag === undefined) throw new InvalidParamError("modo", mode, Object.keys(PULL_MODES).join(" | "));
  return git(["pull", "--no-edit", flag]);
};

/**
 * Push da branch atual; sem upstream, publica no remoto escolhido e passa a rastreá-lo.
 * Ex.: { remoto: "origin", forcar: false }
 */
export const push: RepoAction = async (git, params) => {
  const force = readOptionalFlag(params.forcar, "forcar") ? ["--force-with-lease"] : [];
  const hasUpstream = await git(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"]).then(() => true, () => false);
  if (hasUpstream) return git(["push", ...force]);
  const remote = assertRefName(params.remoto ?? "origin", "remoto");
  return git(["push", ...force, "-u", remote, "HEAD"]);
};

export const pushTag: RepoAction = (git, params) =>
  git(["push", assertRefName(params.remoto ?? "origin", "remoto"), `refs/tags/${assertRefName(params.nome, "nome")}`]);

/** Ex.: { nome: "upstream", url: "git@github.com:x/y.git" } */
export const addRemote: RepoAction = (git, params) => {
  const url = assertNonEmptyText(params.url, "url");
  if (url.startsWith("-")) throw new InvalidParamError("url", url, "URL de repositório git");
  return git(["remote", "add", assertRefName(params.nome, "nome"), url]);
};

/** Guarda as mudanças. Ex.: { mensagem: "wip login", incluirNaoRastreados: true } */
export const stashSave: RepoAction = (git, params) => {
  const untracked = readOptionalFlag(params.incluirNaoRastreados, "incluirNaoRastreados") ? ["--include-untracked"] : [];
  const message = typeof params.mensagem === "string" && params.mensagem.trim() !== "" ? ["-m", params.mensagem.trim()] : [];
  return git(["stash", "push", ...untracked, ...message]);
};

export const stashApply: RepoAction = (git, params) => git(["stash", "apply", assertStashRef(params.stash, "stash")]);

export const stashPop: RepoAction = (git, params) => git(["stash", "pop", assertStashRef(params.stash ?? "stash@{0}", "stash")]);

export const stashDrop: RepoAction = (git, params) => git(["stash", "drop", assertStashRef(params.stash, "stash")]);
