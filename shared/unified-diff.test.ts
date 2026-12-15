import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildSingleHunkPatch, parseUnifiedDiff } from "./unified-diff.ts";

const TWO_HUNKS = [
  "diff --git a/f.txt b/f.txt",
  "index 1111111..2222222 100644",
  "--- a/f.txt",
  "+++ b/f.txt",
  "@@ -1,2 +1,2 @@",
  "-um",
  "+UM",
  " dois",
  "@@ -10,1 +10,2 @@ fim",
  " dez",
  "+onze",
  "\\ No newline at end of file",
  "",
].join("\n");

describe("parseUnifiedDiff", () => {
  it("separa cabeçalho e hunks com números de linha", () => {
    const diff = parseUnifiedDiff(TWO_HUNKS);
    assert.equal(diff.fileHeader.length, 4);
    assert.equal(diff.hunks.length, 2);
    assert.deepEqual(diff.hunks[0].lines[0], { kind: "del", text: "um", oldNumber: 1, newNumber: null });
    assert.deepEqual(diff.hunks[0].lines[1], { kind: "add", text: "UM", oldNumber: null, newNumber: 1 });
    assert.deepEqual(diff.hunks[0].lines[2], { kind: "ctx", text: "dois", oldNumber: 2, newNumber: 2 });
    assert.equal(diff.hunks[1].lines[1].newNumber, 11);
    assert.equal(diff.hunks[1].lines[2].kind, "note");
  });

  it("marca arquivo binário", () => {
    const diff = parseUnifiedDiff("diff --git a/i.png b/i.png\nBinary files a/i.png and b/i.png differ\n");
    assert.equal(diff.isBinary, true);
    assert.equal(diff.hunks.length, 0);
  });

  it("monta patch de um hunk só", () => {
    const patch = buildSingleHunkPatch(parseUnifiedDiff(TWO_HUNKS), 1);
    assert.ok(patch.startsWith("diff --git a/f.txt b/f.txt\n"));
    assert.ok(patch.includes("@@ -10,1 +10,2 @@ fim\n dez\n+onze\n"));
    assert.ok(!patch.includes("+UM"));
  });

  it("recusa hunk inexistente com a contagem na mensagem", () => {
    assert.throws(() => buildSingleHunkPatch(parseUnifiedDiff(TWO_HUNKS), 5), /hunk 5 não existe; o diff tem 2 hunks/);
  });
});
