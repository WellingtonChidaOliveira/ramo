import { useState, type MouseEvent } from "react";
import type { DiffHunk } from "../shared/unified-diff.ts";
import { clickLine } from "./line-selection.ts";
import { useDialogs } from "./ui/dialogs.tsx";
import { useWorkspace, type OpenDiff } from "./workspace-context.ts";

/**
 * Um trecho do diff. Em alterações locais dá para clicar nas linhas +/− (Shift = intervalo) e
 * preparar, tirar ou descartar só elas; sem seleção, os botões valem para o trecho inteiro.
 */
export function HunkBlock({ hunk, index, diff }: { hunk: DiffHunk; index: number; diff: OpenDiff }) {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [anchor, setAnchor] = useState<number | null>(null);
  // Arquivo novo (não rastreado) não passa por `git apply`: o stage é do arquivo inteiro.
  const selectable = diff.mode !== "readonly" && !diff.query.untracked;
  const onLineClick = (event: MouseEvent, lineIndex: number) => {
    if (!selectable) return;
    setSelected(clickLine(selected, hunk.lines, lineIndex, anchor, event.shiftKey));
    setAnchor(lineIndex);
  };
  return (
    <section className="hunk">
      <header className="hunk-header">
        <code>{hunk.header}</code>
        {selectable && <HunkButtons index={index} diff={diff} selected={selected} onDone={() => setSelected(new Set())} />}
      </header>
      <table className={`hunk-lines ${selectable ? "selectable" : ""}`}>
        <tbody>
          {hunk.lines.map((line, lineIndex) => (
            <tr key={lineIndex} className={`line-${line.kind} ${selected.has(lineIndex) ? "line-selected" : ""}`} onClick={(event) => onLineClick(event, lineIndex)}>
              <td className="line-number">{line.oldNumber ?? ""}</td>
              <td className="line-number">{line.newNumber ?? ""}</td>
              <td className="line-marker">{line.kind === "add" ? "+" : line.kind === "del" ? "−" : ""}</td>
              <td className="line-text">{line.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

interface HunkButtonsProps {
  index: number;
  diff: OpenDiff;
  selected: ReadonlySet<number>;
  onDone: () => void;
}

function HunkButtons({ index, diff, selected, onDone }: HunkButtonsProps) {
  const { runAction } = useWorkspace();
  const { confirm } = useDialogs();
  const path = diff.query.path;
  const count = selected.size;
  const target = count > 0 ? { kind: "lines", noun: `${count} linha${count > 1 ? "s" : ""}` } : { kind: "hunk", noun: "trecho" };
  const params = count > 0 ? { caminho: path, hunk: index, linhas: [...selected] } : { caminho: path, hunk: index };
  const run = async (verb: "stage" | "unstage" | "discard", label?: string) => {
    if (await runAction(`${verb}-${target.kind}`, params, label)) onDone();
  };
  if (diff.mode === "staged") return <button onClick={() => void run("unstage")}>Tirar {target.noun}</button>;
  const discard = async () => {
    if (await confirm({ title: `Descartar ${target.noun}`, message: `Descartar ${target.noun} de "${path}"? Não dá para desfazer.`, danger: true, confirmLabel: "Descartar" })) {
      await run("discard", "Descartado");
    }
  };
  return (
    <span className="row-buttons">
      {count > 0 && <button className="link" onClick={onDone}>limpar seleção</button>}
      <button className="danger-text" onClick={() => void discard()}>Descartar {target.noun}</button>
      <button className="primary" onClick={() => void run("stage")}>Preparar {target.noun}</button>
    </span>
  );
}
