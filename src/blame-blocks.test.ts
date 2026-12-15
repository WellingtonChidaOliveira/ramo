import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { blameAgeHue, blameBlocks } from "./blame-blocks.ts";

describe("blame", () => {
  it("agrupa linhas vizinhas do mesmo commit", () => {
    const blocks = blameBlocks([{ hash: "a" }, { hash: "a" }, { hash: "b" }, { hash: "a" }]);
    assert.deepEqual(blocks, [
      { hash: "a", startIndex: 0, length: 2 },
      { hash: "b", startIndex: 2, length: 1 },
      { hash: "a", startIndex: 3, length: 1 },
    ]);
  });

  it("cor vai do azul (antigo) ao verde (recente)", () => {
    const commits = { velho: { authorName: "", authorTime: 100, summary: "" }, novo: { authorName: "", authorTime: 200, summary: "" } };
    assert.equal(blameAgeHue(commits, "velho"), 215);
    assert.equal(blameAgeHue(commits, "novo"), 150);
  });
});
