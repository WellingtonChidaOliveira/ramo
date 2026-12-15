import { useEffect, useMemo, useState } from "react";
import type { BlameResult } from "../shared/ramo-types.ts";
import { blameAgeHue, blameBlocks } from "./blame-blocks.ts";
import { relativeTime, shortHash } from "./format.ts";
import { useWorkspace } from "./workspace-context.ts";

const UNCOMMITTED = /^0+$/;

/** Quem escreveu cada linha: blocos por commit, cor pela idade (azul = antigo, verde = recente). */
export function BlameView({ path, revision }: { path: string; revision?: string }) {
  const { api, repo, openOverlay } = useWorkspace();
  const [blame, setBlame] = useState<BlameResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.blame(repo, path, revision).then(setBlame, (failure: Error) => setError(failure.message));
  }, [api, repo, path, revision]);
  const blocks = useMemo(() => (blame ? blameBlocks(blame.lines) : []), [blame]);
  return (
    <div className="diff-view">
      <header className="diff-header">
        <span className="diff-path">Blame: {path}</span>
        <span className="muted">{revision ? `em ${shortHash(revision)}` : "pasta de trabalho"}</span>
        <button onClick={() => openOverlay(null)} title="Fechar (Esc)">✕</button>
      </header>
      {error && <p className="error-note">{error}</p>}
      <div className="diff-body">
        <table className="hunk-lines blame-table">
          <tbody>{blame && blocks.map((block) => <BlameBlockRows key={block.startIndex} blame={blame} block={block} />)}</tbody>
        </table>
      </div>
    </div>
  );
}

interface BlameBlockRowsProps {
  blame: BlameResult;
  block: { hash: string; startIndex: number; length: number };
}

function BlameBlockRows({ blame, block }: BlameBlockRowsProps) {
  const { select, openDiff, openOverlay } = useWorkspace();
  const commit = blame.commits[block.hash];
  const uncommitted = UNCOMMITTED.test(block.hash);
  const hue = uncommitted ? null : blameAgeHue(blame.commits, block.hash);
  const color = hue === null ? "var(--yellow)" : `hsl(${hue} 70% 60%)`;
  const openCommit = () => {
    if (uncommitted) return;
    select({ kind: "commit", hash: block.hash });
    openDiff(null);
    openOverlay(null);
  };
  const lines = blame.lines.slice(block.startIndex, block.startIndex + block.length);
  const now = Date.now() / 1000;
  return (
    <>
      {lines.map((line, offset) => (
        <tr key={line.lineNumber} className={offset === 0 ? "blame-first" : ""}>
          <td className="blame-gutter" style={{ borderLeftColor: color }} onClick={openCommit} title={uncommitted ? "Ainda não commitado" : `${commit.summary}\n${commit.authorName} — clique para abrir o commit`}>
            {offset === 0 && (
              <span className="blame-info">
                <code>{uncommitted ? "-------" : shortHash(block.hash)}</code>
                <span className="blame-author">{uncommitted ? "você (não commitado)" : commit.authorName}</span>
                <span className="muted">{uncommitted ? "" : relativeTime(commit.authorTime, now)}</span>
              </span>
            )}
          </td>
          <td className="line-number">{line.lineNumber}</td>
          <td className="line-text">{line.text}</td>
        </tr>
      ))}
    </>
  );
}
