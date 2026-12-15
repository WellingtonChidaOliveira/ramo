import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPartialHunkPatch } from "./partial-patch.ts";
import { parseUnifiedDiff } from "./unified-diff.ts";

// Hunk: ctx "a", -b, +B, +novo, ctx "c"  → índices de linha 0..4
const DIFF = parseUnifiedDiff(["diff --git a/f b/f", "--- a/f", "+++ b/f", "@@ -1,3 +1,4 @@ fn", " a", "-b", "+B", "+novo", " c", ""].join("\n"));

function bodyOf(patch: string): string[] {
  return patch.split("\n").slice(3, -1);
}

describe("buildPartialHunkPatch", () => {
  it("preparar só '+novo': '-b' vira contexto e '+B' some", () => {
    assert.deepEqual(bodyOf(buildPartialHunkPatch(DIFF, 0, new Set([3]), false)), ["@@ -1,3 +1,4 @@ fn", " a", " b", "+novo", " c"]);
  });

  it("preparar só '-b': linha apagada sem as adições", () => {
    assert.deepEqual(bodyOf(buildPartialHunkPatch(DIFF, 0, new Set([1]), false)), ["@@ -1,3 +1,2 @@ fn", " a", "-b", " c"]);
  });

  it("reverso (tirar do stage/descartar) só '+B': '+novo' vira contexto e '-b' some", () => {
    assert.deepEqual(bodyOf(buildPartialHunkPatch(DIFF, 0, new Set([2]), true)), ["@@ -1,3 +1,4 @@ fn", " a", "+B", " novo", " c"]);
  });

  it("recusa seleção sem linhas alteradas", () => {
    assert.throws(() => buildPartialHunkPatch(DIFF, 0, new Set([0, 4]), false), /nenhuma linha alterada/);
  });

  it("mantém aviso de fim de arquivo só se a linha anterior ficou", () => {
    const diff = parseUnifiedDiff(["--- a/f", "+++ b/f", "@@ -1 +1,2 @@", " x", "+y", "\\ No newline at end of file", ""].join("\n"));
    assert.ok(buildPartialHunkPatch(diff, 0, new Set([1]), false).includes("+y\n\\ No newline"));
  });
});
