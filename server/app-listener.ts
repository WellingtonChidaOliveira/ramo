import type { RequestListener } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRepoActions } from "./actions/action-registry.ts";
import { NodeGitRunner } from "./git-runner.ts";
import { createRamoListener } from "./http-api.ts";
import { JsonRepoListFile, NodeFolderBrowser, NodeRebaseScratch } from "./node-repo-storage.ts";
import { RepoRegistry } from "./repo-registry.ts";
import { DistFolderReader } from "./static-files.ts";

export function logJson(event: Record<string, unknown>): void {
  console.log(JSON.stringify({ app: "ramo", hora: new Date().toISOString(), ...event }));
}

export function createAppListener(): { listener: RequestListener; repoListPath: string } {
  const homeFolder = homedir();
  const repoListPath = process.env.RAMO_LISTA ?? join(homeFolder, ".config", "ramo", "repos.json");
  const distFolder = fileURLToPath(new URL("../dist", import.meta.url));
  const runner = new NodeGitRunner();
  const registry = new RepoRegistry(runner, new JsonRepoListFile(repoListPath), new NodeFolderBrowser());
  const listener = createRamoListener({
    runner,
    registry,
    actions: createRepoActions(new NodeRebaseScratch()),
    assets: new DistFolderReader(distFolder),
    homeFolder,
    log: logJson,
  });
  return { listener, repoListPath };
}
