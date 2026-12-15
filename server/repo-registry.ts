import { basename, isAbsolute, join, normalize } from "node:path";
import type { RepoEntry } from "../shared/ramo-types.ts";
import type { GitRunner } from "./git-runner.ts";
import { InvalidParamError, UnknownRepoError } from "./ramo-errors.ts";

/** Onde a lista de repos abertos fica salva. Os testes usam FakeRepoListFile. */
export interface RepoListFile {
  read(): Promise<string[]>;
  write(paths: string[]): Promise<void>;
}

/** Acesso às pastas para descobrir repos e criar pastas. Os testes usam FakeFolderBrowser. */
export interface FolderBrowser {
  listSubfolders(path: string): Promise<string[]>;
  isGitRepoRoot(path: string): Promise<boolean>;
  ensureFolder(path: string): Promise<void>;
}

// Pastas que nunca têm repos do usuário e deixariam a busca lenta.
const SKIPPED_FOLDERS = new Set(["node_modules", "snap", "target", "dist", "build", "vendor", "__pycache__"]);
const DISCOVERY_DEPTH = 3;

/**
 * Lista de repositórios abertos no app. Toda rota de repo passa por `resolve`, então o servidor
 * só roda git em pastas que o usuário abriu de propósito.
 * Ex.: const registry = new RepoRegistry(runner, listFile, browser); await registry.open("/home/eu/proj")
 */
export class RepoRegistry {
  private readonly runner: GitRunner;
  private readonly listFile: RepoListFile;
  private readonly browser: FolderBrowser;

  constructor(runner: GitRunner, listFile: RepoListFile, browser: FolderBrowser) {
    this.runner = runner;
    this.listFile = listFile;
    this.browser = browser;
  }

  async list(): Promise<RepoEntry[]> {
    return (await this.listFile.read()).map(toRepoEntry);
  }

  /** Abre um repo pelo caminho de qualquer pasta dentro dele; guarda a raiz. Recente vai para o topo. */
  async open(path: unknown): Promise<RepoEntry> {
    const folder = assertAbsoluteFolder(path, "caminho");
    const root = (await this.runner.run(folder, ["rev-parse", "--show-toplevel"])).trim();
    const others = (await this.listFile.read()).filter((saved) => saved !== root);
    await this.listFile.write([root, ...others]);
    return toRepoEntry(root);
  }

  async remove(path: string): Promise<void> {
    await this.listFile.write((await this.listFile.read()).filter((saved) => saved !== path));
  }

  /** Confirma que o caminho é um repo aberto. Ex.: await registry.resolve("/home/eu/proj") === "/home/eu/proj" */
  async resolve(path: unknown): Promise<string> {
    const saved = await this.listFile.read();
    if (typeof path === "string" && saved.includes(path)) return path;
    throw new UnknownRepoError(String(path));
  }

  /** Cria repo novo numa pasta (criando a pasta se preciso) e já o abre. */
  async init(path: unknown): Promise<RepoEntry> {
    const folder = assertAbsoluteFolder(path, "caminho");
    await this.browser.ensureFolder(folder);
    await this.runner.run(folder, ["init", "-b", "main"]);
    return this.open(folder);
  }

  /** Clona dentro de uma pasta-mãe, com o nome tirado da URL. Ex.: clone("git@github.com:a/b.git", "/home/eu/src") */
  async clone(url: unknown, parentFolder: unknown): Promise<RepoEntry> {
    const parent = assertAbsoluteFolder(parentFolder, "destino");
    const cloneUrl = assertCloneUrl(url);
    await this.browser.ensureFolder(parent);
    const target = join(parent, repoNameFromUrl(cloneUrl));
    await this.runner.run(parent, ["clone", "--", cloneUrl, target]);
    return this.open(target);
  }

  /** Procura repos git até 3 níveis abaixo da pasta (ex.: a home), para sugerir na tela inicial. */
  async discover(root: string): Promise<RepoEntry[]> {
    const found: string[] = [];
    await this.walk(root, 0, found);
    return found.sort().map(toRepoEntry);
  }

  private async walk(folder: string, depth: number, found: string[]): Promise<void> {
    if (await this.browser.isGitRepoRoot(folder)) return void found.push(folder);
    if (depth >= DISCOVERY_DEPTH) return;
    const children = await this.browser.listSubfolders(folder);
    const visible = children.filter((name) => !name.startsWith(".") && !SKIPPED_FOLDERS.has(name));
    await Promise.all(visible.map((name) => this.walk(join(folder, name), depth + 1, found)));
  }
}

function toRepoEntry(path: string): RepoEntry {
  return { path, name: basename(path) };
}

function assertAbsoluteFolder(value: unknown, param: string): string {
  if (typeof value === "string" && isAbsolute(value)) return normalize(value).replace(/\/+$/, "") || "/";
  throw new InvalidParamError(param, value, 'caminho absoluto de pasta, como "/home/eu/projeto"');
}

function assertCloneUrl(value: unknown): string {
  if (typeof value === "string" && value.trim() !== "" && !value.startsWith("-")) return value.trim();
  throw new InvalidParamError("url", value, 'URL de repositório, como "https://github.com/dono/repo.git"');
}

/** Ex.: repoNameFromUrl("git@github.com:dono/meu-app.git") === "meu-app" */
export function repoNameFromUrl(url: string): string {
  const last = url.replace(/[/\\]+$/, "").split(/[/:\\]/).at(-1) ?? "";
  const name = last.replace(/\.git$/, "");
  if (name === "" || name === "." || name === "..") throw new InvalidParamError("url", url, "URL que termina com o nome do repositório");
  return name;
}
