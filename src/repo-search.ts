import type { RepoEntry } from "../shared/ramo-types.ts";

export interface RepoSearchItem extends RepoEntry {
  /** Já foi aberto no Ramo (vem da lista de recentes). */
  recent: boolean;
}

/** Ex.: normalize("Órbita") === "orbita" — busca sem diferenciar acento nem maiúscula. */
export function normalizeForSearch(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/**
 * Junta recentes e encontrados (sem repetir), recentes primeiro na ordem de uso.
 * Ex.: mergeRepoLists([a], [a, b]) → [a (recente), b]
 */
export function mergeRepoLists(recent: readonly RepoEntry[], discovered: readonly RepoEntry[]): RepoSearchItem[] {
  const recentPaths = new Set(recent.map((repo) => repo.path));
  const others = discovered.filter((repo) => !recentPaths.has(repo.path));
  return [...recent.map((repo) => ({ ...repo, recent: true })), ...others.map((repo) => ({ ...repo, recent: false }))];
}

/**
 * Filtra por nome ou caminho: todas as palavras precisam aparecer. Ordem: nome que começa com a
 * busca, depois nome que contém, depois só o caminho; empate mantém recentes primeiro.
 * Ex.: searchRepos(itens, "orb") → [orbita, ...]
 */
export function searchRepos(items: readonly RepoSearchItem[], query: string): RepoSearchItem[] {
  const words = normalizeForSearch(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...items];
  return items
    .map((item, index) => ({ item, index, score: matchScore(item, words) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.item);
}

function matchScore(item: RepoSearchItem, words: readonly string[]): number {
  const name = normalizeForSearch(item.name);
  const path = normalizeForSearch(item.path);
  if (!words.every((word) => name.includes(word) || path.includes(word))) return 0;
  if (name.startsWith(words[0])) return 3;
  return words.every((word) => name.includes(word)) ? 2 : 1;
}
