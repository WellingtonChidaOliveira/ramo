import { createServer } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeGitRunner } from "./git-runner.ts";
import { createRamoListener } from "./http-api.ts";
import { createRepoActions } from "./actions/action-registry.ts";
import { JsonRepoListFile, NodeFolderBrowser, NodeRebaseScratch } from "./node-repo-storage.ts";
import { RepoRegistry } from "./repo-registry.ts";
import { DistFolderReader } from "./static-files.ts";

// Só 127.0.0.1: o app roda git nos seus repos, nada da rede deve alcançá-lo.
const HOST = "127.0.0.1";
const port = Number(process.env.RAMO_PORTA ?? 8480);
const homeFolder = homedir();
const repoListPath = process.env.RAMO_LISTA ?? join(homeFolder, ".config", "ramo", "repos.json");
const distFolder = fileURLToPath(new URL("../dist", import.meta.url));

function logJson(event: Record<string, unknown>): void {
  console.log(JSON.stringify({ app: "ramo", hora: new Date().toISOString(), ...event }));
}

const runner = new NodeGitRunner();
const registry = new RepoRegistry(runner, new JsonRepoListFile(repoListPath), new NodeFolderBrowser());
const server = createServer(createRamoListener({ runner, registry, actions: createRepoActions(new NodeRebaseScratch()), assets: new DistFolderReader(distFolder), homeFolder, log: logJson }));
server.listen(port, HOST, () => logJson({ evento: "no_ar", url: `http://localhost:${port}`, lista: repoListPath }));
