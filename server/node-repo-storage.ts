import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { RebaseScratch } from "./interactive-rebase.ts";
import type { FolderBrowser, RepoListFile } from "./repo-registry.ts";

/** Lista de repos num JSON (ex.: ~/.config/ramo/repos.json). Arquivo ausente = lista vazia. */
export class JsonRepoListFile implements RepoListFile {
  private readonly filePath: string;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  async read(): Promise<string[]> {
    const text = await readFile(this.filePath, "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return "[]";
      throw error;
    });
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed)) throw new Error(`${this.filePath} corrompido: ${text.slice(0, 80)}; esperado lista JSON de caminhos`);
    return parsed.filter((item): item is string => typeof item === "string");
  }

  async write(paths: string[]): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, JSON.stringify(paths, null, 2) + "\n", "utf8");
  }
}

/** Navegação real no disco. */
export class NodeFolderBrowser implements FolderBrowser {
  async listSubfolders(path: string): Promise<string[]> {
    const entries = await readdir(path, { withFileTypes: true }).catch(() => []);
    return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  }

  async isGitRepoRoot(path: string): Promise<boolean> {
    // .git é pasta num repo normal e arquivo em worktrees/submódulos.
    return stat(join(path, ".git")).then(() => true, () => false);
  }

  async ensureFolder(path: string): Promise<void> {
    await mkdir(path, { recursive: true });
  }
}

/** Pasta do rebase interativo dentro do .git (sobrevive a um rebase parado por conflito). */
export class NodeRebaseScratch implements RebaseScratch {
  async replace(folder: string, files: Record<string, string>): Promise<void> {
    await rm(folder, { recursive: true, force: true });
    await mkdir(folder, { recursive: true });
    await Promise.all(Object.entries(files).map(([name, content]) => writeFile(join(folder, name), content, "utf8")));
  }
}
