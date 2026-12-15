import { InvalidParamError } from "./ramo-errors.ts";

const HASH = /^[0-9a-f]{4,64}$/i;
const STASH_REF = /^stash@\{\d+\}$/;
// Subconjunto seguro de `git check-ref-format`: sem espaço, "..", "~^:?*[\", sem começar com "-" ou "/".
const REF_NAME = /^(?!-)(?!\/)(?!.*\.\.)(?!.*\/\/)(?!.*@\{)(?!.*\.lock$)(?!.*[/.]$)[^\s~^:?*[\\\x00-\x1f\x7f]+$/;

/**
 * Garante nome de branch/tag/remoto válido e que não vire opção do git ("-x").
 * Ex.: assertRefName("feature/login", "nome") === "feature/login"
 */
export function assertRefName(value: unknown, param: string): string {
  if (typeof value === "string" && REF_NAME.test(value)) return value;
  throw new InvalidParamError(param, value, 'nome de ref git, como "feature/login"');
}

/** Ex.: assertCommitHash("a1b2c3d", "hash") === "a1b2c3d" */
export function assertCommitHash(value: unknown, param: string): string {
  if (typeof value === "string" && HASH.test(value)) return value;
  throw new InvalidParamError(param, value, "hash de commit hexadecimal (4 a 64 caracteres)");
}

/** Hash ou nome de ref — o que o git aceita como "commit-ish" sem virar opção. */
export function assertRevision(value: unknown, param: string): string {
  if (typeof value === "string" && (HASH.test(value) || REF_NAME.test(value))) return value;
  throw new InvalidParamError(param, value, "hash de commit ou nome de branch/tag");
}

/** Ex.: assertStashRef("stash@{0}", "stash") === "stash@{0}" */
export function assertStashRef(value: unknown, param: string): string {
  if (typeof value === "string" && STASH_REF.test(value)) return value;
  throw new InvalidParamError(param, value, 'ref de stash como "stash@{0}"');
}

/** Caminho relativo à raiz do repo; sempre usado depois de "--", mas recusamos absolutos e "..". */
export function assertRepoFilePath(value: unknown, param: string): string {
  const isRelative = typeof value === "string" && value.length > 0 && !value.startsWith("/") && !value.split("/").includes("..");
  if (isRelative) return value as string;
  throw new InvalidParamError(param, value, 'caminho relativo dentro do repo, como "src/app.ts"');
}

/** Ex.: assertFilePathList(["a.ts"], "caminhos") — lista não vazia de caminhos relativos. */
export function assertFilePathList(value: unknown, param: string): string[] {
  if (!Array.isArray(value) || value.length === 0) throw new InvalidParamError(param, value, "lista não vazia de caminhos");
  return value.map((item) => assertRepoFilePath(item, param));
}

/** Texto livre não vazio (mensagem de commit, de stash...). */
export function assertNonEmptyText(value: unknown, param: string): string {
  if (typeof value === "string" && value.trim().length > 0) return value;
  throw new InvalidParamError(param, value, "texto não vazio");
}

/** Lê um campo opcional que, se vier, precisa ser boolean. */
export function readOptionalFlag(value: unknown, param: string): boolean {
  if (value === undefined || typeof value === "boolean") return value === true;
  throw new InvalidParamError(param, value, "true ou false");
}
