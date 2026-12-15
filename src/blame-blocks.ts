import type { BlameCommit, BlameLine } from "../shared/ramo-types.ts";

export interface BlameBlock {
  hash: string;
  startIndex: number;
  length: number;
}

/**
 * Agrupa linhas vizinhas do mesmo commit (o nome do autor aparece só na primeira do bloco).
 * Ex.: blameBlocks([{hash:"a"},{hash:"a"},{hash:"b"}]) → blocos de 2 e 1 linhas
 */
export function blameBlocks(lines: readonly Pick<BlameLine, "hash">[]): BlameBlock[] {
  const blocks: BlameBlock[] = [];
  lines.forEach((line, index) => {
    const last = blocks.at(-1);
    if (last && last.hash === line.hash) last.length++;
    else blocks.push({ hash: line.hash, startIndex: index, length: 1 });
  });
  return blocks;
}

// Matiz de 215 (azul, mais antigo) até 150 (verde, mais recente).
const OLDEST_HUE = 215;
const NEWEST_HUE = 150;

/** Ex.: blameAgeHue(commits, hashMaisNovo) === 150 */
export function blameAgeHue(commits: Readonly<Record<string, BlameCommit>>, hash: string): number {
  const times = Object.values(commits).map((commit) => commit.authorTime).filter((time) => time > 0);
  const oldest = Math.min(...times);
  const newest = Math.max(...times);
  const time = commits[hash]?.authorTime ?? oldest;
  const ratio = newest === oldest ? 1 : (time - oldest) / (newest - oldest);
  return Math.round(OLDEST_HUE + (NEWEST_HUE - OLDEST_HUE) * ratio);
}
