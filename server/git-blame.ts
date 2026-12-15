import type { BlameCommit, BlameLine, BlameResult } from "../shared/ramo-types.ts";
import type { GitRunner } from "./git-runner.ts";

const LINE_HEADER = /^([0-9a-f]{40}) \d+ (\d+)/;

/**
 * Autor de cada linha do arquivo (na pasta de trabalho, ou numa revisão se vier).
 * Ex.: const { lines, commits } = await readBlame(runner, "/repo", "src/a.ts")
 */
export async function readBlame(runner: GitRunner, repo: string, path: string, revision?: string): Promise<BlameResult> {
  const args = ["blame", "--porcelain", ...(revision ? [revision] : []), "--", path];
  return parseBlamePorcelain(await runner.run(repo, args));
}

/**
 * Lê `git blame --porcelain`: cabeçalho "hash linhaOrig linhaFinal [n]", dados do commit só na
 * primeira vez que ele aparece, e o conteúdo da linha prefixado por TAB.
 * Ex.: parseBlamePorcelain(saida).lines[0].hash
 */
export function parseBlamePorcelain(output: string): BlameResult {
  const lines: BlameLine[] = [];
  const commits: Record<string, BlameCommit> = {};
  let current: { hash: string; lineNumber: number } | null = null;
  for (const row of output.split("\n")) {
    const header = LINE_HEADER.exec(row);
    if (header) {
      current = { hash: header[1], lineNumber: Number(header[2]) };
      commits[current.hash] ??= { authorName: "", authorTime: 0, summary: "" };
    } else if (row.startsWith("\t") && current) {
      lines.push({ ...current, text: row.slice(1) });
    } else if (current) {
      applyCommitField(commits[current.hash], row);
    }
  }
  return { lines, commits };
}

function applyCommitField(commit: BlameCommit, row: string): void {
  const space = row.indexOf(" ");
  const key = row.slice(0, space);
  const value = row.slice(space + 1);
  if (key === "author") commit.authorName = value;
  if (key === "author-time") commit.authorTime = Number(value);
  if (key === "summary") commit.summary = value;
}
