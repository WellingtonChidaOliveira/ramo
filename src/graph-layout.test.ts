import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CommitSummary } from "../shared/ramo-types.ts";
import { layoutCommitGraph } from "./graph-layout.ts";

function commit(hash: string, ...parents: string[]): CommitSummary {
  return { hash, parents, authorName: "Ana", authorEmail: "a@x", authorTime: 0, subject: hash };
}

describe("layoutCommitGraph", () => {
  it("histórico linear fica todo na coluna 0", () => {
    const layout = layoutCommitGraph([commit("c", "b"), commit("b", "a"), commit("a")]);
    assert.deepEqual(layout.rows.map((row) => row.lane), [0, 0, 0]);
    assert.equal(layout.laneCount, 1);
    assert.equal(layout.rows[2].segments.filter((s) => s.toAnchor === "bottom").length, 0, "raiz não desce");
  });

  it("merge abre coluna para o segundo pai e as duas convergem na base", () => {
    // m = merge(main=b, feature=f); f e b nascem de a
    const layout = layoutCommitGraph([commit("m", "b", "f"), commit("f", "a"), commit("b", "a"), commit("a")]);
    assert.deepEqual(layout.rows.map((row) => row.lane), [0, 1, 0, 0]);
    assert.equal(layout.laneCount, 2);
    const mergeOut = layout.rows[0].segments.find((s) => s.toLane === 1);
    assert.deepEqual(mergeOut, { fromLane: 0, fromAnchor: "mid", toLane: 1, toAnchor: "bottom", colorLane: 1 });
    const intoBase = layout.rows[3].segments.filter((s) => s.toAnchor === "mid");
    assert.deepEqual(intoBase.map((s) => s.fromLane).sort(), [0, 1], "as duas colunas chegam em a");
  });

  it("coluna que só atravessa vira segmento reto", () => {
    const layout = layoutCommitGraph([commit("m", "b", "f"), commit("b", "a"), commit("f", "a"), commit("a")]);
    const passing = layout.rows[1].segments.find((s) => s.fromLane === 1 && s.toLane === 1);
    assert.deepEqual(passing, { fromLane: 1, fromAnchor: "top", toLane: 1, toAnchor: "bottom", colorLane: 1 });
  });

  it("duas pontas de branch sem filho ganham colunas diferentes", () => {
    const layout = layoutCommitGraph([commit("x", "a"), commit("y", "a"), commit("a")]);
    assert.deepEqual(layout.rows.map((row) => row.lane), [0, 1, 0]);
  });
});
