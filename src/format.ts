import type { GitRef } from "../shared/ramo-types.ts";

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * Data relativa curta em português, como o histórico mostra.
 * Ex.: relativeTime(agora - 90, agora) === "1 min"
 */
export function relativeTime(unixSeconds: number, nowSeconds: number): string {
  const elapsed = Math.max(0, nowSeconds - unixSeconds);
  if (elapsed < MINUTE) return "agora";
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h`;
  if (elapsed < 30 * DAY) return `${Math.floor(elapsed / DAY)} d`;
  return new Date(unixSeconds * 1000).toLocaleDateString("pt-BR");
}

/** Ex.: fullDate(0) → "31/12/1969 21:00" (no fuso local) */
export function fullDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

/** Ex.: shortHash("a1b2c3d4e5") === "a1b2c3d" */
export function shortHash(hash: string): string {
  return hash.slice(0, 7);
}

/** Agrupa refs pelo commit para onde apontam (rótulos ao lado de cada commit no grafo). */
export function refsByCommit(refs: readonly GitRef[]): Map<string, GitRef[]> {
  const byCommit = new Map<string, GitRef[]>();
  for (const ref of refs) byCommit.set(ref.target, [...(byCommit.get(ref.target) ?? []), ref]);
  return byCommit;
}

/** Iniciais para o avatar. Ex.: initials("Ana Maria Souza") === "AS" */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0];
  const last = parts.length > 1 ? parts.at(-1)![0] : "";
  return (first + last).toUpperCase();
}

/** Cor estável por nome (avatar e colunas usam a mesma paleta). */
export function colorForText(text: string, palette: readonly string[]): string {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return palette[hash % palette.length];
}

/** Ex.: commitMatches(commit, "login") — busca por assunto, autor ou começo do hash. */
export function commitMatches(commit: { hash: string; subject: string; authorName: string }, search: string): boolean {
  const needle = search.trim().toLowerCase();
  if (needle === "") return true;
  return commit.subject.toLowerCase().includes(needle) || commit.authorName.toLowerCase().includes(needle) || commit.hash.startsWith(needle);
}
