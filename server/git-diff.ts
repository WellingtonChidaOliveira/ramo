import type { ChangedFile, CommitSummary, DiffSource } from "../shared/ramo-types.ts";
import type { GitRunner } from "./git-runner.ts";

// Árvore vazia do git: base para comparar o primeiro commit (que não tem pai).
const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

/**
 * Arquivos alterados num commit, comparando com o primeiro pai (como o GitHub mostra merges).
 * Ex.: await readCommitFiles(runner, "/repo", { hash: "abc", parents: ["def"], ... })
 */
export async function readCommitFiles(runner: GitRunner, repo: string, commit: Pick<CommitSummary, "hash" | "parents">): Promise<ChangedFile[]> {
  const base = commit.parents[0] ?? EMPTY_TREE;
  const output = await runner.run(repo, ["diff", "--name-status", "-z", "-M", base, commit.hash]);
  return parseNameStatusZ(output);
}

/** Arquivos de um stash. Ex.: readStashFiles(runner, "/repo", "stash@{0}") */
export async function readStashFiles(runner: GitRunner, repo: string, stashRef: string): Promise<ChangedFile[]> {
  return parseNameStatusZ(await runner.run(repo, ["stash", "show", "--name-status", "-z", "-M", "--include-untracked", stashRef]));
}

/**
 * Lê a saída de `--name-status -z`: "M\0a.ts\0R100\0velho.ts\0novo.ts\0".
 * Ex.: parseNameStatusZ("M\0a.ts\0")[0] → { path: "a.ts", originalPath: null, status: "M" }
 */
export function parseNameStatusZ(output: string): ChangedFile[] {
  const tokens = output.split("\0").filter((token) => token.length > 0);
  const files: ChangedFile[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const status = tokens[i][0];
    const isRenameOrCopy = status === "R" || status === "C";
    const originalPath = isRenameOrCopy ? tokens[++i] : null;
    files.push({ path: tokens[++i], originalPath, status });
  }
  return files;
}

export interface DiffRequest {
  source: DiffSource;
  path: string;
  /** Commit (source "commit") ou ref do stash (source "stash"). */
  revision?: string;
  parents?: string[];
  /** Arquivo não rastreado: compara com /dev/null. */
  untracked?: boolean;
}

/** Texto de `git diff` de um arquivo, para qualquer origem. Ex.: readFileDiff(runner, "/repo", { source: "staged", path: "a.ts" }) */
export function readFileDiff(runner: GitRunner, repo: string, request: DiffRequest): Promise<string> {
  return runner.run(repo, fileDiffArgs(request), { okExitCodes: [1] });
}

/** Argumentos do git para cada origem de diff (separado para teste). */
export function fileDiffArgs(request: DiffRequest): string[] {
  const common = ["--no-color", "--no-ext-diff", "-M"];
  if (request.source === "staged") return ["diff", ...common, "--cached", "--", request.path];
  if (request.source === "unstaged" && request.untracked) return ["diff", ...common, "--no-index", "--", "/dev/null", request.path];
  if (request.source === "unstaged") return ["diff", ...common, "--", request.path];
  if (request.source === "stash") return ["stash", "show", "-p", ...common, "--include-untracked", request.revision ?? "stash@{0}", "--", request.path];
  const base = request.parents?.[0] ?? EMPTY_TREE;
  return ["diff", ...common, base, request.revision ?? "HEAD", "--", request.path];
}
