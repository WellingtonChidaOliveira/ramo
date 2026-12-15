// Leitura do diff unificado do git. Usado no front (exibir) e no servidor (montar patch de um hunk).

export type DiffLineKind = "add" | "del" | "ctx" | "note";

export interface DiffLine {
  kind: DiffLineKind;
  text: string;
  oldNumber: number | null;
  newNumber: number | null;
}

export interface DiffHunk {
  /** Linha "@@ -a,b +c,d @@ contexto". */
  header: string;
  lines: DiffLine[];
  /** Linhas cruas do hunk (cabeçalho incluso), para reconstruir um patch. */
  rawLines: string[];
}

export interface ParsedDiff {
  /** Linhas antes do primeiro hunk: "diff --git", "index", "---", "+++". */
  fileHeader: string[];
  hunks: DiffHunk[];
  isBinary: boolean;
}

const HUNK_HEADER = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/**
 * Quebra o texto de `git diff` de UM arquivo em cabeçalho + hunks com números de linha.
 * Ex.: parseUnifiedDiff("diff --git a/x b/x\n...@@ -1 +1 @@\n-a\n+b\n").hunks.length === 1
 */
export function parseUnifiedDiff(text: string): ParsedDiff {
  const parsed: ParsedDiff = { fileHeader: [], hunks: [], isBinary: false };
  const counters = { old: 0, new: 0 };
  for (const line of splitDiffLines(text)) {
    const match = HUNK_HEADER.exec(line);
    if (match) {
      counters.old = Number(match[1]);
      counters.new = Number(match[2]);
      parsed.hunks.push({ header: line, lines: [], rawLines: [line] });
      continue;
    }
    const hunk = parsed.hunks.at(-1);
    if (hunk === undefined) {
      parsed.fileHeader.push(line);
      if (line.startsWith("Binary files ") || line === "GIT binary patch") parsed.isBinary = true;
      continue;
    }
    hunk.rawLines.push(line);
    hunk.lines.push(toDiffLine(line, counters));
  }
  return parsed;
}

function splitDiffLines(text: string): string[] {
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

function toDiffLine(line: string, counters: { old: number; new: number }): DiffLine {
  const marker = line[0];
  const text = line.slice(1);
  if (marker === "+") return { kind: "add", text, oldNumber: null, newNumber: counters.new++ };
  if (marker === "-") return { kind: "del", text, oldNumber: counters.old++, newNumber: null };
  if (marker === "\\") return { kind: "note", text: line, oldNumber: null, newNumber: null };
  return { kind: "ctx", text, oldNumber: counters.old++, newNumber: counters.new++ };
}

/**
 * Monta um patch aplicável só com o hunk escolhido (para stage/unstage/descartar parcial).
 * Ex.: buildSingleHunkPatch(parseUnifiedDiff(diff), 0) → texto para `git apply --cached`
 */
export function buildSingleHunkPatch(diff: ParsedDiff, hunkIndex: number): string {
  const hunk = diff.hunks[hunkIndex];
  if (hunk === undefined) throw new RangeError(`hunk ${hunkIndex} não existe; o diff tem ${diff.hunks.length} hunks`);
  return [...diff.fileHeader, ...hunk.rawLines].join("\n") + "\n";
}
