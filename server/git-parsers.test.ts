import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fileDiffArgs, parseNameStatusZ } from "./git-diff.ts";
import { parseSummaryRecords } from "./git-log.ts";
import { parseRefLines, parseTrack } from "./git-refs.ts";
import { detectOperation, parsePorcelainV2 } from "./git-status.ts";

describe("parsers da saída do git", () => {
  it("log: registros separados por \\x1e, campos por \\x1f, raiz sem pais", () => {
    const output = "aaa\x1fbbb ccc\x1fAna\x1fana@x\x1f1700000000\x1fMerge x\x1e\nbbb\x1f\x1fBia\x1fbia@x\x1f1600000000\x1fInício\x1e\n";
    const commits = parseSummaryRecords(output);
    assert.equal(commits.length, 2);
    assert.deepEqual(commits[0].parents, ["bbb", "ccc"]);
    assert.deepEqual(commits[1].parents, []);
    assert.equal(commits[1].subject, "Início");
    assert.equal(commits[0].authorTime, 1700000000);
  });

  it("refs: tipos, upstream, tag anotada descascada e origin/HEAD ignorado", () => {
    const lines = [
      "refs/heads/main\x1faaa\x1f\x1forigin/main\x1f[ahead 2, behind 1]\x1f*",
      "refs/remotes/origin/HEAD\x1faaa\x1f\x1f\x1f\x1f ",
      "refs/remotes/origin/main\x1fbbb\x1f\x1f\x1f\x1f ",
      "refs/tags/v1\x1ftagobj\x1fccc\x1f\x1f\x1f ",
    ].join("\n");
    const refs = parseRefLines(lines);
    assert.deepEqual(refs.map((ref) => [ref.kind, ref.shortName, ref.target]), [["local", "main", "aaa"], ["remote", "origin/main", "bbb"], ["tag", "v1", "ccc"]]);
    assert.equal(refs[0].isCurrent, true);
    assert.equal(refs[0].ahead, 2);
    assert.equal(refs[0].behind, 1);
    assert.deepEqual(parseTrack("[gone]"), { ahead: 0, behind: 0 });
  });

  it("status v2: branch, ahead/behind, modificado, renomeado, conflito e novo com espaço no nome", () => {
    const output = [
      "# branch.oid abc",
      "# branch.head main",
      "# branch.upstream origin/main",
      "# branch.ab +3 -1",
      "1 .M N... 100644 100644 100644 h1 h2 src/a b.ts",
      "2 R. N... 100644 100644 100644 h1 h2 R100 novo.ts",
      "velho.ts",
      "u UU N... 100644 100644 100644 100644 h1 h2 h3 conflito.ts",
      "? notas novas.md",
      "",
    ].join("\0");
    const status = parsePorcelainV2(output);
    assert.equal(status.branch, "main");
    assert.equal(status.upstream, "origin/main");
    assert.deepEqual([status.ahead, status.behind], [3, 1]);
    assert.deepEqual(status.files.map((f) => [f.path, f.indexStatus, f.worktreeStatus, f.conflicted]), [
      ["src/a b.ts", ".", "M", false],
      ["novo.ts", "R", ".", false],
      ["conflito.ts", "U", "U", true],
      ["notas novas.md", ".", "?", false],
    ]);
    assert.equal(status.files[1].originalPath, "velho.ts");
  });

  it("status: HEAD destacado vira branch null; operação pelo arquivo em .git", () => {
    assert.equal(parsePorcelainV2("# branch.head (detached)\0").branch, null);
    assert.equal(detectOperation("/r/.git", (path) => path === "/r/.git/rebase-merge"), "rebase");
    assert.equal(detectOperation("/r/.git", () => false), null);
  });

  it("name-status -z com renomeação", () => {
    const files = parseNameStatusZ("M\0a.ts\0R087\0velho.ts\0novo.ts\0D\0x.ts\0");
    assert.deepEqual(files, [
      { path: "a.ts", originalPath: null, status: "M" },
      { path: "novo.ts", originalPath: "velho.ts", status: "R" },
      { path: "x.ts", originalPath: null, status: "D" },
    ]);
  });

  it("argumentos de diff por origem", () => {
    assert.deepEqual(fileDiffArgs({ source: "staged", path: "a" }).slice(-3), ["--cached", "--", "a"]);
    assert.deepEqual(fileDiffArgs({ source: "unstaged", path: "n", untracked: true }).slice(-4), ["--no-index", "--", "/dev/null", "n"]);
    assert.deepEqual(fileDiffArgs({ source: "commit", path: "a", revision: "c", parents: ["p"] }).slice(-4), ["p", "c", "--", "a"]);
    assert.ok(fileDiffArgs({ source: "commit", path: "a", revision: "c", parents: [] }).includes("4b825dc642cb6eb9a060e54bf8d69288fbee4904"), "raiz compara com árvore vazia");
  });
});
