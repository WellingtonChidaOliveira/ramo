import { useEffect, useState } from "react";
import type { RepoEntry } from "../shared/ramo-types.ts";
import type { RamoApi } from "./ramo-api.ts";
import { useDialogs } from "./ui/dialogs.tsx";
import { useToast } from "./ui/Toasts.tsx";

interface RepoPickerProps {
  api: RamoApi;
  onOpen: (repo: RepoEntry) => void;
}

/** Tela inicial: repos recentes, abrir por caminho, clonar, criar, e repos encontrados na home. */
export function RepoPicker({ api, onOpen }: RepoPickerProps) {
  const [recent, setRecent] = useState<RepoEntry[]>([]);
  const [home, setHome] = useState("");
  const [found, setFound] = useState<RepoEntry[] | null>(null);
  const toast = useToast();
  const reload = () => api.listRepos().then((result) => (setRecent(result.repos), setHome(result.home)));
  useEffect(() => void reload(), []);

  const attempt = async (label: string, task: () => Promise<RepoEntry>) => {
    try {
      onOpen(await task());
    } catch (error) {
      toast("erro", label, error instanceof Error ? error.message : String(error));
    }
  };
  const remove = async (repo: RepoEntry) => (await api.removeRepo(repo.path), void reload());

  return (
    <div className="picker">
      <div className="picker-card">
        <h1><img src="/ramo.svg" alt="" width={40} /> Ramo</h1>
        <p className="muted">Cliente git local. Nada sai do seu computador além do que o próprio git envia (fetch/push).</p>
        <PickerActions api={api} home={home} attempt={attempt} />
        <h2>Recentes</h2>
        {recent.length === 0 && <p className="muted">Nenhum repositório aberto ainda.</p>}
        <ul className="repo-list">
          {recent.map((repo) => (
            <li key={repo.path} onClick={() => onOpen(repo)}>
              <strong>{repo.name}</strong>
              <span className="muted">{repo.path}</span>
              <button className="icon-button" title="Tirar da lista (não apaga nada)" onClick={(e) => (e.stopPropagation(), void remove(repo))}>✕</button>
            </li>
          ))}
        </ul>
        <h2>Encontrados em {home}</h2>
        {found === null ? (
          <button onClick={() => void api.discoverRepos().then((result) => setFound(result.repos))}>Procurar repositórios</button>
        ) : (
          <ul className="repo-list">
            {found.map((repo) => (
              <li key={repo.path} onClick={() => void attempt("Abrir repositório", () => api.openRepo(repo.path))}>
                <strong>{repo.name}</strong>
                <span className="muted">{repo.path}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

interface PickerActionsProps {
  api: RamoApi;
  home: string;
  attempt: (label: string, task: () => Promise<RepoEntry>) => Promise<void>;
}

function PickerActions({ api, home, attempt }: PickerActionsProps) {
  const { prompt } = useDialogs();
  const [path, setPath] = useState("");
  const clone = async () => {
    const answer = await prompt({ title: "Clonar repositório", fields: [{ name: "url", label: "URL", placeholder: "https://github.com/dono/repo.git" }, { name: "destino", label: "Pasta onde criar o clone", initial: `${home}/src` }], confirmLabel: "Clonar" });
    if (answer) await attempt("Clonar", () => api.cloneRepo(answer.text.url, answer.text.destino));
  };
  const create = async () => {
    const answer = await prompt({ title: "Novo repositório", fields: [{ name: "caminho", label: "Pasta (criada se não existir)", initial: `${home}/` }], confirmLabel: "Criar" });
    if (answer) await attempt("Criar repositório", () => api.initRepo(answer.text.caminho));
  };
  return (
    <div className="picker-actions">
      <form onSubmit={(e) => (e.preventDefault(), void attempt("Abrir repositório", () => api.openRepo(path.trim())))}>
        <input placeholder={`${home}/meu-projeto`} value={path} onChange={(e) => setPath(e.target.value)} />
        <button className="primary" type="submit" disabled={path.trim() === ""}>Abrir</button>
      </form>
      <button onClick={() => void clone()}>Clonar…</button>
      <button onClick={() => void create()}>Novo repositório…</button>
    </div>
  );
}
