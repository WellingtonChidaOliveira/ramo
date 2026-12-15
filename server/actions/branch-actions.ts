import { assertRefName, assertRevision, readOptionalFlag } from "../git-args.ts";
import { InvalidParamError } from "../ramo-errors.ts";
import type { RepoAction } from "./action-types.ts";

/**
 * Checkout de branch local, branch remota (cria a local rastreando) ou commit (HEAD destacado).
 * Ex.: { alvo: "origin/feature", tipo: "remote" }
 */
export const checkout: RepoAction = async (git, params) => {
  const kind = params.tipo;
  if (kind === "local") return git(["switch", assertRefName(params.alvo, "alvo")]);
  if (kind === "commit") return git(["switch", "--detach", assertRevision(params.alvo, "alvo")]);
  if (kind !== "remote") throw new InvalidParamError("tipo", kind, '"local", "remote" ou "commit"');
  const remoteBranch = assertRefName(params.alvo, "alvo");
  const localName = remoteBranch.slice(remoteBranch.indexOf("/") + 1);
  const localExists = await git(["rev-parse", "--verify", "--quiet", `refs/heads/${localName}`]).then(() => true, () => false);
  if (localExists) return git(["switch", localName]);
  return git(["switch", "--track", remoteBranch]);
};

/** Ex.: { nome: "feature/x", origem: "abc123", trocar: true } */
export const createBranch: RepoAction = (git, params) => {
  const name = assertRefName(params.nome, "nome");
  const from = params.origem === undefined ? "HEAD" : assertRevision(params.origem, "origem");
  if (readOptionalFlag(params.trocar, "trocar")) return git(["switch", "-c", name, from]);
  return git(["branch", name, from]);
};

/** Ex.: { nome: "velha", forcar: false } — sem forçar, o git recusa branch não mesclada. */
export const deleteBranch: RepoAction = (git, params) => {
  const flag = readOptionalFlag(params.forcar, "forcar") ? "-D" : "-d";
  return git(["branch", flag, assertRefName(params.nome, "nome")]);
};

/** Apaga a branch no servidor remoto. Ex.: { remoto: "origin", nome: "feature/x" } */
export const deleteRemoteBranch: RepoAction = (git, params) =>
  git(["push", assertRefName(params.remoto, "remoto"), "--delete", assertRefName(params.nome, "nome")]);

export const renameBranch: RepoAction = (git, params) =>
  git(["branch", "-m", assertRefName(params.nome, "nome"), assertRefName(params.novoNome, "novoNome")]);

/** Mescla a ref na branch atual. Ex.: { alvo: "feature/x", semFastForward: true } */
export const merge: RepoAction = (git, params) => {
  const noFastForward = readOptionalFlag(params.semFastForward, "semFastForward");
  return git(["merge", "--no-edit", ...(noFastForward ? ["--no-ff"] : []), assertRevision(params.alvo, "alvo")]);
};

/** Rebase da branch atual sobre a ref. Ex.: { alvo: "main" } */
export const rebase: RepoAction = (git, params) => git(["rebase", assertRevision(params.alvo, "alvo")]);
