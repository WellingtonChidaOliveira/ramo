import { useState, type KeyboardEvent } from "react";
import { useWorkspace } from "./workspace-context.ts";

// Convenção do git: resumo até ~72 caracteres para não quebrar em `git log --oneline`.
const SUMMARY_SOFT_LIMIT = 72;

/** Resumo + descrição + amend. Ctrl+Enter faz o commit. Com conflito aberto, só o "Continuar" da faixa vale. */
export function CommitForm({ stagedCount, hasConflicts }: { stagedCount: number; hasConflicts: boolean }) {
  const { api, repo, data, runAction } = useWorkspace();
  const [summary, setSummary] = useState("");
  const [description, setDescription] = useState("");
  const [amend, setAmend] = useState(false);
  const hasHead = data.refs?.head != null;
  const canCommit = !hasConflicts && (amend || (stagedCount > 0 && summary.trim() !== ""));

  const toggleAmend = async (checked: boolean) => {
    setAmend(checked);
    if (!checked || !data.refs?.head || summary.trim() !== "") return;
    // Ao emendar, começa com a mensagem do último commit (como o GitKraken faz).
    const last = await api.commitDetail(repo, data.refs.head);
    setSummary(last.subject);
    setDescription(last.body);
  };

  const submit = async () => {
    if (!canCommit) return;
    const message = description.trim() ? `${summary.trim()}\n\n${description.trim()}` : summary.trim();
    const ok = await runAction("commit", { mensagem: message, amend }, amend ? "Commit emendado" : "Commit feito");
    if (ok) (setSummary(""), setDescription(""), setAmend(false));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) void submit();
  };

  return (
    <section className="commit-form" onKeyDown={onKeyDown}>
      <div className="summary-line">
        <input placeholder="Resumo do commit" value={summary} onChange={(e) => setSummary(e.target.value)} />
        <span className={`char-count ${summary.length > SUMMARY_SOFT_LIMIT ? "over" : ""}`}>{SUMMARY_SOFT_LIMIT - summary.length}</span>
      </div>
      <textarea placeholder="Descrição (opcional)" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} />
      <label className="dialog-check">
        <input type="checkbox" checked={amend} disabled={!hasHead} onChange={(e) => void toggleAmend(e.target.checked)} />
        Emendar o último commit (amend)
      </label>
      <button className="primary commit-button" disabled={!canCommit} onClick={() => void submit()} title="Ctrl+Enter">
        {hasConflicts ? "Resolva os conflitos primeiro" : amend ? "Emendar commit" : stagedCount > 0 ? `Commit de ${stagedCount} arquivo${stagedCount > 1 ? "s" : ""}` : "Prepare arquivos para commitar"}
      </button>
    </section>
  );
}
