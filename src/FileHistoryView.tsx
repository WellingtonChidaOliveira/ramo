import { useEffect, useState } from "react";
import type { CommitSummary } from "../shared/ramo-types.ts";
import { relativeTime, shortHash } from "./format.ts";
import { useWorkspace } from "./workspace-context.ts";

/** Commits que mexeram num arquivo (seguindo renomeações). Clicar seleciona o commit e abre o diff dele. */
export function FileHistoryView({ path }: { path: string }) {
  const { api, repo, select, openDiff, openOverlay } = useWorkspace();
  const [commits, setCommits] = useState<CommitSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.fileHistory(repo, path).then((loaded) => setCommits(loaded.commits), (failure: Error) => setError(failure.message));
  }, [api, repo, path]);
  const open = (commit: CommitSummary) => {
    select({ kind: "commit", hash: commit.hash });
    openDiff({ mode: "readonly", query: { source: "commit", path, revision: commit.hash, parents: commit.parents } });
    openOverlay(null);
  };
  const now = Date.now() / 1000;
  return (
    <div className="diff-view">
      <header className="diff-header">
        <span className="diff-path">Histórico: {path}</span>
        <span className="muted">{commits ? `${commits.length} commits` : ""}</span>
        <button onClick={() => openOverlay(null)}>✕</button>
      </header>
      {error && <p className="error-note">{error}</p>}
      <ul className="history-list">
        {(commits ?? []).map((commit) => (
          <li key={commit.hash} className="history-item" onClick={() => open(commit)}>
            <code>{shortHash(commit.hash)}</code>
            <span className="subject">{commit.subject}</span>
            <span className="muted">{commit.authorName}</span>
            <span className="muted">{relativeTime(commit.authorTime, now)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
