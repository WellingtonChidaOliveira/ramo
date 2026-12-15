import type { GitRef, RefKind, RefsSnapshot, StashEntry } from "../shared/ramo-types.ts";
import type { GitRunner } from "./git-runner.ts";

const FIELD = "\x1f";
const REF_FORMAT = ["%(refname)", "%(objectname)", "%(*objectname)", "%(upstream:short)", "%(upstream:track)", "%(HEAD)"].join("%1f");
const KIND_BY_PREFIX: ReadonlyArray<[string, RefKind]> = [
  ["refs/heads/", "local"],
  ["refs/remotes/", "remote"],
  ["refs/tags/", "tag"],
];

/**
 * Branches locais/remotas, tags, stashes e remotos do repo — tudo o que a barra lateral mostra.
 * Ex.: const { refs, currentBranch } = await readRefsSnapshot(runner, "/repo")
 */
export async function readRefsSnapshot(runner: GitRunner, repo: string): Promise<RefsSnapshot> {
  const [refsOutput, head, branch, stashes, remotes] = await Promise.all([
    runner.run(repo, ["for-each-ref", `--format=${REF_FORMAT}`, "refs/heads", "refs/remotes", "refs/tags"]),
    runner.run(repo, ["rev-parse", "--verify", "--quiet", "HEAD"]).then((out) => out.trim() || null, () => null),
    runner.run(repo, ["symbolic-ref", "--quiet", "--short", "HEAD"]).then((out) => out.trim() || null, () => null),
    readStashes(runner, repo),
    runner.run(repo, ["remote"]).then((out) => out.split("\n").filter(Boolean)),
  ]);
  return { head, currentBranch: branch, refs: parseRefLines(refsOutput), stashes, remotes };
}

/** Ex.: parseRefLines("refs/heads/main\x1fabc\x1f\x1forigin/main\x1f[ahead 1]\x1f*\n") */
export function parseRefLines(output: string): GitRef[] {
  return output
    .split("\n")
    .filter((line) => line.length > 0)
    .map(parseRefLine)
    .filter((ref): ref is GitRef => ref !== null);
}

function parseRefLine(line: string): GitRef | null {
  const [fullName, objectName, peeled, upstream, track, headMark] = line.split(FIELD);
  const kindEntry = KIND_BY_PREFIX.find(([prefix]) => fullName.startsWith(prefix));
  // "origin/HEAD" é só um apelido do remoto; repetiria a branch padrão no grafo.
  if (kindEntry === undefined || fullName.endsWith("/HEAD")) return null;
  const [prefix, kind] = kindEntry;
  const { ahead, behind } = parseTrack(track ?? "");
  const target = peeled || objectName;
  return { fullName, shortName: fullName.slice(prefix.length), kind, target, upstream: upstream || null, ahead, behind, isCurrent: headMark === "*" };
}

/** Ex.: parseTrack("[ahead 2, behind 1]") → { ahead: 2, behind: 1 } */
export function parseTrack(track: string): { ahead: number; behind: number } {
  const ahead = /ahead (\d+)/.exec(track);
  const behind = /behind (\d+)/.exec(track);
  return { ahead: ahead ? Number(ahead[1]) : 0, behind: behind ? Number(behind[1]) : 0 };
}

async function readStashes(runner: GitRunner, repo: string): Promise<StashEntry[]> {
  const output = await runner.run(repo, ["stash", "list", "--format=%gd%x1f%H%x1f%gs"]);
  return output
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => {
      const [ref, hash, message] = line.split(FIELD);
      return { ref, hash, message };
    });
}
