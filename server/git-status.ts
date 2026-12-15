import { existsSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import type { RepoOperation, WorkingFile, WorkingStatus } from "../shared/ramo-types.ts";
import type { GitRunner } from "./git-runner.ts";

// Arquivo dentro de .git que indica cada operação em andamento.
const OPERATION_MARKERS: ReadonlyArray<[string, Exclude<RepoOperation, null>]> = [
  ["rebase-merge", "rebase"],
  ["rebase-apply", "rebase"],
  ["MERGE_HEAD", "merge"],
  ["CHERRY_PICK_HEAD", "cherry-pick"],
  ["REVERT_HEAD", "revert"],
];

export type PathExists = (path: string) => boolean;

/**
 * Status da pasta de trabalho: branch, ahead/behind, arquivos e operação em andamento (merge, rebase...).
 * Ex.: const status = await readWorkingStatus(runner, "/repo")
 */
export async function readWorkingStatus(runner: GitRunner, repo: string, pathExists: PathExists = existsSync): Promise<WorkingStatus> {
  const [statusOutput, gitDir] = await Promise.all([
    runner.run(repo, ["status", "--porcelain=v2", "--branch", "-z", "--untracked-files=all"]),
    runner.run(repo, ["rev-parse", "--git-dir"]).then((out) => out.trim()),
  ]);
  const absoluteGitDir = isAbsolute(gitDir) ? gitDir : join(repo, gitDir);
  return { ...parsePorcelainV2(statusOutput), operation: detectOperation(absoluteGitDir, pathExists) };
}

/** Ex.: detectOperation("/repo/.git", (p) => p.endsWith("MERGE_HEAD")) === "merge" */
export function detectOperation(gitDir: string, pathExists: PathExists): RepoOperation {
  const marker = OPERATION_MARKERS.find(([file]) => pathExists(join(gitDir, file)));
  return marker ? marker[1] : null;
}

/**
 * Lê `git status --porcelain=v2 --branch -z`.
 * Ex.: parsePorcelainV2("# branch.head main\0? novo.txt\0").files[0].worktreeStatus === "?"
 */
export function parsePorcelainV2(output: string): Omit<WorkingStatus, "operation"> {
  const status: Omit<WorkingStatus, "operation"> = { branch: null, upstream: null, ahead: 0, behind: 0, files: [] };
  const tokens = output.split("\0");
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.startsWith("# ")) applyBranchHeader(status, token);
    else if (token.startsWith("2 ")) status.files.push(parseRenamedEntry(token, tokens[++i]));
    else if (token.length > 0) status.files.push(parseSimpleEntry(token));
  }
  return status;
}

function applyBranchHeader(status: Omit<WorkingStatus, "operation">, header: string): void {
  const [, key, ...values] = header.split(" ");
  if (key === "branch.head") status.branch = values[0] === "(detached)" ? null : values[0];
  if (key === "branch.upstream") status.upstream = values[0];
  if (key !== "branch.ab") return;
  status.ahead = Number(values[0].slice(1));
  status.behind = Number(values[1].slice(1));
}

// "1 XY sub mH mI mW hH hI caminho" | "u XY sub m1 m2 m3 mW h1 h2 h3 caminho" | "? caminho" | "! caminho"
function parseSimpleEntry(token: string): WorkingFile {
  const kind = token[0];
  if (kind === "?" || kind === "!") return { path: token.slice(2), originalPath: null, indexStatus: ".", worktreeStatus: "?", conflicted: false };
  const fieldsBeforePath = kind === "u" ? 10 : 8;
  const parts = token.split(" ");
  const xy = parts[1];
  const path = parts.slice(fieldsBeforePath).join(" ");
  return { path, originalPath: null, indexStatus: xy[0], worktreeStatus: xy[1], conflicted: kind === "u" };
}

// "2 XY sub mH mI mW hH hI Xscore caminho" seguido do caminho original no próximo token.
function parseRenamedEntry(token: string, originalPath: string): WorkingFile {
  const parts = token.split(" ");
  const xy = parts[1];
  return { path: parts.slice(9).join(" "), originalPath, indexStatus: xy[0], worktreeStatus: xy[1], conflicted: false };
}
