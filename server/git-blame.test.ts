import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseBlamePorcelain } from "./git-blame.ts";

const A = "a".repeat(40);
const B = "b".repeat(40);
const PORCELAIN = [
  `${A} 1 1 2`,
  "author Ana",
  "author-time 1700000000",
  "summary Primeiro",
  "filename f.txt",
  "\tlinha um",
  `${A} 2 2`,
  "\tlinha dois",
  `${B} 1 3 1`,
  "author Bia",
  "author-time 1800000000",
  "summary Segundo",
  "previous x f.txt",
  "filename f.txt",
  "\t\tcom tab",
  "",
].join("\n");

describe("parseBlamePorcelain", () => {
  it("liga cada linha ao commit e lê os dados do commit uma vez só", () => {
    const blame = parseBlamePorcelain(PORCELAIN);
    assert.deepEqual(blame.lines.map((line) => [line.hash[0], line.lineNumber, line.text]), [["a", 1, "linha um"], ["a", 2, "linha dois"], ["b", 3, "\tcom tab"]]);
    assert.deepEqual(blame.commits[A], { authorName: "Ana", authorTime: 1700000000, summary: "Primeiro" });
    assert.equal(blame.commits[B].authorName, "Bia");
  });
});
