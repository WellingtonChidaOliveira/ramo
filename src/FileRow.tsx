import type { MouseEvent, ReactNode } from "react";

const STATUS_NAMES: Record<string, string> = {
  M: "modificado",
  A: "adicionado",
  D: "apagado",
  R: "renomeado",
  C: "copiado",
  U: "em conflito",
  T: "tipo mudou",
  "?": "novo (não rastreado)",
};

interface FileRowProps {
  path: string;
  originalPath?: string | null;
  status: string;
  selected: boolean;
  onOpen: () => void;
  onContextMenu?: (event: MouseEvent) => void;
  /** Botões que aparecem ao passar o mouse (preparar, descartar...). */
  actions?: ReactNode;
}

/** Linha de arquivo alterado: letra de status colorida, pasta esmaecida, nome em destaque. */
export function FileRow({ path, originalPath, status, selected, onOpen, onContextMenu, actions }: FileRowProps) {
  const slash = path.lastIndexOf("/");
  const folder = slash >= 0 ? path.slice(0, slash + 1) : "";
  const name = path.slice(slash + 1);
  const letter = status === "?" ? "N" : status;
  return (
    <li className={`file-row ${selected ? "selected" : ""}`} onClick={onOpen} onContextMenu={onContextMenu} title={originalPath ? `${originalPath} → ${path}` : path}>
      <span className={`file-status status-${letter}`} title={STATUS_NAMES[status] ?? status}>{letter}</span>
      <span className="file-path">
        <span className="file-folder">{folder}</span>
        {name}
      </span>
      {actions && <span className="file-actions" onClick={(event) => event.stopPropagation()}>{actions}</span>}
    </li>
  );
}
