import type { CommitSummary, RebaseStepAction } from "../shared/ramo-types.ts";

/** Um commit na tela de rebase interativo, com a escolha do usuário. */
export interface EditableStep {
  commit: CommitSummary;
  action: RebaseStepAction;
  message: string;
}

export const STEP_LABELS: Readonly<Record<RebaseStepAction, string>> = {
  pick: "Manter",
  reword: "Renomear mensagem",
  squash: "Juntar ao anterior (editar mensagem)",
  fixup: "Juntar ao anterior (descartar mensagem)",
  drop: "Remover commit",
};

/** Ex.: initialSteps(commits) — tudo começa como "Manter", mensagem = assunto. */
export function initialSteps(commits: readonly CommitSummary[]): EditableStep[] {
  return commits.map((commit) => ({ commit, action: "pick", message: commit.subject }));
}

/** Move um passo de posição (arrastar ou setas). Ex.: moveStep(passos, 0, 2) */
export function moveStep(steps: readonly EditableStep[], from: number, to: number): EditableStep[] {
  if (to < 0 || to >= steps.length || from === to) return [...steps];
  const next = [...steps];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/**
 * Mensagem inicial ao juntar (squash): a do commit mantido anterior + a deste, como o git propõe.
 * Ex.: squashMessage(passos, 2) === "Mensagem do anterior\n\nMensagem deste"
 */
export function squashMessage(steps: readonly EditableStep[], index: number): string {
  const previous = steps.slice(0, index).reverse().find((step) => step.action !== "drop");
  const previousText = previous ? previous.message : "";
  return [previousText, steps[index].commit.subject].filter(Boolean).join("\n\n");
}

/** Problema que impede iniciar o rebase, ou null. */
export function planProblem(steps: readonly EditableStep[]): string | null {
  const kept = steps.filter((step) => step.action !== "drop");
  if (kept.length === 0) return "Todos os commits seriam removidos. Para isso, use reset na base.";
  if (kept[0].action === "squash" || kept[0].action === "fixup") return `"${kept[0].commit.subject}" não tem commit anterior para juntar.`;
  const missing = steps.find((step) => (step.action === "reword" || step.action === "squash") && step.message.trim() === "");
  return missing ? `Falta mensagem para "${missing.commit.subject}".` : null;
}

/** Ex.: toRebaseRequest(passos) → [{ hash, acao, mensagem? }] para POST /api/acao */
export function toRebaseRequest(steps: readonly EditableStep[]): Array<{ hash: string; acao: RebaseStepAction; mensagem?: string }> {
  return steps.map((step) => {
    const needsMessage = step.action === "reword" || step.action === "squash";
    return needsMessage ? { hash: step.commit.hash, acao: step.action, mensagem: step.message } : { hash: step.commit.hash, acao: step.action };
  });
}

/** Mudou algo em relação ao histórico atual? (sem mudança, o botão fica desligado) */
export function planChangesHistory(steps: readonly EditableStep[], original: readonly CommitSummary[]): boolean {
  return steps.some((step, index) => step.action !== "pick" || step.commit.hash !== original[index]?.hash);
}
