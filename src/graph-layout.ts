import type { CommitSummary } from "../shared/ramo-types.ts";

/** Ponto vertical dentro da linha: topo, centro (onde fica a bolinha) ou base. */
export type RowAnchor = "top" | "mid" | "bottom";

export interface GraphSegment {
  fromLane: number;
  fromAnchor: RowAnchor;
  toLane: number;
  toAnchor: RowAnchor;
  colorLane: number;
}

export interface GraphRow {
  lane: number;
  segments: GraphSegment[];
}

export interface GraphLayout {
  rows: GraphRow[];
  laneCount: number;
}

type Lanes = Array<string | null>;

/**
 * Distribui commits (em ordem topológica) em colunas e calcula as linhas entre eles, linha a linha.
 * Cada coluna guarda o hash do commit que ela "espera" a seguir.
 * Ex.: layoutCommitGraph(commits).rows[0].lane === 0
 */
export function layoutCommitGraph(commits: readonly CommitSummary[]): GraphLayout {
  const lanes: Lanes = [];
  const rows: GraphRow[] = [];
  let laneCount = 1;
  for (const commit of commits) {
    const row = layoutRow(lanes, commit);
    rows.push(row);
    laneCount = Math.max(laneCount, lanes.length, row.lane + 1);
  }
  return { rows, laneCount };
}

function layoutRow(lanes: Lanes, commit: CommitSummary): GraphRow {
  const before = [...lanes];
  const lane = claimLane(lanes, commit.hash);
  const segments = incomingSegments(before, commit.hash, lane);
  closeConvergingLanes(lanes, commit.hash, lane);
  segments.push(...placeParents(lanes, commit.parents, lane));
  segments.push(...passThroughSegments(before, lanes, commit.hash));
  trimTrailingEmpty(lanes);
  return { lane, segments };
}

/** Coluna do commit: a primeira que o esperava, ou uma livre (commit sem filho carregado, ex.: ponta de branch). */
function claimLane(lanes: Lanes, hash: string): number {
  const waiting = lanes.indexOf(hash);
  return waiting >= 0 ? waiting : freeLane(lanes);
}

function freeLane(lanes: Lanes): number {
  const free = lanes.indexOf(null);
  if (free >= 0) return free;
  lanes.push(null);
  return lanes.length - 1;
}

/** Linhas que chegam do topo até a bolinha (de cada coluna que esperava este commit). */
function incomingSegments(before: Lanes, hash: string, lane: number): GraphSegment[] {
  const segments: GraphSegment[] = [];
  before.forEach((expected, index) => {
    if (expected === hash) segments.push({ fromLane: index, fromAnchor: "top", toLane: lane, toAnchor: "mid", colorLane: index });
  });
  return segments;
}

function closeConvergingLanes(lanes: Lanes, hash: string, lane: number): void {
  lanes.forEach((expected, index) => {
    if (expected === hash && index !== lane) lanes[index] = null;
  });
}

/** Primeiro pai continua na coluna do commit; os outros (merge) reaproveitam coluna existente ou abrem nova. */
function placeParents(lanes: Lanes, parents: readonly string[], lane: number): GraphSegment[] {
  lanes[lane] = parents[0] ?? null;
  const segments: GraphSegment[] = parents.length > 0 ? [{ fromLane: lane, fromAnchor: "mid", toLane: lane, toAnchor: "bottom", colorLane: lane }] : [];
  for (const parent of parents.slice(1)) {
    const existing = lanes.indexOf(parent);
    const target = existing >= 0 ? existing : freeLane(lanes);
    lanes[target] = parent;
    segments.push({ fromLane: lane, fromAnchor: "mid", toLane: target, toAnchor: "bottom", colorLane: target });
  }
  return segments;
}

/** Colunas que só atravessam a linha (de outras branches), sem tocar neste commit. */
function passThroughSegments(before: Lanes, after: Lanes, hash: string): GraphSegment[] {
  const segments: GraphSegment[] = [];
  before.forEach((expected, index) => {
    if (expected === null || expected === hash || after[index] !== expected) return;
    segments.push({ fromLane: index, fromAnchor: "top", toLane: index, toAnchor: "bottom", colorLane: index });
  });
  return segments;
}

function trimTrailingEmpty(lanes: Lanes): void {
  while (lanes.length > 0 && lanes.at(-1) === null) lanes.pop();
}
