import { useState, type ReactNode } from "react";
import type { GitRef, StashEntry } from "../shared/ramo-types.ts";
import { useRefMenus } from "./use-ref-menus.ts";
import { useContextMenu, type MenuItem } from "./ui/ContextMenu.tsx";
import { useDialogs } from "./ui/dialogs.tsx";
import { useWorkspace } from "./workspace-context.ts";

/** Barra lateral: branches locais, remotas por remoto, tags e stashes. */
export function Sidebar() {
  const { data } = useWorkspace();
  const refs = data.refs?.refs ?? [];
  const [filter, setFilter] = useState("");
  const visible = refs.filter((ref) => ref.shortName.toLowerCase().includes(filter.trim().toLowerCase()));
  const remotes = data.refs?.remotes ?? [];
  return (
    <aside className="sidebar">
      <input className="sidebar-filter" placeholder="Filtrar branches e tags" value={filter} onChange={(e) => setFilter(e.target.value)} />
      <LocalSection refs={visible.filter((ref) => ref.kind === "local")} />
      <Section title="Remotos" count={remotes.length} action={<AddRemoteButton />}>
        {remotes.map((remote) => (
          <RemoteGroup key={remote} remote={remote} refs={visible.filter((ref) => ref.kind === "remote" && ref.shortName.startsWith(`${remote}/`))} />
        ))}
      </Section>
      <Section title="Tags" count={visible.filter((ref) => ref.kind === "tag").length} startClosed>
        {visible.filter((ref) => ref.kind === "tag").map((ref) => <RefItem key={ref.fullName} gitRef={ref} label={ref.shortName} />)}
      </Section>
      <Section title="Stashes" count={data.refs?.stashes.length ?? 0}>
        {(data.refs?.stashes ?? []).map((stash) => <StashItem key={stash.ref} stash={stash} />)}
      </Section>
    </aside>
  );
}

function LocalSection({ refs }: { refs: GitRef[] }) {
  const { createBranchAt } = useRefMenus();
  const button = <button className="icon-button" title="Nova branch a partir do HEAD" onClick={() => void createBranchAt("HEAD")}>+</button>;
  return (
    <Section title="Local" count={refs.length} action={button}>
      {refs.map((ref) => <RefItem key={ref.fullName} gitRef={ref} label={ref.shortName} />)}
    </Section>
  );
}

function RemoteGroup({ remote, refs }: { remote: string; refs: GitRef[] }) {
  return (
    <Section title={`☁ ${remote}`} count={refs.length} nested>
      {refs.map((ref) => <RefItem key={ref.fullName} gitRef={ref} label={ref.shortName.slice(remote.length + 1)} />)}
    </Section>
  );
}

function RefItem({ gitRef, label }: { gitRef: GitRef; label: string }) {
  const { branchItems, checkoutRef } = useRefMenus();
  const { select, openDiff } = useWorkspace();
  const openMenu = useContextMenu();
  return (
    <li
      className={`sidebar-item ${gitRef.isCurrent ? "current" : ""}`}
      title={`${gitRef.fullName}${gitRef.upstream ? ` → ${gitRef.upstream}` : ""} — duplo clique para checkout`}
      onClick={() => (select({ kind: "commit", hash: gitRef.target }), openDiff(null))}
      onDoubleClick={() => void checkoutRef(gitRef)}
      onContextMenu={(event) => openMenu(event, branchItems(gitRef))}
    >
      <span className="sidebar-label">{gitRef.isCurrent ? "✓ " : ""}{label}</span>
      {gitRef.ahead > 0 && <span className="track ahead" title="commits para enviar">↑{gitRef.ahead}</span>}
      {gitRef.behind > 0 && <span className="track behind" title="commits para receber">↓{gitRef.behind}</span>}
    </li>
  );
}

function StashItem({ stash }: { stash: StashEntry }) {
  const { select, openDiff, runAction, selection } = useWorkspace();
  const { confirm } = useDialogs();
  const openMenu = useContextMenu();
  const drop = async () => {
    if (await confirm({ title: "Apagar stash", message: `Apagar "${stash.message}"? As mudanças guardadas nele se perdem.`, danger: true, confirmLabel: "Apagar" })) await runAction("stash-drop", { stash: stash.ref }, "Stash apagado");
  };
  const items: MenuItem[] = [
    { label: "Aplicar (mantém o stash)", onSelect: () => void runAction("stash-apply", { stash: stash.ref }, "Stash aplicado") },
    { label: "Pop (aplica e remove)", onSelect: () => void runAction("stash-pop", { stash: stash.ref }, "Stash aplicado") },
    "separator",
    { label: "Apagar stash…", onSelect: () => void drop(), danger: true },
  ];
  const isSelected = selection.kind === "stash" && selection.ref === stash.ref;
  return (
    <li className={`sidebar-item ${isSelected ? "selected" : ""}`} title={stash.message} onClick={() => (select({ kind: "stash", ...stash }), openDiff(null))} onContextMenu={(event) => openMenu(event, items)}>
      <span className="sidebar-label">▤ {stash.message}</span>
    </li>
  );
}

function AddRemoteButton() {
  const { runAction } = useWorkspace();
  const { prompt } = useDialogs();
  const add = async () => {
    const answer = await prompt({ title: "Adicionar remoto", fields: [{ name: "nome", label: "Nome", initial: "origin" }, { name: "url", label: "URL", placeholder: "git@github.com:dono/repo.git" }], confirmLabel: "Adicionar" });
    if (answer) await runAction("add-remote", { nome: answer.text.nome.trim(), url: answer.text.url.trim() }, "Remoto adicionado");
  };
  return <button className="icon-button" title="Adicionar remoto" onClick={() => void add()}>+</button>;
}

interface SectionProps {
  title: string;
  count: number;
  action?: ReactNode;
  nested?: boolean;
  startClosed?: boolean;
  children: ReactNode;
}

function Section({ title, count, action, nested, startClosed, children }: SectionProps) {
  const [open, setOpen] = useState(!startClosed);
  return (
    <section className={`sidebar-section ${nested ? "nested" : ""}`}>
      <header>
        <button className="section-toggle" onClick={() => setOpen(!open)}>
          {open ? "▾" : "▸"} {title} <span className="count">{count}</span>
        </button>
        {action}
      </header>
      {open && <ul>{children}</ul>}
    </section>
  );
}
