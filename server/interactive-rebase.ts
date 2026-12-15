import { join } from "node:path";
import type { RebasePlanInfo, RebaseStep, RebaseStepAction } from "../shared/ramo-types.ts";
import type { RepoAction, RepoGit } from "./actions/action-types.ts";
import { assertCommitHash, assertRevision } from "./git-args.ts";
import { parseSummaryRecords, SUMMARY_FORMAT } from "./git-log.ts";
import { InvalidParamError, RamoError } from "./ramo-errors.ts";

const STEP_ACTIONS: readonly RebaseStepAction[] = ["pick", "reword", "squash", "fixup", "drop"];
const SCRATCH_FOLDER = "ramo-rebase";

/** Pasta onde ficam o todo e as mensagens; os testes usam FakeRebaseScratch. */
export interface RebaseScratch {
  /** Apaga a pasta e grava os arquivos (nome → conteúdo). */
  replace(folder: string, files: Record<string, string>): Promise<void>;
}

/**
 * Commits entre a base e o HEAD (mais antigo primeiro), para montar a tela de rebase interativo.
 * Ex.: await readRebasePlan(git, "abc123")
 */
export async function readRebasePlan(git: RepoGit, base: string): Promise<RebasePlanInfo> {
  const range = `${base}..HEAD`;
  const [log, merges] = await Promise.all([
    git(["log", "--reverse", `--format=${SUMMARY_FORMAT}`, range]),
    git(["rev-list", "--merges", "--count", range]),
  ]);
  return { commits: parseSummaryRecords(log), hasMerges: Number(merges.trim()) > 0 };
}

export interface RebaseTodo {
  todo: string;
  messageFiles: Record<string, string>;
}

/**
 * Converte os passos da tela no todo do git. Reword e squash viram pick/fixup seguidos de
 * `exec git commit --amend -F <arquivo>`, para nunca abrir editor (o app não tem terminal).
 * Ex.: buildRebaseTodo([{ hash: "a", action: "reword", message: "Novo" }], "/r/.git/ramo-rebase")
 */
export function buildRebaseTodo(steps: readonly RebaseStep[], folder: string): RebaseTodo {
  const lines: string[] = [];
  const messageFiles: Record<string, string> = {};
  steps.forEach((step, index) => {
    lines.push(`${todoVerb(step.action)} ${step.hash}`);
    if (step.action !== "reword" && step.action !== "squash") return;
    const fileName = `msg-${index}.txt`;
    messageFiles[fileName] = (step.message ?? "").trim() + "\n";
    lines.push(`exec git commit --amend --no-verify --allow-empty -F '${join(folder, fileName)}'`);
  });
  return { todo: lines.join("\n") + "\n", messageFiles };
}

function todoVerb(action: RebaseStepAction): string {
  if (action === "reword") return "pick";
  return action === "squash" ? "fixup" : action;
}

/** Valida os passos vindos do front. Ex.: parseRebaseSteps([{ hash: "abc1234", acao: "pick" }]) */
export function parseRebaseSteps(value: unknown): RebaseStep[] {
  if (!Array.isArray(value) || value.length === 0) throw new InvalidParamError("passos", value, "lista não vazia de {hash, acao, mensagem?}");
  const steps = value.map(parseOneStep);
  const firstKept = steps.find((step) => step.action !== "drop");
  if (firstKept && (firstKept.action === "squash" || firstKept.action === "fixup")) {
    throw new InvalidParamError("passos", firstKept, "o primeiro commit mantido não pode ser squash/fixup (não há commit anterior para juntar)");
  }
  return steps;
}

function parseOneStep(raw: unknown): RebaseStep {
  const record = (raw ?? {}) as Record<string, unknown>;
  const action = record.acao as RebaseStepAction;
  if (!STEP_ACTIONS.includes(action)) throw new InvalidParamError("acao", record.acao, STEP_ACTIONS.join(" | "));
  const message = typeof record.mensagem === "string" ? record.mensagem : undefined;
  const needsMessage = action === "reword" || action === "squash";
  if (needsMessage && !message?.trim()) throw new InvalidParamError("mensagem", record.mensagem, `mensagem não vazia para ${action}`);
  return { hash: assertCommitHash(record.hash, "hash"), action, message };
}

/**
 * Ação "interactive-rebase": { base, passos: [{hash, acao, mensagem?}] }.
 * Os passos precisam cobrir exatamente os commits base..HEAD (nada some sem o usuário ver).
 */
export function createInteractiveRebaseAction(scratch: RebaseScratch): RepoAction {
  return async (git, params) => {
    const base = assertRevision(params.base, "base");
    const steps = parseRebaseSteps(params.passos);
    await assertStepsMatchRange(git, base, steps);
    const folder = join((await git(["rev-parse", "--absolute-git-dir"])).trim(), SCRATCH_FOLDER);
    if (folder.includes("'")) throw new RamoError(`caminho do repo com aspas simples não suportado no rebase: ${folder}`, 400);
    const { todo, messageFiles } = buildRebaseTodo(steps, folder);
    await scratch.replace(folder, { ...messageFiles, "todo.txt": todo });
    const env = { GIT_SEQUENCE_EDITOR: `cp '${join(folder, "todo.txt")}'`, GIT_EDITOR: "true" };
    return git(["rebase", "-i", "--autostash", "--no-autosquash", base], { env });
  };
}

async function assertStepsMatchRange(git: RepoGit, base: string, steps: readonly RebaseStep[]): Promise<void> {
  const plan = await readRebasePlan(git, base);
  if (plan.hasMerges) throw new RamoError(`há commits de merge entre ${base} e HEAD; o rebase interativo do Ramo só trabalha com histórico linear`, 409);
  const expected = plan.commits.map((commit) => commit.hash).sort().join(",");
  const received = steps.map((step) => step.hash).sort().join(",");
  if (expected !== received) throw new RamoError(`os passos não batem com os commits de ${base}..HEAD (o histórico mudou?): esperado ${plan.commits.length} commits, recebido ${steps.length}`, 409);
}
