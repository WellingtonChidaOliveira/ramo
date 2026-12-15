import { useMemo } from "react";
import type { CommitSummary, GitRef } from "../shared/ramo-types.ts";
import { colorForText, commitMatches, initials, refsByCommit, relativeTime, shortHash } from "./format.ts";
import { GraphCell, LANE_COLORS, LANE_WIDTH, WipCell } from "./GraphCell.tsx";
import { layoutCommitGraph, type GraphRow } from "./graph-layout.ts";
import { useRefMenus } from "./use-ref-menus.ts";
import { useContextMenu } from "./ui/ContextMenu.tsx";
import { useWorkspace } from "./workspace-context.ts";

// Limite de colunas desenhadas: repos com centenas de branches abertas não devem empurrar a mensagem para fora.
const MAX_GRAPH_WIDTH = 320;

/** Lista de commits com o grafo de branches à esquerda (a tela principal, como no GitKraken). */
export function CommitGraph({ search }: { search: string }) {
  const { data, selection, select, openDiff, loadMoreCommits } = useWorkspace();
  const layout = useMemo(() => layoutCommitGraph(data.commits), [data.commits]);
  const labels = useMemo(() => refsByCommit(data.refs?.refs ?? []), [data.refs]);
  const width = Math.min(MAX_GRAPH_WIDTH, layout.laneCount * LANE_WIDTH + 8);
  const head = data.refs?.head ?? null;
  const headRow = data.commits.findIndex((commit) => commit.hash === head);
  const changes = data.status?.files.length ?? 0;
  const now = Date.now() / 1000;
  return (
    <div className="graph-list" role="list">
      {changes > 0 && (
        <div role="listitem" className={`graph-row wip-row ${selection.kind === "wip" ? "selected" : ""}`} onClick={() => (select({ kind: "wip" }), openDiff(null))}>
          <WipCell lane={headRow >= 0 ? layout.rows[headRow].lane : 0} width={width} connectsBelow={headRow === 0} />
          <span className="row-message">// Alterações não commitadas <span className="badge">{changes}</span></span>
        </div>
      )}
      {data.commits.map((commit, index) => (
        <CommitRow key={commit.hash} commit={commit} row={layout.rows[index]} width={width} labels={labels.get(commit.hash) ?? []} isHead={commit.hash === head} dimmed={!commitMatches(commit, search)} now={now} />
      ))}
      {data.commits.length >= data.commitLimit && (
        <button className="load-more" onClick={loadMoreCommits}>Carregar mais commits</button>
      )}
      {data.commits.length === 0 && data.refs !== null && <p className="empty-note">Este repositório ainda não tem commits. Prepare arquivos e faça o primeiro commit.</p>}
    </div>
  );
}

interface CommitRowProps {
  commit: CommitSummary;
  row: GraphRow;
  width: number;
  labels: GitRef[];
  isHead: boolean;
  dimmed: boolean;
  now: number;
}

function CommitRow({ commit, row, width, labels, isHead, dimmed, now }: CommitRowProps) {
  const { selection, select, openDiff } = useWorkspace();
  const { commitItems } = useRefMenus();
  const openMenu = useContextMenu();
  const isSelected = selection.kind === "commit" && selection.hash === commit.hash;
  const className = ["graph-row", isSelected ? "selected" : "", dimmed ? "dimmed" : "", isHead ? "head" : ""].join(" ");
  return (
    <div role="listitem" className={className} onClick={() => (select({ kind: "commit", hash: commit.hash }), openDiff(null))} onContextMenu={(event) => openMenu(event, commitItems(commit))}>
      <GraphCell row={row} width={width} isMerge={commit.parents.length > 1} isHead={isHead} />
      <span className="row-message">
        {labels.map((ref) => <RefPill key={ref.fullName} gitRef={ref} />)}
        <span className="subject" title={commit.subject}>{commit.subject}</span>
      </span>
      <span className="row-author" title={`${commit.authorName} <${commit.authorEmail}>`}>
        <span className="avatar" style={{ background: colorForText(commit.authorEmail, LANE_COLORS) }}>{initials(commit.authorName)}</span>
        {commit.authorName}
      </span>
      <span className="row-date">{relativeTime(commit.authorTime, now)}</span>
      <span className="row-hash">{shortHash(commit.hash)}</span>
    </div>
  );
}

/** Rótulo de branch/tag no grafo: duplo clique faz checkout, clique direito abre o menu da branch. */
export function RefPill({ gitRef }: { gitRef: GitRef }) {
  const { branchItems, checkoutRef } = useRefMenus();
  const openMenu = useContextMenu();
  const icon = gitRef.kind === "tag" ? "🏷" : gitRef.kind === "remote" ? "☁" : gitRef.isCurrent ? "✓" : "⎇";
  return (
    <span
      className={`ref-pill ref-${gitRef.kind} ${gitRef.isCurrent ? "current" : ""}`}
      title={`${gitRef.fullName} — duplo clique para checkout`}
      onDoubleClick={(event) => (event.stopPropagation(), void checkoutRef(gitRef))}
      onContextMenu={(event) => openMenu(event, branchItems(gitRef))}
    >
      {icon} {gitRef.shortName}
    </span>
  );
}
