import { useCallback, useEffect, useRef, useState } from "react";
import type { CommitSummary, RefsSnapshot, WorkingStatus } from "../shared/ramo-types.ts";
import type { RamoApi } from "./ramo-api.ts";

// Status (arquivos alterados) muda fora do app, no editor; o resto só muda por ações ou fetch.
const STATUS_POLL_MS = 3000;

export interface RepoData {
  commits: CommitSummary[];
  refs: RefsSnapshot | null;
  status: WorkingStatus | null;
  loadError: string | null;
  commitLimit: number;
}

export interface RepoDataControls {
  data: RepoData;
  reloadAll: () => Promise<void>;
  loadMoreCommits: () => void;
}

const EMPTY: RepoData = { commits: [], refs: null, status: null, loadError: null, commitLimit: 400 };

/**
 * Carrega commits, refs e status do repo; recarrega ao focar a janela e consulta o status periodicamente.
 * Ex.: const { data, reloadAll } = useRepoData(api, "/home/eu/proj")
 */
export function useRepoData(api: RamoApi, repo: string): RepoDataControls {
  const [data, setData] = useState<RepoData>(EMPTY);
  const limitRef = useRef(EMPTY.commitLimit);

  const reloadAll = useCallback(async () => {
    try {
      const [commits, refs, status] = await Promise.all([api.commits(repo, limitRef.current), api.refs(repo), api.status(repo)]);
      setData({ commits: commits.commits, refs, status, loadError: null, commitLimit: limitRef.current });
    } catch (error) {
      setData((current) => ({ ...current, loadError: error instanceof Error ? error.message : String(error) }));
    }
  }, [api, repo]);

  const pollStatus = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    const status = await api.status(repo).catch(() => null);
    if (status !== null) setData((current) => ({ ...current, status }));
  }, [api, repo]);

  const loadMoreCommits = useCallback(() => {
    limitRef.current += 1000;
    void reloadAll();
  }, [reloadAll]);

  useEffect(() => {
    setData(EMPTY);
    limitRef.current = EMPTY.commitLimit;
    void reloadAll();
    const timer = window.setInterval(() => void pollStatus(), STATUS_POLL_MS);
    const onFocus = () => void reloadAll();
    window.addEventListener("focus", onFocus);
    return () => (window.clearInterval(timer), window.removeEventListener("focus", onFocus));
  }, [reloadAll, pollStatus]);

  return { data, reloadAll, loadMoreCommits };
}
