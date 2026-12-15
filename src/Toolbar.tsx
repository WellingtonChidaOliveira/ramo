import type { MouseEvent } from "react";
import { useRefMenus } from "./use-ref-menus.ts";
import { useContextMenu } from "./ui/ContextMenu.tsx";
import { useDialogs } from "./ui/dialogs.tsx";
import { useWorkspace } from "./workspace-context.ts";

interface ToolbarProps {
  repoName: string;
  search: string;
  onSearch: (text: string) => void;
  onLeave: () => void;
}

/** Barra de cima: repo, branch atual, desfazer, fetch/pull/push, branch, stash/pop e busca. */
export function Toolbar({ repoName, search, onSearch, onLeave }: ToolbarProps) {
  const { data, runAction, reloadAll } = useWorkspace();
  const { createBranchAt } = useRefMenus();
  const status = data.status;
  const branch = data.refs?.currentBranch ?? (data.refs?.head ? "HEAD destacado" : "sem commits");
  const hasStash = (data.refs?.stashes.length ?? 0) > 0;
  return (
    <header className="toolbar">
      <button className="repo-button" onClick={onLeave} title="Trocar de repositório (Ctrl+P)">◂ {repoName}</button>
      <span className="branch-badge" title={status?.upstream ? `rastreando ${status.upstream}` : "sem upstream"}>
        ⎇ {branch}
        {status && status.ahead > 0 && <span className="track ahead">↑{status.ahead}</span>}
        {status && status.behind > 0 && <span className="track behind">↓{status.behind}</span>}
      </span>
      <div className="toolbar-actions">
        <ToolButton icon="↶" label="Desfazer" title="Desfazer o último commit (mantém as mudanças preparadas)" onClick={() => void undoCommit(runAction)} disabled={!data.refs?.head} />
        <ToolButton icon="⟳" label="Fetch" title="Buscar de todos os remotos" onClick={() => void runAction("fetch", {}, "Fetch concluído")} />
        <PullButton />
        <PushButton />
        <ToolButton icon="⎇" label="Branch" title="Nova branch a partir do HEAD" onClick={() => void createBranchAt("HEAD")} disabled={!data.refs?.head} />
        <StashButton />
        <ToolButton icon="⇡" label="Pop" title="Aplicar e remover o último stash" onClick={() => void runAction("stash-pop", {}, "Stash aplicado")} disabled={!hasStash} />
        <ToolButton icon="↻" label="Atualizar" title="Recarregar tudo" onClick={() => void reloadAll()} />
      </div>
      <input className="search" type="search" placeholder="Buscar commit (mensagem, autor, hash)" value={search} onChange={(e) => onSearch(e.target.value)} />
    </header>
  );
}

async function undoCommit(runAction: ReturnType<typeof useWorkspace>["runAction"]): Promise<void> {
  await runAction("undo-commit", {}, "Commit desfeito (mudanças continuam preparadas)");
}

function PullButton() {
  const { runAction } = useWorkspace();
  const openMenu = useContextMenu();
  const items = [
    { label: "Pull (só fast-forward)", onSelect: () => void runAction("pull", { modo: "ff-only" }, "Pull concluído") },
    { label: "Pull com merge", onSelect: () => void runAction("pull", { modo: "merge" }, "Pull concluído") },
    { label: "Pull com rebase", onSelect: () => void runAction("pull", { modo: "rebase" }, "Pull concluído") },
  ];
  return <ToolButton icon="⇣" label="Pull ▾" title="Clique para escolher o modo" onClick={(event) => openMenu(event, items)} />;
}

function PushButton() {
  const { runAction, data } = useWorkspace();
  const { confirm } = useDialogs();
  const openMenu = useContextMenu();
  const remote = data.refs?.remotes[0] ?? "origin";
  const forcePush = async () => {
    if (await confirm({ title: "Push forçado", message: "Sobrescreve a branch remota com a sua (com --force-with-lease: recusa se alguém enviou algo que você ainda não buscou).", danger: true, confirmLabel: "Forçar push" })) {
      await runAction("push", { remoto: remote, forcar: true }, "Push forçado concluído");
    }
  };
  const menu = [{ label: "Push forçado (with lease)…", onSelect: () => void forcePush(), danger: true }];
  return (
    <span onContextMenu={(event) => openMenu(event, menu)}>
      <ToolButton icon="⇡" label="Push" title={`Enviar a branch atual (clique direito: forçar). Sem upstream, publica em ${remote}.`} onClick={() => void runAction("push", { remoto: remote }, "Push concluído")} disabled={!data.refs?.currentBranch} />
    </span>
  );
}

function StashButton() {
  const { runAction, data } = useWorkspace();
  const { prompt } = useDialogs();
  const save = async () => {
    const answer = await prompt({ title: "Guardar mudanças (stash)", fields: [{ name: "mensagem", label: "Mensagem (opcional)" }], checkboxes: [{ name: "untracked", label: "Incluir arquivos novos (não rastreados)", initial: true }], confirmLabel: "Guardar" });
    if (answer) await runAction("stash-save", { mensagem: answer.text.mensagem, incluirNaoRastreados: answer.checked.untracked }, "Mudanças guardadas no stash");
  };
  return <ToolButton icon="▤" label="Stash" title="Guardar mudanças não commitadas" onClick={() => void save()} disabled={(data.status?.files.length ?? 0) === 0} />;
}

interface ToolButtonProps {
  icon: string;
  label: string;
  title: string;
  onClick: (event: MouseEvent) => void;
  disabled?: boolean;
}

function ToolButton({ icon, label, title, onClick, disabled }: ToolButtonProps) {
  return (
    <button className="tool-button" title={title} onClick={onClick} disabled={disabled}>
      <span className="tool-icon">{icon}</span>
      <span className="tool-label">{label}</span>
    </button>
  );
}
