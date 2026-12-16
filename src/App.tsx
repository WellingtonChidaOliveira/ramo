import { useEffect, useMemo, useState } from "react";
import type { RepoEntry } from "../shared/ramo-types.ts";
import { readOpenRequest } from "./open-request.ts";
import { RamoApi } from "./ramo-api.ts";
import { RepoPicker } from "./RepoPicker.tsx";
import { RepoWorkspace } from "./RepoWorkspace.tsx";
import { ContextMenuProvider } from "./ui/ContextMenu.tsx";
import { DialogProvider } from "./ui/dialogs.tsx";
import { ToastProvider, useToast } from "./ui/Toasts.tsx";

const LAST_REPO_KEY = "ramo.ultimoRepo";

function readLastRepo(): RepoEntry | null {
  try {
    return JSON.parse(localStorage.getItem(LAST_REPO_KEY) ?? "null") as RepoEntry | null;
  } catch {
    return null;
  }
}

/** Raiz: reabre o último repo usado; sem ele, mostra a tela inicial. */
export function App() {
  const api = useMemo(() => new RamoApi(window.fetch.bind(window)), []);
  const [repo, setRepo] = useState<RepoEntry | null>(readLastRepo);
  const choose = (next: RepoEntry | null) => {
    localStorage.setItem(LAST_REPO_KEY, JSON.stringify(next));
    if (next === null) document.title = "Ramo";
    setRepo(next);
  };
  return (
    <ToastProvider>
      <OpenRequestHandler api={api} onOpen={choose} />
      <DialogProvider>
        <ContextMenuProvider>
          {repo ? <RepoWorkspace key={repo.path} api={api} repo={repo} onLeave={() => choose(null)} /> : <RepoPicker api={api} onOpen={choose} />}
        </ContextMenuProvider>
      </DialogProvider>
    </ToastProvider>
  );
}

// The Mac app opens a folder (Dock, Finder, `ramo .`) by loading "/?open=<path>".
function OpenRequestHandler({ api, onOpen }: { api: RamoApi; onOpen: (repo: RepoEntry) => void }) {
  const toast = useToast();
  useEffect(() => {
    const path = readOpenRequest(window.location.search);
    if (path === null) return;
    window.history.replaceState(null, "", window.location.pathname);
    api.openRepo(path).then(onOpen, (error: unknown) => toast("erro", "Abrir repositório", error instanceof Error ? error.message : String(error)));
  }, []);
  return null;
}
