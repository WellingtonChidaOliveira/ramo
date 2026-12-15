import type { ReactNode } from "react";
import type { WorkingFile } from "../shared/ramo-types.ts";
import { CommitForm } from "./CommitForm.tsx";
import { FileRow } from "./FileRow.tsx";
import { useContextMenu } from "./ui/ContextMenu.tsx";
import { useDialogs } from "./ui/dialogs.tsx";
import { useWorkspace, type DiffMode } from "./workspace-context.ts";

/** Painel de alterações: conflitos, não preparados, preparados e o formulário de commit. */
export function WorkingTreePanel() {
  const { data } = useWorkspace();
  const files = data.status?.files ?? [];
  const conflicted = files.filter((file) => file.conflicted);
  const unstaged = files.filter((file) => !file.conflicted && file.worktreeStatus !== ".");
  const staged = files.filter((file) => !file.conflicted && file.indexStatus !== "." && file.indexStatus !== "?");
  return (
    <div className="panel working-panel">
      <OperationBanner />
      {conflicted.length > 0 && <ConflictList files={conflicted} />}
      <UnstagedList files={unstaged} />
      <StagedList files={staged} />
      <CommitForm stagedCount={staged.length} hasConflicts={conflicted.length > 0} />
    </div>
  );
}

function OperationBanner() {
  const { data, runAction } = useWorkspace();
  const operation = data.status?.operation;
  if (!operation) return null;
  return (
    <div className="operation-banner">
      <strong>{operation} em andamento</strong>
      <span>Resolva os conflitos, prepare os arquivos e continue — ou aborte para voltar ao estado anterior.</span>
      <div className="row-buttons">
        <button className="primary" onClick={() => void runAction("continue", { operacao: operation }, `Continuar ${operation}`)}>Continuar</button>
        <button className="danger" onClick={() => void runAction("abort", { operacao: operation }, `${operation} abortado`)}>Abortar</button>
      </div>
    </div>
  );
}

function ConflictList({ files }: { files: WorkingFile[] }) {
  const { runAction } = useWorkspace();
  return (
    <section className="file-section conflicts">
      <header><h3>Conflitos <span className="count">{files.length}</span></h3></header>
      <ul>
        {files.map((file) => (
          <OpenableFile key={file.path} file={file} mode="unstaged" status="U">
            <button title="Ficar com a versão atual (HEAD)" onClick={() => void runAction("resolve-side", { caminho: file.path, lado: "ours" }, "Conflito resolvido")}>Atual</button>
            <button title="Ficar com a versão que está entrando" onClick={() => void runAction("resolve-side", { caminho: file.path, lado: "theirs" }, "Conflito resolvido")}>Entrando</button>
            <button title="Já editei o arquivo: marcar como resolvido" onClick={() => void runAction("mark-resolved", { caminho: file.path }, "Marcado como resolvido")}>✓</button>
          </OpenableFile>
        ))}
      </ul>
    </section>
  );
}

function UnstagedList({ files }: { files: WorkingFile[] }) {
  const { runAction } = useWorkspace();
  const { confirm } = useDialogs();
  const discardAll = async () => {
    if (await confirm({ title: "Descartar tudo", message: "Volta todos os arquivos ao último commit e APAGA os arquivos novos não rastreados. Não dá para desfazer.", danger: true, confirmLabel: "Descartar tudo" })) {
      await runAction("discard-everything", {}, "Mudanças descartadas");
    }
  };
  return (
    <section className="file-section">
      <header>
        <h3>Não preparados <span className="count">{files.length}</span></h3>
        <button className="danger-text" disabled={files.length === 0} onClick={() => void discardAll()}>Descartar tudo</button>
        <button disabled={files.length === 0} onClick={() => void runAction("stage-all", {}, "Tudo preparado")}>Preparar tudo</button>
      </header>
      <ul>{files.map((file) => <UnstagedFile key={file.path} file={file} />)}</ul>
    </section>
  );
}

function UnstagedFile({ file }: { file: WorkingFile }) {
  const { runAction } = useWorkspace();
  const { confirm } = useDialogs();
  const untracked = file.worktreeStatus === "?";
  const discard = async () => {
    const message = untracked ? `Apagar o arquivo novo "${file.path}"? Ele nunca foi commitado, então não há como recuperar.` : `Descartar as mudanças não preparadas de "${file.path}"?`;
    if (!(await confirm({ title: untracked ? "Apagar arquivo" : "Descartar mudanças", message, danger: true, confirmLabel: untracked ? "Apagar" : "Descartar" }))) return;
    await runAction(untracked ? "delete-untracked" : "discard", { caminhos: [file.path] }, untracked ? "Arquivo apagado" : "Mudanças descartadas");
  };
  return (
    <OpenableFile file={file} mode="unstaged" status={file.worktreeStatus}>
      <button title="Descartar" onClick={() => void discard()}>↺</button>
      <button title="Preparar (stage)" className="primary" onClick={() => void runAction("stage", { caminhos: [file.path] })}>+</button>
    </OpenableFile>
  );
}

function StagedList({ files }: { files: WorkingFile[] }) {
  const { runAction } = useWorkspace();
  return (
    <section className="file-section">
      <header>
        <h3>Preparados <span className="count">{files.length}</span></h3>
        <button disabled={files.length === 0} onClick={() => void runAction("unstage-all", {}, "Nada preparado")}>Tirar tudo</button>
      </header>
      <ul>
        {files.map((file) => (
          <OpenableFile key={file.path} file={file} mode="staged" status={file.indexStatus}>
            <button title="Tirar do stage" onClick={() => void runAction("unstage", { caminhos: [file.path] })}>−</button>
          </OpenableFile>
        ))}
      </ul>
    </section>
  );
}

interface OpenableFileProps {
  file: WorkingFile;
  mode: Exclude<DiffMode, "readonly">;
  status: string;
  children: ReactNode;
}

/** Arquivo que abre o diff ao clicar e tem "histórico" no clique direito. */
function OpenableFile({ file, mode, status, children }: OpenableFileProps) {
  const { diff, openDiff, openOverlay } = useWorkspace();
  const openMenu = useContextMenu();
  const selected = diff?.mode === mode && diff.query.path === file.path;
  const untracked = file.worktreeStatus === "?";
  const open = () => openDiff({ mode, query: { source: mode, path: file.path, untracked: mode === "unstaged" && untracked } });
  const menu = [{ label: "Histórico do arquivo", onSelect: () => openOverlay({ kind: "history", path: file.path }), disabled: untracked }, { label: "Blame", onSelect: () => openOverlay({ kind: "blame", path: file.path }), disabled: untracked || file.worktreeStatus === "D" }, { label: "Copiar caminho", onSelect: () => void navigator.clipboard.writeText(file.path) }];
  return (
    <FileRow path={file.path} originalPath={file.originalPath} status={status} selected={selected} onOpen={open} onContextMenu={(event) => openMenu(event, menu)} actions={children} />
  );
}
