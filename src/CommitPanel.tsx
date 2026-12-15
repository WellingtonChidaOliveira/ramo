import { useEffect, useState } from "react";
import type { ChangedFile, CommitDetail } from "../shared/ramo-types.ts";
import { FileRow } from "./FileRow.tsx";
import { colorForText, fullDate, initials, shortHash } from "./format.ts";
import { LANE_COLORS } from "./GraphCell.tsx";
import { useContextMenu } from "./ui/ContextMenu.tsx";
import { useWorkspace } from "./workspace-context.ts";

/** Detalhe do commit selecionado: autor, mensagem completa, pais e arquivos alterados. */
export function CommitPanel({ hash }: { hash: string }) {
  const { api, repo, select } = useWorkspace();
  const [detail, setDetail] = useState<CommitDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setDetail(null);
    api.commitDetail(repo, hash).then((loaded) => alive && setDetail(loaded), (failure: Error) => alive && setError(failure.message));
    return () => void (alive = false);
  }, [api, repo, hash]);
  if (error) return <div className="panel"><p className="error-note">{error}</p></div>;
  if (detail === null) return <div className="panel"><p className="empty-note">Carregando…</p></div>;
  return (
    <div className="panel commit-panel">
      <header className="commit-header">
        <span className="avatar big" style={{ background: colorForText(detail.authorEmail, LANE_COLORS) }}>{initials(detail.authorName)}</span>
        <div>
          <strong>{detail.authorName}</strong>
          <div className="muted">{detail.authorEmail}</div>
          <div className="muted">{fullDate(detail.authorTime)}</div>
        </div>
      </header>
      <h2 className="commit-subject">{detail.subject}</h2>
      {detail.body && <pre className="commit-body">{detail.body}</pre>}
      <div className="commit-meta">
        <span title={detail.hash}>commit <code>{shortHash(detail.hash)}</code></span>
        {detail.parents.map((parent) => (
          <button key={parent} className="link" onClick={() => select({ kind: "commit", hash: parent })}>pai {shortHash(parent)}</button>
        ))}
      </div>
      <ChangedFileList files={detail.files} revision={detail.hash} parents={detail.parents} source="commit" />
    </div>
  );
}

/** Detalhe de um stash: arquivos guardados. */
export function StashPanel({ stashRef, message }: { stashRef: string; message: string }) {
  const { api, repo, runAction } = useWorkspace();
  const [files, setFiles] = useState<ChangedFile[] | null>(null);
  useEffect(() => {
    api.stashFiles(repo, stashRef).then((loaded) => setFiles(loaded.files), () => setFiles([]));
  }, [api, repo, stashRef]);
  return (
    <div className="panel commit-panel">
      <h2 className="commit-subject">▤ {message}</h2>
      <div className="row-buttons">
        <button className="primary" onClick={() => void runAction("stash-pop", { stash: stashRef }, "Stash aplicado")}>Pop</button>
        <button onClick={() => void runAction("stash-apply", { stash: stashRef }, "Stash aplicado")}>Aplicar</button>
      </div>
      {files && <ChangedFileList files={files} revision={stashRef} parents={[]} source="stash" />}
    </div>
  );
}

interface ChangedFileListProps {
  files: ChangedFile[];
  revision: string;
  parents: string[];
  source: "commit" | "stash";
}

function ChangedFileList({ files, revision, parents, source }: ChangedFileListProps) {
  const { diff, openDiff, openOverlay } = useWorkspace();
  const openMenu = useContextMenu();
  return (
    <section className="file-section">
      <header><h3>Arquivos <span className="count">{files.length}</span></h3></header>
      <ul>
        {files.map((file) => (
          <FileRow
            key={file.path}
            path={file.path}
            originalPath={file.originalPath}
            status={file.status}
            selected={diff?.query.path === file.path && diff.query.revision === revision}
            onOpen={() => openDiff({ mode: "readonly", query: { source, path: file.path, revision, parents } })}
            onContextMenu={(event) => openMenu(event, [{ label: "Histórico do arquivo", onSelect: () => openOverlay({ kind: "history", path: file.path }) }, { label: "Blame neste commit", onSelect: () => openOverlay({ kind: "blame", path: file.path, revision: source === "commit" ? revision : undefined }), disabled: source !== "commit" || file.status === "D" }, { label: "Copiar caminho", onSelect: () => void navigator.clipboard.writeText(file.path) }])}
          />
        ))}
      </ul>
    </section>
  );
}
