import type {
  ActionResult,
  ChangedFile,
  CommitDetail,
  BlameResult,
  CommitSummary,
  DiffSource,
  RebasePlanInfo,
  RefsSnapshot,
  RepoEntry,
  WorkingStatus,
} from "../shared/ramo-types.ts";

/** Faz a requisição HTTP; os testes trocam por um fake. */
export type FetchFunction = (input: string, init?: RequestInit) => Promise<Response>;

export class RamoApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface DiffQuery {
  source: DiffSource;
  path: string;
  revision?: string;
  parents?: string[];
  untracked?: boolean;
}

/**
 * Cliente tipado da API local do Ramo.
 * Ex.: const api = new RamoApi(fetch.bind(window)); const { repos } = await api.listRepos()
 */
export class RamoApi {
  private readonly fetchFn: FetchFunction;

  constructor(fetchFn: FetchFunction) {
    this.fetchFn = fetchFn;
  }

  listRepos(): Promise<{ repos: RepoEntry[]; home: string }> {
    return this.get("/api/repos");
  }

  discoverRepos(): Promise<{ repos: RepoEntry[] }> {
    return this.get("/api/repos/descobrir");
  }

  openRepo(path: string): Promise<RepoEntry> {
    return this.post("/api/repos", { caminho: path });
  }

  removeRepo(path: string): Promise<{ ok: true }> {
    return this.post("/api/repos/remover", { caminho: path });
  }

  initRepo(path: string): Promise<RepoEntry> {
    return this.post("/api/repos/iniciar", { caminho: path });
  }

  cloneRepo(url: string, parentFolder: string): Promise<RepoEntry> {
    return this.post("/api/repos/clonar", { url, destino: parentFolder });
  }

  commits(repo: string, limit: number): Promise<{ commits: CommitSummary[] }> {
    return this.get(`/api/commits?${query({ repo, limite: String(limit) })}`);
  }

  refs(repo: string): Promise<RefsSnapshot> {
    return this.get(`/api/refs?${query({ repo })}`);
  }

  status(repo: string): Promise<WorkingStatus> {
    return this.get(`/api/status?${query({ repo })}`);
  }

  commitDetail(repo: string, hash: string): Promise<CommitDetail> {
    return this.get(`/api/commit?${query({ repo, hash })}`);
  }

  stashFiles(repo: string, stash: string): Promise<{ files: ChangedFile[] }> {
    return this.get(`/api/stash?${query({ repo, stash })}`);
  }

  fileHistory(repo: string, path: string): Promise<{ commits: CommitSummary[] }> {
    return this.get(`/api/historico?${query({ repo, caminho: path })}`);
  }

  /** Ex.: await api.blame("/repo", "src/a.ts") — sem revisão, blame da pasta de trabalho. */
  blame(repo: string, path: string, revision?: string): Promise<BlameResult> {
    return this.get(`/api/blame?${query({ repo, caminho: path, ...(revision ? { revisao: revision } : {}) })}`);
  }

  rebasePlan(repo: string, base: string): Promise<RebasePlanInfo> {
    return this.get(`/api/rebase-plano?${query({ repo, base })}`);
  }

  async diff(repo: string, request: DiffQuery): Promise<string> {
    const params: Record<string, string> = { repo, origem: request.source, caminho: request.path };
    if (request.revision) params.revisao = request.revision;
    if (request.parents?.length) params.pais = request.parents.join(",");
    if (request.untracked) params.naoRastreado = "1";
    return (await this.get<{ diff: string }>(`/api/diff?${query(params)}`)).diff;
  }

  /** Ex.: await api.action("/repo", "checkout", { alvo: "main", tipo: "local" }) */
  action(repo: string, name: string, params: Record<string, unknown> = {}): Promise<ActionResult> {
    return this.post("/api/acao", { ...params, repo, acao: name });
  }

  private get<T>(path: string): Promise<T> {
    return this.request(path, { method: "GET" });
  }

  private post<T>(path: string, body: Record<string, unknown>): Promise<T> {
    // x-ramo: o servidor recusa POST sem ele (protege contra outros sites abertos no navegador).
    return this.request(path, { method: "POST", headers: { "content-type": "application/json", "x-ramo": "1" }, body: JSON.stringify(body) });
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    const response = await this.fetchFn(path, init);
    const body: unknown = await response.json().catch(() => ({}));
    if (response.ok) return body as T;
    const message = (body as { erro?: string }).erro ?? `HTTP ${response.status} em ${path}`;
    throw new RamoApiError(message, response.status);
  }
}

function query(params: Record<string, string>): string {
  return new URLSearchParams(params).toString();
}
