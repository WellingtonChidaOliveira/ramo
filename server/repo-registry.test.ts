import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { UnknownRepoError } from "./ramo-errors.ts";
import { repoNameFromUrl, RepoRegistry, type FolderBrowser, type RepoListFile } from "./repo-registry.ts";
import { FakeGitRunner } from "./test-support/fake-git-runner.ts";

/** Lista de repos em memória. */
class FakeRepoListFile implements RepoListFile {
  paths: string[];

  constructor(paths: string[] = []) {
    this.paths = paths;
  }

  async read(): Promise<string[]> {
    return [...this.paths];
  }

  async write(paths: string[]): Promise<void> {
    this.paths = [...paths];
  }
}

/** Árvore de pastas em memória: chave = pasta, valor = subpastas; repos marcados à parte. */
class FakeFolderBrowser implements FolderBrowser {
  readonly created: string[] = [];
  private readonly tree: Record<string, string[]>;
  private readonly repos: Set<string>;

  constructor(tree: Record<string, string[]>, repos: string[]) {
    this.tree = tree;
    this.repos = new Set(repos);
  }

  async listSubfolders(path: string): Promise<string[]> {
    return this.tree[path] ?? [];
  }

  async isGitRepoRoot(path: string): Promise<boolean> {
    return this.repos.has(path);
  }

  async ensureFolder(path: string): Promise<void> {
    this.created.push(path);
  }
}

describe("RepoRegistry", () => {
  it("abrir guarda a raiz do repo no topo, sem duplicar", async () => {
    const list = new FakeRepoListFile(["/b", "/proj"]);
    const runner = new FakeGitRunner().reply(["rev-parse", "--show-toplevel"], "/proj\n");
    const registry = new RepoRegistry(runner, list, new FakeFolderBrowser({}, []));
    const entry = await registry.open("/proj/src/");
    assert.deepEqual(entry, { path: "/proj", name: "proj" });
    assert.deepEqual(list.paths, ["/proj", "/b"]);
    assert.equal(runner.calls[0].repo, "/proj/src");
  });

  it("resolve só aceita repos abertos", async () => {
    const registry = new RepoRegistry(new FakeGitRunner(), new FakeRepoListFile(["/proj"]), new FakeFolderBrowser({}, []));
    assert.equal(await registry.resolve("/proj"), "/proj");
    await assert.rejects(registry.resolve("/etc"), UnknownRepoError);
  });

  it("recusa caminho relativo", async () => {
    const registry = new RepoRegistry(new FakeGitRunner(), new FakeRepoListFile(), new FakeFolderBrowser({}, []));
    await assert.rejects(registry.open("proj"), /caminho absoluto/);
  });

  it("descobre repos até 3 níveis, pulando ocultas e node_modules", async () => {
    const tree = { "/h": ["a", ".cache", "node_modules", "src"], "/h/src": ["x", "y"], "/h/src/y": ["z"], "/h/.cache": ["r"] };
    const browser = new FakeFolderBrowser(tree, ["/h/a", "/h/src/x", "/h/src/y/z", "/h/.cache/r"]);
    const registry = new RepoRegistry(new FakeGitRunner(), new FakeRepoListFile(), browser);
    assert.deepEqual((await registry.discover("/h")).map((repo) => repo.path), ["/h/a", "/h/src/x", "/h/src/y/z"]);
  });

  it("clone cria a pasta-mãe e clona com nome tirado da URL", async () => {
    const browser = new FakeFolderBrowser({}, []);
    const runner = new FakeGitRunner().reply(["rev-parse", "--show-toplevel"], "/src/app\n");
    await new RepoRegistry(runner, new FakeRepoListFile(), browser).clone("git@github.com:eu/app.git", "/src");
    assert.deepEqual(browser.created, ["/src"]);
    assert.deepEqual(runner.calls[0].args, ["clone", "--", "git@github.com:eu/app.git", "/src/app"]);
    assert.equal(repoNameFromUrl("https://x.org/a/b/"), "b");
    assert.throws(() => repoNameFromUrl("https://x.org/.."), /termina com o nome/);
  });
});
