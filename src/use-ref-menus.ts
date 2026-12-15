import type { CommitSummary, GitRef } from "../shared/ramo-types.ts";
import { shortHash } from "./format.ts";
import type { MenuItem } from "./ui/ContextMenu.tsx";
import { useDialogs } from "./ui/dialogs.tsx";
import { useWorkspace } from "./workspace-context.ts";

export interface RefMenus {
  branchItems: (ref: GitRef) => MenuItem[];
  commitItems: (commit: CommitSummary) => MenuItem[];
  checkoutRef: (ref: GitRef) => Promise<boolean>;
  createBranchAt: (startPoint: string) => Promise<void>;
}

/**
 * Ações de clique direito para branches/tags e commits — as mesmas no grafo e na barra lateral.
 * Ex.: const { branchItems } = useRefMenus(); openMenu(evento, branchItems(ref))
 */
export function useRefMenus(): RefMenus {
  const { runAction, data, openOverlay, openDiff } = useWorkspace();
  const { prompt, confirm } = useDialogs();
  const current = data.refs?.currentBranch ?? null;

  const checkoutRef = (ref: GitRef) => {
    if (ref.kind === "tag") return runAction("checkout", { alvo: ref.target, tipo: "commit" }, `Checkout de ${ref.shortName}`);
    return runAction("checkout", { alvo: ref.shortName, tipo: ref.kind }, `Checkout de ${ref.shortName}`);
  };

  const createBranchAt = async (startPoint: string) => {
    const answer = await prompt({ title: "Nova branch", fields: [{ name: "nome", label: "Nome", placeholder: "feature/minha-ideia" }], checkboxes: [{ name: "trocar", label: "Fazer checkout da nova branch", initial: true }], confirmLabel: "Criar" });
    if (answer) await runAction("create-branch", { nome: answer.text.nome.trim(), origem: startPoint, trocar: answer.checked.trocar }, "Branch criada");
  };

  const createTagAt = async (target: string) => {
    const answer = await prompt({ title: "Nova tag", fields: [{ name: "nome", label: "Nome", placeholder: "v1.0.0" }, { name: "mensagem", label: "Mensagem (opcional: cria tag anotada)", multiline: true }], confirmLabel: "Criar tag" });
    if (answer) await runAction("create-tag", { nome: answer.text.nome.trim(), alvo: target, mensagem: answer.text.mensagem }, "Tag criada");
  };

  const resetTo = async (hash: string, mode: "soft" | "mixed" | "hard") => {
    const danger = mode === "hard";
    const message = danger ? `As mudanças não commitadas e os commits depois de ${shortHash(hash)} somem da branch "${current}". Não dá para desfazer pelo app.` : `A branch "${current}" passa a apontar para ${shortHash(hash)}; as mudanças ficam ${mode === "soft" ? "preparadas" : "na pasta de trabalho"}.`;
    if (await confirm({ title: `Reset ${mode}`, message, danger, confirmLabel: `Reset ${mode}` })) await runAction("reset", { hash, modo: mode }, `Reset ${mode}`);
  };

  const branchItems = (ref: GitRef): MenuItem[] => [
    { label: `Checkout de ${ref.shortName}`, onSelect: () => void checkoutRef(ref), disabled: ref.isCurrent },
    ...mergeAndRebaseItems(ref, current, runAction),
    "separator",
    { label: "Criar branch a partir daqui", onSelect: () => void createBranchAt(ref.target) },
    ...(ref.kind === "local" ? localBranchItems(ref, runAction, prompt, confirm) : []),
    ...(ref.kind === "remote" ? remoteBranchItems(ref, runAction, confirm) : []),
    ...(ref.kind === "tag" ? tagItems(ref, runAction, confirm) : []),
    "separator",
    { label: "Copiar nome", onSelect: () => void navigator.clipboard.writeText(ref.shortName) },
  ];

  const commitItems = (commit: CommitSummary): MenuItem[] => [
    { label: "Checkout deste commit (HEAD destacado)", onSelect: () => void runAction("checkout", { alvo: commit.hash, tipo: "commit" }, "Checkout") },
    { label: "Criar branch aqui", onSelect: () => void createBranchAt(commit.hash) },
    { label: "Criar tag aqui", onSelect: () => void createTagAt(commit.hash) },
    "separator",
    { label: "Cherry-pick para a branch atual", onSelect: () => void runAction("cherry-pick", { hash: commit.hash }, "Cherry-pick"), disabled: commit.parents.length > 1 },
    { label: "Reverter commit", onSelect: () => void runAction("revert", { hash: commit.hash }, "Revert"), disabled: commit.parents.length > 1 },
    { label: "Rebase interativo dos commits depois deste…", onSelect: () => (openDiff(null), openOverlay({ kind: "rebase", base: commit.hash })), disabled: commit.hash === data.refs?.head || current === null },
    "separator",
    { label: `Reset soft de ${current ?? "HEAD"} para cá`, onSelect: () => void resetTo(commit.hash, "soft") },
    { label: `Reset mixed de ${current ?? "HEAD"} para cá`, onSelect: () => void resetTo(commit.hash, "mixed") },
    { label: `Reset hard de ${current ?? "HEAD"} para cá`, onSelect: () => void resetTo(commit.hash, "hard"), danger: true },
    "separator",
    { label: "Copiar hash", onSelect: () => void navigator.clipboard.writeText(commit.hash) },
    { label: "Copiar mensagem", onSelect: () => void navigator.clipboard.writeText(commit.subject) },
  ];

  return { branchItems, commitItems, checkoutRef, createBranchAt };
}

type Run = ReturnType<typeof useWorkspace>["runAction"];
type Ask = ReturnType<typeof useDialogs>["prompt"];
type Confirm = ReturnType<typeof useDialogs>["confirm"];

function mergeAndRebaseItems(ref: GitRef, current: string | null, runAction: Run): MenuItem[] {
  if (ref.isCurrent || current === null) return [];
  return [
    { label: `Merge de ${ref.shortName} em ${current}`, onSelect: () => void runAction("merge", { alvo: ref.shortName }, "Merge") },
    { label: `Merge (sempre com commit de merge)`, onSelect: () => void runAction("merge", { alvo: ref.shortName, semFastForward: true }, "Merge") },
    { label: `Rebase de ${current} sobre ${ref.shortName}`, onSelect: () => void runAction("rebase", { alvo: ref.shortName }, "Rebase") },
  ];
}

function localBranchItems(ref: GitRef, runAction: Run, prompt: Ask, confirm: Confirm): MenuItem[] {
  const rename = async () => {
    const answer = await prompt({ title: `Renomear ${ref.shortName}`, fields: [{ name: "novo", label: "Novo nome", initial: ref.shortName }], confirmLabel: "Renomear" });
    if (answer) await runAction("rename-branch", { nome: ref.shortName, novoNome: answer.text.novo.trim() }, "Branch renomeada");
  };
  const remove = async () => {
    if (!(await confirm({ title: "Apagar branch", message: `Apagar a branch local "${ref.shortName}"? Se ela tiver commits que não estão em outra branch, o git recusa.`, danger: true, confirmLabel: "Apagar" }))) return;
    const ok = await runAction("delete-branch", { nome: ref.shortName }, "Branch apagada");
    if (!ok && (await confirm({ title: "Forçar?", message: `"${ref.shortName}" tem commits não mesclados. Apagar mesmo assim (os commits ficam só no reflog)?`, danger: true, confirmLabel: "Apagar à força" }))) {
      await runAction("delete-branch", { nome: ref.shortName, forcar: true }, "Branch apagada");
    }
  };
  return [{ label: "Renomear…", onSelect: () => void rename() }, { label: "Apagar branch…", onSelect: () => void remove(), danger: true, disabled: ref.isCurrent }];
}

function remoteBranchItems(ref: GitRef, runAction: Run, confirm: Confirm): MenuItem[] {
  const [remote, ...rest] = ref.shortName.split("/");
  const name = rest.join("/");
  const remove = async () => {
    if (await confirm({ title: "Apagar branch remota", message: `Apagar "${name}" no servidor "${remote}"? Isso afeta todo mundo que usa o repositório.`, danger: true, confirmLabel: "Apagar no remoto" })) {
      await runAction("delete-remote-branch", { remoto: remote, nome: name }, "Branch remota apagada");
    }
  };
  return [{ label: `Apagar ${ref.shortName} no remoto…`, onSelect: () => void remove(), danger: true }];
}

function tagItems(ref: GitRef, runAction: Run, confirm: Confirm): MenuItem[] {
  const remove = async () => {
    if (await confirm({ title: "Apagar tag", message: `Apagar a tag local "${ref.shortName}"?`, danger: true, confirmLabel: "Apagar" })) await runAction("delete-tag", { nome: ref.shortName }, "Tag apagada");
  };
  return [{ label: "Enviar tag para origin", onSelect: () => void runAction("push-tag", { nome: ref.shortName }, "Tag enviada") }, { label: "Apagar tag…", onSelect: () => void remove(), danger: true }];
}
