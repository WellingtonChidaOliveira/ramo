import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { NodeGitRunner } from "./git-runner.ts";
import { GitCommandError } from "./ramo-errors.ts";

describe("NodeGitRunner", () => {
  const folder = mkdtempSync(join(tmpdir(), "ramo-runner-"));
  after(() => rmSync(folder, { recursive: true, force: true }));

  // Regressão do EPIPE relatado no PR #1: git saía sem ler o stdin e o Node caía com erro não tratado.
  it("git que sai sem ler o stdin vira GitCommandError, sem derrubar o processo", async () => {
    const bigInput = "x".repeat(4 * 1024 * 1024);
    const runner = new NodeGitRunner();
    for (let attempt = 0; attempt < 3; attempt++) {
      await assert.rejects(runner.run(folder, ["rev-parse", "--verify", "nao-existe"], { input: bigInput }), GitCommandError);
    }
  });

  it("devolve a saída do git quando dá certo", async () => {
    assert.match(await new NodeGitRunner().run(folder, ["--version"]), /^git version /);
  });
});
