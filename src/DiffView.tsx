import { useEffect, useMemo, useState } from "react";
import { parseUnifiedDiff } from "../shared/unified-diff.ts";
import { HunkBlock } from "./HunkBlock.tsx";
import { useWorkspace, type OpenDiff } from "./workspace-context.ts";
import type { WorkingStatus } from "../shared/ramo-types.ts";

/** Diff de um arquivo no lugar do grafo. Em alterações locais, cada trecho (hunk) pode ser preparado/descartado. */
export function DiffView({ diff }: { diff: OpenDiff }) {
  const { api, repo, data, openDiff, openOverlay } = useWorkspace();
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Recarrega quando o status muda (ex.: depois de preparar um hunk, o diff restante encolhe).
  const statusKey = JSON.stringify(data.status?.files ?? []);
  useEffect(() => {
    let alive = true;
    api.diff(repo, diff.query).then((loaded) => alive && (setText(loaded), setError(null)), (failure: Error) => alive && setError(failure.message));
    return () => void (alive = false);
  }, [api, repo, diff, statusKey]);
  const parsed = useMemo(() => (text === null ? null : parseUnifiedDiff(text)), [text]);
  useFollowWorkingFile(diff, data.status, openDiff);
  return (
    <div className="diff-view">
      <header className="diff-header">
        <span className="diff-path">{diff.query.path}</span>
        <span className="muted">{DIFF_TITLES[diff.mode]}{diff.mode !== "readonly" && !diff.query.untracked ? " — clique nas linhas +/− para selecionar" : ""}</span>
        <button onClick={() => openOverlay({ kind: "history", path: diff.query.path })} disabled={diff.query.untracked}>Histórico</button>
        <button onClick={() => openOverlay({ kind: "blame", path: diff.query.path, revision: diff.mode === "readonly" && diff.query.source === "commit" ? diff.query.revision : undefined })} disabled={diff.query.untracked || diff.query.source === "stash"}>Blame</button>
        <button onClick={() => openDiff(null)} title="Fechar (Esc)">✕</button>
      </header>
      {error && <p className="error-note">{error}</p>}
      {parsed?.isBinary && <p className="empty-note">Arquivo binário — sem diff de texto.</p>}
      {parsed && !parsed.isBinary && parsed.hunks.length === 0 && <p className="empty-note">Sem diferenças (talvez só a permissão do arquivo mudou).</p>}
      <div className="diff-body">
        {parsed?.hunks.map((hunk, index) => <HunkBlock key={`${index}-${hunk.rawLines.join("\n")}`} hunk={hunk} index={index} diff={diff} />)}
      </div>
    </div>
  );
}

const DIFF_TITLES: Record<OpenDiff["mode"], string> = { unstaged: "não preparado", staged: "preparado", readonly: "no commit" };

/**
 * Diff de alteração local acompanha o arquivo: se o lado aberto ficou vazio (tudo foi preparado, ou o commit
 * levou tudo), troca para o outro lado ou fecha — em vez de mostrar "sem diferenças".
 */
function useFollowWorkingFile(diff: OpenDiff, status: WorkingStatus | null, openDiff: (next: OpenDiff | null) => void): void {
  useEffect(() => {
    if (diff.mode === "readonly" || status === null) return;
    const file = status.files.find((candidate) => candidate.path === diff.query.path);
    const hasUnstaged = file !== undefined && file.worktreeStatus !== ".";
    const hasStaged = file !== undefined && file.indexStatus !== "." && file.indexStatus !== "?";
    if (diff.mode === "unstaged" && !hasUnstaged) openDiff(hasStaged ? { mode: "staged", query: { source: "staged", path: diff.query.path } } : null);
    if (diff.mode === "staged" && !hasStaged) openDiff(hasUnstaged ? { mode: "unstaged", query: { source: "unstaged", path: diff.query.path, untracked: file?.worktreeStatus === "?" } } : null);
  }, [diff, status, openDiff]);
}
