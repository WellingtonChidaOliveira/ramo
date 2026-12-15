import { useCallback, useEffect, useMemo, useState } from "react";
import type { RepoEntry } from "../shared/ramo-types.ts";
import { CommitGraph } from "./CommitGraph.tsx";
import { CommitPanel, StashPanel } from "./CommitPanel.tsx";
import { DiffView } from "./DiffView.tsx";
import { BlameView } from "./BlameView.tsx";
import { FileHistoryView } from "./FileHistoryView.tsx";
import { InteractiveRebaseView } from "./InteractiveRebaseView.tsx";
import type { RamoApi } from "./ramo-api.ts";
import { Sidebar } from "./Sidebar.tsx";
import { Toolbar } from "./Toolbar.tsx";
import { useRepoData } from "./use-repo-data.ts";
import { useToast } from "./ui/Toasts.tsx";
import { WorkingTreePanel } from "./WorkingTreePanel.tsx";
import { WorkspaceContext, type CenterOverlay, type OpenDiff, type Selection, type Workspace } from "./workspace-context.ts";

/** Tela de um repositório aberto: barra de cima, lateral, grafo (ou diff/histórico) e painel da direita. */
export function RepoWorkspace({ api, repo, onLeave }: { api: RamoApi; repo: RepoEntry; onLeave: () => void }) {
  const workspace = useWorkspaceState(api, repo.path);
  const [search, setSearch] = useState("");
  useEscapeClosesDiff(workspace);
  useRepoSwitchShortcut(onLeave);
  useEffect(() => void (document.title = `${repo.name} — Ramo`), [repo.name]);
  return (
    <WorkspaceContext.Provider value={workspace}>
      <div className="workspace">
        <Toolbar repoName={repo.name} search={search} onSearch={setSearch} onLeave={onLeave} />
        {workspace.data.loadError && <div className="load-error">{workspace.data.loadError}</div>}
        <div className="workspace-body">
          <Sidebar />
          <main className="center">{centerView(workspace, search)}</main>
          <RightPanel selection={workspace.selection} />
        </div>
      </div>
    </WorkspaceContext.Provider>
  );
}

function centerView(workspace: Workspace, search: string) {
  const overlay = workspace.overlay;
  if (overlay?.kind === "history") return <FileHistoryView path={overlay.path} />;
  if (overlay?.kind === "blame") return <BlameView key={`${overlay.path}@${overlay.revision}`} path={overlay.path} revision={overlay.revision} />;
  if (overlay?.kind === "rebase") return <InteractiveRebaseView key={overlay.base} base={overlay.base} />;
  if (workspace.diff) return <DiffView diff={workspace.diff} />;
  return <CommitGraph search={search} />;
}

function RightPanel({ selection }: { selection: Selection }) {
  if (selection.kind === "wip") return <WorkingTreePanel />;
  if (selection.kind === "commit") return <CommitPanel hash={selection.hash} />;
  if (selection.kind === "stash") return <StashPanel stashRef={selection.ref} message={selection.message} />;
  return <div className="panel"><p className="empty-note">Selecione um commit ou as alterações.</p></div>;
}

function useWorkspaceState(api: RamoApi, repo: string): Workspace {
  const { data, reloadAll, loadMoreCommits } = useRepoData(api, repo);
  const [selection, select] = useState<Selection>({ kind: "wip" });
  const [diff, openDiff] = useState<OpenDiff | null>(null);
  const [overlay, openOverlay] = useState<CenterOverlay | null>(null);
  const runAction = useActionRunner(api, repo, reloadAll);
  useEffect(() => (select({ kind: "wip" }), openDiff(null), openOverlay(null)), [repo]);
  return useMemo(
    () => ({ api, repo, data, selection, select, diff, openDiff, overlay, openOverlay, runAction, reloadAll, loadMoreCommits }),
    [api, repo, data, selection, diff, overlay, runAction, reloadAll, loadMoreCommits],
  );
}

/** Roda ação no servidor, mostra a saída do git num aviso e recarrega os dados. */
function useActionRunner(api: RamoApi, repo: string, reloadAll: () => Promise<void>) {
  const toast = useToast();
  return useCallback(
    async (name: string, params: Record<string, unknown> = {}, label?: string) => {
      try {
        const result = await api.action(repo, name, params);
        if (label) toast("ok", label, result.output);
        return true;
      } catch (error) {
        toast("erro", label ? `${label}: falhou` : `Falhou: ${name}`, error instanceof Error ? error.message : String(error));
        return false;
      } finally {
        await reloadAll();
      }
    },
    [api, repo, reloadAll, toast],
  );
}

function useEscapeClosesDiff(workspace: Workspace): void {
  const { openDiff, openOverlay } = workspace;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
      if (event.key === "Escape" && !typing) (openDiff(null), openOverlay(null));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openDiff, openOverlay]);
}

/** Ctrl+P (como a paleta do GitKraken) volta para a busca de repositórios. */
function useRepoSwitchShortcut(onLeave: () => void): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "p") return;
      // Sem isso o navegador abriria a janela de impressão.
      event.preventDefault();
      onLeave();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onLeave]);
}
