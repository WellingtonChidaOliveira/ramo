import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildRebaseTodo, createInteractiveRebaseAction, parseRebaseSteps } from "./interactive-rebase.ts";
import { FakeGitRunner } from "./test-support/fake-git-runner.ts";
import { FakeRebaseScratch } from "./test-support/fake-rebase-scratch.ts";

describe("rebase interativo", () => {
  it("reword e squash viram pick/fixup + exec amend com arquivo de mensagem", () => {
    const { todo, messageFiles } = buildRebaseTodo(
      [
        { hash: "aaa", action: "reword", message: "Novo título" },
        { hash: "bbb", action: "squash", message: "Juntos" },
        { hash: "ccc", action: "drop" },
        { hash: "ddd", action: "fixup" },
      ],
      "/r/.git/ramo-rebase",
    );
    assert.deepEqual(todo.trim().split("\n"), [
      "pick aaa",
      "exec git commit --amend --no-verify --allow-empty -F '/r/.git/ramo-rebase/msg-0.txt'",
      "fixup bbb",
      "exec git commit --amend --no-verify --allow-empty -F '/r/.git/ramo-rebase/msg-1.txt'",
      "drop ccc",
      "fixup ddd",
    ]);
    assert.deepEqual(messageFiles, { "msg-0.txt": "Novo título\n", "msg-1.txt": "Juntos\n" });
  });

  it("valida os passos", () => {
    assert.throws(() => parseRebaseSteps([{ hash: "abc1234", acao: "squash", mensagem: "x" }]), /primeiro commit mantido/);
    assert.throws(() => parseRebaseSteps([{ hash: "abc1234", acao: "reword", mensagem: " " }]), /mensagem não vazia/);
    assert.throws(() => parseRebaseSteps([{ hash: "abc1234", acao: "edit" }]), /pick \| reword/);
    assert.equal(parseRebaseSteps([{ hash: "abc1234", acao: "drop" }, { hash: "def5678", acao: "pick" }]).length, 2);
  });

  it("recusa passos que não cobrem exatamente base..HEAD", async () => {
    const fake = new FakeGitRunner().reply(["log"], "abc1234\x1f\x1fA\x1fa@x\x1f1\x1fum\x1e").reply(["rev-list"], "0\n");
    const action = createInteractiveRebaseAction(new FakeRebaseScratch());
    const git = (args: readonly string[]) => fake.run("/r", args);
    await assert.rejects(action(git, { base: "main", passos: [{ hash: "def5678", acao: "pick" }] }), /não batem/);
  });
});
