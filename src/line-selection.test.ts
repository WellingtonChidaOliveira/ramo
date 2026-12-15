import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DiffLine } from "../shared/unified-diff.ts";
import { clickLine } from "./line-selection.ts";

function line(kind: DiffLine["kind"]): DiffLine {
  return { kind, text: "", oldNumber: null, newNumber: null };
}

const LINES = [line("ctx"), line("del"), line("add"), line("ctx"), line("add")];

describe("clickLine", () => {
  it("alterna linha alterada e ignora contexto", () => {
    const once = clickLine(new Set(), LINES, 1, null, false);
    assert.deepEqual([...once], [1]);
    assert.deepEqual([...clickLine(once, LINES, 1, 1, false)], []);
    assert.deepEqual([...clickLine(new Set(), LINES, 0, null, false)], []);
  });

  it("shift marca o intervalo só com linhas alteradas", () => {
    assert.deepEqual([...clickLine(new Set([1]), LINES, 4, 1, true)].sort(), [1, 2, 4]);
  });
});
