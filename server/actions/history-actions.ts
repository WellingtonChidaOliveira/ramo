import { assertCommitHash, assertNonEmptyText, assertRefName, assertRevision } from "../git-args.ts";
import { InvalidParamError } from "../ramo-errors.ts";
import type { RepoAction } from "./action-types.ts";

const RESET_MODES = ["soft", "mixed", "hard"] as const;
const OPERATIONS = ["merge", "rebase", "cherry-pick", "revert"] as const;
// Sem editor interativo: o app não tem terminal, então "continue" usa a mensagem já preparada pelo git.
const NO_EDITOR = ["-c", "core.editor=true"];

export const cherryPick: RepoAction = (git, params) => git(["cherry-pick", assertCommitHash(params.hash, "hash")]);

export const revert: RepoAction = (git, params) => git(["revert", "--no-edit", assertCommitHash(params.hash, "hash")]);

/** Move a branch atual para o commit. Ex.: { hash: "abc123", modo: "mixed" } */
export const reset: RepoAction = (git, params) => {
  const mode = params.modo;
  if (!RESET_MODES.includes(mode as (typeof RESET_MODES)[number])) throw new InvalidParamError("modo", mode, '"soft", "mixed" ou "hard"');
  return git(["reset", `--${mode}`, assertRevision(params.hash, "hash")]);
};

/** "Desfazer" do último commit: volta um commit mantendo as mudanças preparadas. */
export const undoLastCommit: RepoAction = (git) => git(["reset", "--soft", "HEAD~1"]);

/** Tag leve, ou anotada se vier mensagem. Ex.: { nome: "v1.0", alvo: "abc123", mensagem: "Versão 1" } */
export const createTag: RepoAction = (git, params) => {
  const name = assertRefName(params.nome, "nome");
  const target = assertRevision(params.alvo ?? "HEAD", "alvo");
  if (typeof params.mensagem === "string" && params.mensagem.trim() !== "") return git(["tag", "-a", name, "-F", "-", target], { input: params.mensagem });
  return git(["tag", name, target]);
};

export const deleteTag: RepoAction = (git, params) => git(["tag", "-d", assertRefName(params.nome, "nome")]);

/** Ex.: { operacao: "rebase" } → git rebase --abort */
export const abortOperation: RepoAction = (git, params) => git([readOperation(params.operacao), "--abort"]);

export const continueOperation: RepoAction = (git, params) => git([...NO_EDITOR, readOperation(params.operacao), "--continue"]);

/** Edita a mensagem do último commit sem mexer nos arquivos. */
export const rewordLastCommit: RepoAction = (git, params) =>
  git(["commit", "--amend", "--only", "-F", "-"], { input: assertNonEmptyText(params.mensagem, "mensagem") + "\n" });

function readOperation(value: unknown): string {
  if (OPERATIONS.includes(value as (typeof OPERATIONS)[number])) return value as string;
  throw new InvalidParamError("operacao", value, OPERATIONS.join(" | "));
}
