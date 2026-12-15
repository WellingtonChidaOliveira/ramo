import { createContext, useContext } from "react";
import type { RamoApi, DiffQuery } from "./ramo-api.ts";
import type { RepoData } from "./use-repo-data.ts";

/** O que está selecionado no painel da direita. */
export type Selection =
  | { kind: "wip" }
  | { kind: "commit"; hash: string }
  | { kind: "stash"; ref: string; hash: string; message: string }
  | { kind: "none" };

/** Que botões de hunk o diff aberto oferece. */
export type DiffMode = "unstaged" | "staged" | "readonly";

export interface OpenDiff {
  query: DiffQuery;
  mode: DiffMode;
}

/** Tela que ocupa o centro no lugar do grafo. */
export type CenterOverlay =
  | { kind: "history"; path: string }
  | { kind: "blame"; path: string; revision?: string }
  | { kind: "rebase"; base: string };

export interface Workspace {
  api: RamoApi;
  repo: string;
  data: RepoData;
  selection: Selection;
  select: (selection: Selection) => void;
  diff: OpenDiff | null;
  openDiff: (diff: OpenDiff | null) => void;
  overlay: CenterOverlay | null;
  /** Abre histórico, blame ou rebase no lugar do grafo (null volta ao grafo). */
  openOverlay: (overlay: CenterOverlay | null) => void;
  /**
   * Roda uma ação git, mostra o resultado e recarrega tudo. Devolve true se deu certo.
   * Ex.: await runAction("fetch", {}, "Fetch")
   */
  runAction: (name: string, params?: Record<string, unknown>, label?: string) => Promise<boolean>;
  reloadAll: () => Promise<void>;
  loadMoreCommits: () => void;
}

export const WorkspaceContext = createContext<Workspace | null>(null);

/** Ex.: const { runAction, data } = useWorkspace() */
export function useWorkspace(): Workspace {
  const workspace = useContext(WorkspaceContext);
  if (workspace === null) throw new Error("useWorkspace fora de <WorkspaceContext.Provider>; use dentro de RepoWorkspace");
  return workspace;
}
