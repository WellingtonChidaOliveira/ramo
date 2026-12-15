import { useEffect, useState, type DragEvent } from "react";
import type { CommitSummary, RebaseStepAction } from "../shared/ramo-types.ts";
import { shortHash } from "./format.ts";
import { initialSteps, moveStep, planChangesHistory, planProblem, squashMessage, STEP_LABELS, toRebaseRequest, type EditableStep } from "./rebase-plan.ts";
import { useDialogs } from "./ui/dialogs.tsx";
import { useWorkspace } from "./workspace-context.ts";

/** Rebase interativo: reordenar (arrastar ou setas), renomear, juntar e remover os commits depois da base. */
export function InteractiveRebaseView({ base }: { base: string }) {
  const { api, repo, openOverlay } = useWorkspace();
  const [original, setOriginal] = useState<CommitSummary[]>([]);
  const [steps, setSteps] = useState<EditableStep[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.rebasePlan(repo, base).then((plan) => {
      if (plan.hasMerges) return setError("Há commits de merge nesse intervalo. O rebase interativo do Ramo só trabalha com histórico linear.");
      setOriginal(plan.commits);
      setSteps(initialSteps(plan.commits));
    }, (failure: Error) => setError(failure.message));
  }, [api, repo, base]);
  return (
    <div className="diff-view">
      <header className="diff-header">
        <span className="diff-path">Rebase interativo sobre {shortHash(base)}</span>
        <span className="muted">de cima (mais antigo) para baixo (mais novo)</span>
        <button onClick={() => openOverlay(null)} title="Cancelar (Esc)">✕</button>
      </header>
      {error && <p className="error-note">{error}</p>}
      {steps && steps.length === 0 && <p className="empty-note">Não há commits depois desta base na branch atual.</p>}
      {steps && steps.length > 0 && <RebaseEditor base={base} steps={steps} original={original} onChange={setSteps} />}
    </div>
  );
}

interface RebaseEditorProps {
  base: string;
  steps: EditableStep[];
  original: CommitSummary[];
  onChange: (steps: EditableStep[]) => void;
}

function RebaseEditor({ base, steps, original, onChange }: RebaseEditorProps) {
  const [dragging, setDragging] = useState<number | null>(null);
  const problem = planProblem(steps);
  const update = (index: number, change: Partial<EditableStep>) => onChange(steps.map((step, i) => (i === index ? { ...step, ...change } : step)));
  const drop = (event: DragEvent, target: number) => {
    event.preventDefault();
    if (dragging !== null) onChange(moveStep(steps, dragging, target));
    setDragging(null);
  };
  return (
    <div className="diff-body rebase-editor">
      <ol className="rebase-steps">
        {steps.map((step, index) => (
          <li key={step.commit.hash} className={`rebase-step action-${step.action}`} draggable onDragStart={() => setDragging(index)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => drop(event, index)}>
            <StepRow step={step} index={index} steps={steps} onUpdate={(change) => update(index, change)} onMove={(to) => onChange(moveStep(steps, index, to))} />
          </li>
        ))}
      </ol>
      <StartRebaseBar base={base} steps={steps} problem={problem} changed={planChangesHistory(steps, original)} />
    </div>
  );
}

interface StepRowProps {
  step: EditableStep;
  index: number;
  steps: EditableStep[];
  onUpdate: (change: Partial<EditableStep>) => void;
  onMove: (to: number) => void;
}

function StepRow({ step, index, steps, onUpdate, onMove }: StepRowProps) {
  const { api, repo } = useWorkspace();
  const choose = async (action: RebaseStepAction) => {
    if (action === "squash") return onUpdate({ action, message: squashMessage(steps, index) });
    if (action !== "reword") return onUpdate({ action, message: step.commit.subject });
    // Renomear começa com a mensagem completa (assunto + corpo), não só o assunto.
    const detail = await api.commitDetail(repo, step.commit.hash).catch(() => null);
    onUpdate({ action, message: detail?.body ? `${detail.subject}\n\n${detail.body}` : step.commit.subject });
  };
  const editsMessage = step.action === "reword" || step.action === "squash";
  return (
    <div className="rebase-step-body">
      <span className="drag-handle" title="Arraste para reordenar">⋮⋮</span>
      <span className="row-buttons">
        <button title="Subir" disabled={index === 0} onClick={() => onMove(index - 1)}>↑</button>
        <button title="Descer" disabled={index === steps.length - 1} onClick={() => onMove(index + 1)}>↓</button>
      </span>
      <select value={step.action} onChange={(event) => void choose(event.target.value as RebaseStepAction)}>
        {Object.entries(STEP_LABELS).map(([action, label]) => <option key={action} value={action}>{label}</option>)}
      </select>
      <code className="muted">{shortHash(step.commit.hash)}</code>
      <div className="rebase-message">
        {editsMessage ? <textarea rows={step.message.includes("\n") ? 4 : 2} value={step.message} onChange={(event) => onUpdate({ message: event.target.value })} /> : <span className="subject">{step.commit.subject}</span>}
      </div>
    </div>
  );
}

function StartRebaseBar({ base, steps, problem, changed }: { base: string; steps: EditableStep[]; problem: string | null; changed: boolean }) {
  const { runAction, openOverlay, select } = useWorkspace();
  const { confirm } = useDialogs();
  const start = async () => {
    const message = "Os commits depois da base serão reescritos (hashes novos). Se a branch já foi enviada, depois será preciso push forçado. Mudanças não commitadas são guardadas e reaplicadas no fim (o que estava preparado volta como não preparado).";
    if (!(await confirm({ title: "Iniciar rebase interativo", message, confirmLabel: "Reescrever histórico" }))) return;
    const ok = await runAction("interactive-rebase", { base, passos: toRebaseRequest(steps) }, "Rebase interativo concluído");
    openOverlay(null);
    // Se parou num conflito, a faixa "rebase em andamento" fica no painel de alterações.
    if (!ok) select({ kind: "wip" });
  };
  return (
    <footer className="rebase-footer">
      {problem && <span className="error-text">{problem}</span>}
      <button onClick={() => (openOverlay(null))}>Cancelar</button>
      <button className="primary" disabled={problem !== null || !changed} onClick={() => void start()}>Iniciar rebase</button>
    </footer>
  );
}
