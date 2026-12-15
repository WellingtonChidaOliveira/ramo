import type { CommitDetail, CommitSummary } from "../shared/ramo-types.ts";
import { readCommitFiles } from "./git-diff.ts";
import type { GitRunner } from "./git-runner.ts";

// Separadores de controle (unidade/registro): nunca aparecem em nome nem assunto de commit.
const FIELD = "\x1f";
const RECORD = "\x1e";
export const SUMMARY_FORMAT = ["%H", "%P", "%an", "%ae", "%at", "%s"].join("%x1f") + "%x1e";
const DETAIL_FORMAT = ["%H", "%P", "%an", "%ae", "%at", "%s", "%cn", "%ct", "%b"].join("%x1f");

export interface LogPage {
  limit: number;
  skip: number;
}

/**
 * Commits de todas as branches/tags em ordem topológica (pai sempre depois do filho), para o grafo.
 * Ex.: await readCommitPage(runner, "/repo", { limit: 300, skip: 0 })
 */
export async function readCommitPage(runner: GitRunner, repo: string, page: LogPage): Promise<CommitSummary[]> {
  if (!(await hasAnyCommit(runner, repo))) return [];
  const args = ["log", "--exclude=refs/stash", "--all", "--topo-order", `--format=${SUMMARY_FORMAT}`, `--max-count=${page.limit}`, `--skip=${page.skip}`];
  return parseSummaryRecords(await runner.run(repo, args));
}

/** Histórico de um arquivo (seguindo renomeações). Ex.: readFileHistory(runner, "/repo", "src/a.ts") */
export async function readFileHistory(runner: GitRunner, repo: string, path: string): Promise<CommitSummary[]> {
  const args = ["log", "--follow", "--max-count=500", `--format=${SUMMARY_FORMAT}`, "--", path];
  return parseSummaryRecords(await runner.run(repo, args));
}

async function hasAnyCommit(runner: GitRunner, repo: string): Promise<boolean> {
  // Repo recém-criado: `git log --all` funciona, mas sem refs nem HEAD não há o que listar.
  const refs = await runner.run(repo, ["for-each-ref", "--count=1", "--format=%(refname)"]);
  if (refs.trim().length > 0) return true;
  return runner.run(repo, ["rev-parse", "--verify", "--quiet", "HEAD"]).then(() => true, () => false);
}

/** Ex.: parseSummaryRecords("h\x1fp1 p2\x1fAna\x1fa@x\x1f1700000000\x1fmsg\x1e") */
export function parseSummaryRecords(output: string): CommitSummary[] {
  return output
    .split(RECORD)
    .map((record) => record.replace(/^\n/, ""))
    .filter((record) => record.length > 0)
    .map(parseSummaryFields);
}

function parseSummaryFields(record: string): CommitSummary {
  const [hash, parents, authorName, authorEmail, authorTime, subject] = record.split(FIELD);
  return { hash, parents: parents ? parents.split(" ") : [], authorName, authorEmail, authorTime: Number(authorTime), subject: subject ?? "" };
}

/** Detalhe completo de um commit, com a lista de arquivos alterados. */
export async function readCommitDetail(runner: GitRunner, repo: string, hash: string): Promise<CommitDetail> {
  const output = await runner.run(repo, ["show", "-s", `--format=${DETAIL_FORMAT}`, hash]);
  const fields = output.split(FIELD);
  const summary = parseSummaryFields(fields.slice(0, 6).join(FIELD));
  const files = await readCommitFiles(runner, repo, summary);
  return { ...summary, committerName: fields[6], commitTime: Number(fields[7]), body: (fields[8] ?? "").trim(), files };
}
