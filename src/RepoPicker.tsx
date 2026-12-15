import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import type { RepoEntry } from "../shared/ramo-types.ts";
import type { RamoApi } from "./ramo-api.ts";
import { mergeRepoLists, searchRepos, type RepoSearchItem } from "./repo-search.ts";
import { useDialogs } from "./ui/dialogs.tsx";
import { useToast } from "./ui/Toasts.tsx";

interface RepoPickerProps {
  api: RamoApi;
  onOpen: (repo: RepoEntry) => void;
}

type Attempt = (label: string, task: () => Promise<RepoEntry>) => Promise<void>;

/**
 * Tela inicial: uma busca única sobre os repos recentes e os encontrados na home.
 * Setas escolhem, Enter abre; digitar um caminho começando com "/" e Enter abre aquela pasta.
 */
export function RepoPicker({ api, onOpen }: RepoPickerProps) {
  const { recent, discovered, home, reload } = useRepoLists(api);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const toast = useToast();
  const results = useMemo(() => searchRepos(mergeRepoLists(recent, discovered ?? []), query), [recent, discovered, query]);
  useEffect(() => setActive(0), [query]);

  const attempt: Attempt = async (label, task) => {
    try {
      onOpen(await task());
    } catch (error) {
      toast("erro", label, error instanceof Error ? error.message : String(error));
    }
  };
  // Encontrados ainda não estão na lista do servidor: abrir registra o repo antes.
  const open = (item: RepoSearchItem) => (item.recent ? onOpen(item) : void attempt("Abrir repositório", () => api.openRepo(item.path)));
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown") (event.preventDefault(), setActive(Math.min(active + 1, results.length - 1)));
    if (event.key === "ArrowUp") (event.preventDefault(), setActive(Math.max(active - 1, 0)));
    if (event.key !== "Enter") return;
    if (results[active]) return open(results[active]);
    if (query.trim().startsWith("/")) void attempt("Abrir repositório", () => api.openRepo(query.trim()));
  };

  return (
    <div className="picker">
      <div className="picker-card">
        <h1><img src="/ramo.svg" alt="" width={40} /> Ramo</h1>
        <p className="muted">Cliente git local. Nada sai do seu computador além do que o próprio git envia (fetch/push).</p>
        <div className="picker-actions">
          <input autoFocus className="repo-search" placeholder="Buscar repositório pelo nome ou pasta — ou digite um caminho /…" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKeyDown} />
          <CreateButtons api={api} home={home} attempt={attempt} />
        </div>
        <SearchStatus discovering={discovered === null} home={home} total={results.length} query={query} />
        <ul className="repo-list">
          {results.map((item, index) => (
            <RepoRow key={item.path} item={item} active={index === active} onOpen={() => open(item)} onHover={() => setActive(index)} onRemove={() => void api.removeRepo(item.path).then(reload)} />
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Recentes vêm na hora; a procura na home roda em segundo plano (null = ainda procurando). */
function useRepoLists(api: RamoApi) {
  const [recent, setRecent] = useState<RepoEntry[]>([]);
  const [discovered, setDiscovered] = useState<RepoEntry[] | null>(null);
  const [home, setHome] = useState("");
  const reload = () => api.listRepos().then((result) => (setRecent(result.repos), setHome(result.home)));
  useEffect(() => {
    void reload();
    api.discoverRepos().then((result) => setDiscovered(result.repos), () => setDiscovered([]));
  }, [api]);
  return { recent, discovered, home, reload };
}

function SearchStatus({ discovering, home, total, query }: { discovering: boolean; home: string; total: number; query: string }) {
  const typedPath = query.trim().startsWith("/");
  return (
    <p className="muted search-status">
      {total === 0 && typedPath ? "Enter abre esta pasta como repositório." : `${total} repositório${total === 1 ? "" : "s"}`}
      {discovering && ` · procurando repos em ${home}…`}
      {!typedPath && total > 0 && " · ↑↓ escolhe, Enter abre"}
    </p>
  );
}

interface RepoRowProps {
  item: RepoSearchItem;
  active: boolean;
  onOpen: () => void;
  onHover: () => void;
  onRemove: () => void;
}

function RepoRow({ item, active, onOpen, onHover, onRemove }: RepoRowProps) {
  return (
    <li className={active ? "active" : ""} onClick={onOpen} onMouseEnter={onHover} ref={(element) => active && element?.scrollIntoView({ block: "nearest" })}>
      <strong>{item.name}</strong>
      <span className="muted">{item.path}</span>
      {item.recent && <span className="recent-badge">recente</span>}
      {item.recent && <button className="icon-button" title="Tirar dos recentes (não apaga nada)" onClick={(e) => (e.stopPropagation(), onRemove())}>✕</button>}
    </li>
  );
}

function CreateButtons({ api, home, attempt }: { api: RamoApi; home: string; attempt: Attempt }) {
  const { prompt } = useDialogs();
  const clone = async () => {
    const answer = await prompt({ title: "Clonar repositório", fields: [{ name: "url", label: "URL", placeholder: "https://github.com/dono/repo.git" }, { name: "destino", label: "Pasta onde criar o clone", initial: `${home}/src` }], confirmLabel: "Clonar" });
    if (answer) await attempt("Clonar", () => api.cloneRepo(answer.text.url, answer.text.destino));
  };
  const create = async () => {
    const answer = await prompt({ title: "Novo repositório", fields: [{ name: "caminho", label: "Pasta (criada se não existir)", initial: `${home}/` }], confirmLabel: "Criar" });
    if (answer) await attempt("Criar repositório", () => api.initRepo(answer.text.caminho));
  };
  return (
    <>
      <button onClick={() => void clone()}>Clonar…</button>
      <button onClick={() => void create()}>Novo…</button>
    </>
  );
}
