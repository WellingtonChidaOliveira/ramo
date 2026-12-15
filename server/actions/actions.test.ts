import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { InvalidParamError } from "../ramo-errors.ts";
import { FakeGitRunner } from "../test-support/fake-git-runner.ts";
import { FakeRebaseScratch } from "../test-support/fake-rebase-scratch.ts";
import { createRepoActions } from "./action-registry.ts";
import type { RepoGit } from "./action-types.ts";

function gitFor(fake: FakeGitRunner): RepoGit {
  return (args, options) => fake.run("/repo", args, options);
}

async function runAction(fake: FakeGitRunner, name: string, params: Record<string, unknown>): Promise<string> {
  return createRepoActions(new FakeRebaseScratch())[name](gitFor(fake), params);
}

const HUNK_DIFF = "diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-x\n+y\n@@ -9 +9 @@\n-z\n+w\n";

describe("ações git", () => {
  it("commit manda a mensagem pelo stdin; amend sem mensagem usa --no-edit", async () => {
    const fake = new FakeGitRunner();
    await runAction(fake, "commit", { mensagem: "Título\n\nCorpo" });
    await runAction(fake, "commit", { mensagem: "", amend: true });
    assert.deepEqual(fake.calls[0].args, ["commit", "-F", "-"]);
    assert.equal(fake.calls[0].input, "Título\n\nCorpo\n");
    assert.deepEqual(fake.calls[1].args, ["commit", "--amend", "--no-edit"]);
  });

  it("commit sem mensagem é recusado antes de chamar o git", async () => {
    const fake = new FakeGitRunner();
    await assert.rejects(runAction(fake, "commit", { mensagem: "  " }), InvalidParamError);
    assert.equal(fake.calls.length, 0);
  });

  it("stage-hunk aplica só o hunk pedido no índice", async () => {
    const fake = new FakeGitRunner().reply(["diff"], HUNK_DIFF);
    await runAction(fake, "stage-hunk", { caminho: "a.txt", hunk: 1 });
    const apply = fake.calls[1];
    assert.deepEqual(apply.args, ["apply", "--cached", "--whitespace=nowarn", "-"]);
    assert.ok(apply.input?.includes("@@ -9 +9 @@\n-z\n+w\n"));
    assert.ok(!apply.input?.includes("+y"));
  });

  it("unstage sem HEAD cai para rm --cached", async () => {
    const fake = new FakeGitRunner().fail(["rev-parse"]);
    await runAction(fake, "unstage", { caminhos: ["a.txt"] });
    assert.deepEqual(fake.argsList()[1], ["rm", "--cached", "-r", "-q", "--", "a.txt"]);
  });

  it("checkout de branch remota cria a local rastreando, ou troca se ela já existe", async () => {
    const novo = new FakeGitRunner().fail(["rev-parse"]);
    await runAction(novo, "checkout", { alvo: "origin/feature/x", tipo: "remote" });
    assert.deepEqual(novo.argsList()[1], ["switch", "--track", "origin/feature/x"]);
    const existente = new FakeGitRunner();
    await runAction(existente, "checkout", { alvo: "origin/feature/x", tipo: "remote" });
    assert.deepEqual(existente.argsList()[1], ["switch", "feature/x"]);
  });

  it("push sem upstream publica com -u no remoto pedido", async () => {
    const fake = new FakeGitRunner().fail(["rev-parse"]);
    await runAction(fake, "push", { remoto: "origin", forcar: true });
    assert.deepEqual(fake.argsList()[1], ["push", "--force-with-lease", "-u", "origin", "HEAD"]);
  });

  it("recusa nomes que virariam opção do git", async () => {
    const fake = new FakeGitRunner();
    await assert.rejects(runAction(fake, "create-branch", { nome: "--force" }), /nome de ref git/);
    await assert.rejects(runAction(fake, "merge", { alvo: "-X" }), /hash de commit ou nome/);
    await assert.rejects(runAction(fake, "stage", { caminhos: ["../fora"] }), /caminho relativo/);
    await assert.rejects(runAction(fake, "reset", { hash: "abc1234", modo: "keep" }), /"soft", "mixed" ou "hard"/);
    assert.equal(fake.calls.length, 0);
  });

  it("continue roda sem editor interativo", async () => {
    const fake = new FakeGitRunner();
    await runAction(fake, "continue", { operacao: "rebase" });
    assert.deepEqual(fake.argsList()[0], ["-c", "core.editor=true", "rebase", "--continue"]);
  });

  it("stage-lines aplica no índice só as linhas pedidas", async () => {
    const fake = new FakeGitRunner().reply(["diff"], HUNK_DIFF);
    await runAction(fake, "stage-lines", { caminho: "a.txt", hunk: 0, linhas: [1] });
    assert.equal(fake.calls[1].input?.split("\n").slice(3, 6).join("|"), "@@ -1,1 +1,2 @@| x|+y");
    await assert.rejects(runAction(fake, "stage-lines", { caminho: "a.txt", hunk: 0, linhas: [] }), /lista não vazia/);
  });

  it("pull usa ff-only por padrão", async () => {
    const fake = new FakeGitRunner();
    await runAction(fake, "pull", {});
    assert.deepEqual(fake.argsList()[0], ["pull", "--no-edit", "--ff-only"]);
  });
});
