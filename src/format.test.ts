import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { GitRef } from "../shared/ramo-types.ts";
import { colorForText, commitMatches, initials, refsByCommit, relativeTime, shortHash } from "./format.ts";

function ref(shortName: string, target: string): GitRef {
  return { fullName: `refs/heads/${shortName}`, shortName, kind: "local", target, upstream: null, ahead: 0, behind: 0, isCurrent: false };
}

describe("format", () => {
  it("data relativa", () => {
    assert.equal(relativeTime(1000, 1030), "agora");
    assert.equal(relativeTime(1000, 1000 + 125), "2 min");
    assert.equal(relativeTime(0, 3 * 3600), "3 h");
    assert.equal(relativeTime(0, 5 * 86400), "5 d");
  });

  it("hash curto e iniciais", () => {
    assert.equal(shortHash("0123456789"), "0123456");
    assert.equal(initials("Ana Maria Souza"), "AS");
    assert.equal(initials("  "), "?");
  });

  it("agrupa refs por commit", () => {
    const grouped = refsByCommit([ref("main", "a"), ref("dev", "a"), ref("x", "b")]);
    assert.deepEqual(grouped.get("a")?.map((r) => r.shortName), ["main", "dev"]);
    assert.equal(grouped.get("b")?.length, 1);
  });

  it("cor estável e busca", () => {
    assert.equal(colorForText("Ana", ["r", "g", "b"]), colorForText("Ana", ["r", "g", "b"]));
    const commit = { hash: "abc123", subject: "Corrige Login", authorName: "Ana" };
    assert.ok(commitMatches(commit, "login"));
    assert.ok(commitMatches(commit, "abc"));
    assert.ok(!commitMatches(commit, "xyz"));
  });
});
