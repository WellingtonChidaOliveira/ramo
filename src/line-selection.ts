import type { DiffLine } from "../shared/unified-diff.ts";

function isChange(line: DiffLine | undefined): boolean {
  return line?.kind === "add" || line?.kind === "del";
}

/**
 * Clique numa linha do diff: alterna a linha; com Shift, marca todas as linhas alteradas entre a
 * última clicada e esta. Linhas de contexto nunca entram.
 * Ex.: clickLine(new Set(), linhas, 3, null, false) → Set {3}
 */
export function clickLine(selected: ReadonlySet<number>, lines: readonly DiffLine[], index: number, anchor: number | null, shift: boolean): Set<number> {
  const next = new Set(selected);
  if (!isChange(lines[index])) return next;
  if (!shift || anchor === null) {
    if (next.has(index)) next.delete(index);
    else next.add(index);
    return next;
  }
  const [from, to] = anchor < index ? [anchor, index] : [index, anchor];
  for (let i = from; i <= to; i++) if (isChange(lines[i])) next.add(i);
  return next;
}
