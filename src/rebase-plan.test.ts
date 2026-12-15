import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CommitSummary } from "../shared/ramo-types.ts";
import { initialSteps, moveStep, planChangesHistory, planProblem, squashMessage, toRebaseRequest } from "./rebase-plan.ts";

function commit(hash: string): CommitSummary {
  return { hash, parents: [], authorName: "A", authorEmail: "a@x", authorTime: 0, subject: `msg ${hash}` };
}

const COMMITS = [commit("a"), commit("b"), commit("c")];

describe("plano de rebase", () => {
  it("move passos e detecta mudança", () => {
    const steps = initialSteps(COMMITS);
    assert.equal(planChangesHistory(steps, COMMITS), false);
    const moved = moveStep(steps, 2, 0);
    assert.deepEqual(moved.map((step) => step.commit.hash), ["c", "a", "b"]);
    assert.equal(planChangesHistory(moved, COMMITS), true);
    assert.deepEqual(moveStep(steps, 0, -1).map((step) => step.commit.hash), ["a", "b", "c"]);
  });

  it("mensagem de squash junta com o anterior mantido, pulando removidos", () => {
    const steps = initialSteps(COMMITS);
    steps[1] = { ...steps[1], action: "drop" };
    assert.equal(squashMessage(steps, 2), "msg a\n\nmsg c");
  });

  it("aponta problemas e monta a requisição", () => {
    const steps = initialSteps(COMMITS);
    assert.match(planProblem([{ ...steps[0], action: "fixup" }, steps[1]]) ?? "", /não tem commit anterior/);
    assert.match(planProblem(steps.map((step) => ({ ...step, action: "drop" }))) ?? "", /Todos os commits/);
    assert.match(planProblem([{ ...steps[0], action: "reword", message: " " }]) ?? "", /Falta mensagem/);
    assert.equal(planProblem(steps), null);
    assert.deepEqual(toRebaseRequest([{ ...steps[0], action: "reword", message: "Novo" }, steps[1]]), [{ hash: "a", acao: "reword", mensagem: "Novo" }, { hash: "b", acao: "pick" }]);
  });
});
