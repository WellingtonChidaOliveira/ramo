import type { ParsedDiff } from "./unified-diff.ts";

const HUNK_RANGES = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/;

/**
 * Patch com só as linhas escolhidas de um hunk (stage/unstage/descartar por linha).
 *
 * `reverse` diz como o patch será aplicado:
 * - false (`git apply --cached`, preparar): "+" não escolhido some; "-" não escolhido vira contexto
 *   (a linha continua existindo no índice).
 * - true (`git apply -R`, tirar do stage / descartar): "+" não escolhido vira contexto (já existe no
 *   destino e deve ficar); "-" não escolhido some.
 *
 * Ex.: buildPartialHunkPatch(parseUnifiedDiff(diff), 0, new Set([2]), false)
 */
export function buildPartialHunkPatch(diff: ParsedDiff, hunkIndex: number, selected: ReadonlySet<number>, reverse: boolean): string {
  const hunk = diff.hunks[hunkIndex];
  if (hunk === undefined) throw new RangeError(`hunk ${hunkIndex} não existe; o diff tem ${diff.hunks.length} hunks`);
  if (![...selected].some((index) => hunk.lines[index]?.kind === "add" || hunk.lines[index]?.kind === "del")) {
    throw new RangeError(`nenhuma linha alterada selecionada no hunk ${hunkIndex}: ${JSON.stringify([...selected])}; esperado índices de linhas + ou -`);
  }
  const body = partialBody(hunk.rawLines.slice(1), selected, reverse);
  return [...diff.fileHeader, rewriteHeader(hunk.header, body), ...body].join("\n") + "\n";
}

function partialBody(rawLines: readonly string[], selected: ReadonlySet<number>, reverse: boolean): string[] {
  const body: string[] = [];
  let lastKept = true;
  rawLines.forEach((line, index) => {
    const converted = convertLine(line, selected.has(index), reverse);
    // "\ No newline at end of file" só vale se a linha anterior ficou no patch.
    if (line.startsWith("\\")) return void (lastKept && body.push(line));
    lastKept = converted !== null;
    if (converted !== null) body.push(converted);
  });
  return body;
}

function convertLine(line: string, isSelected: boolean, reverse: boolean): string | null {
  const marker = line[0];
  if (isSelected || (marker !== "+" && marker !== "-")) return line;
  const becomesContext = reverse ? marker === "+" : marker === "-";
  return becomesContext ? ` ${line.slice(1)}` : null;
}

/** Recalcula as contagens "@@ -a,b +c,d @@" para o corpo novo. */
function rewriteHeader(header: string, body: readonly string[]): string {
  const match = HUNK_RANGES.exec(header);
  if (match === null) throw new RangeError(`cabeçalho de hunk inválido: ${JSON.stringify(header)}; esperado "@@ -a,b +c,d @@"`);
  const oldCount = body.filter((line) => line[0] === " " || line[0] === "-").length;
  const newCount = body.filter((line) => line[0] === " " || line[0] === "+").length;
  return `@@ -${match[1]},${oldCount} +${match[2]},${newCount} @@${match[3]}`;
}
