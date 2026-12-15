import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export interface PromptField {
  name: string;
  label: string;
  initial?: string;
  multiline?: boolean;
  placeholder?: string;
}

export interface PromptOptions {
  title: string;
  fields: PromptField[];
  confirmLabel?: string;
  /** Caixas de seleção extras (ex.: "trocar para a branch"). */
  checkboxes?: Array<{ name: string; label: string; initial?: boolean }>;
}

export interface PromptAnswer {
  text: Record<string, string>;
  checked: Record<string, boolean>;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}

interface DialogApi {
  prompt(options: PromptOptions): Promise<PromptAnswer | null>;
  confirm(options: ConfirmOptions): Promise<boolean>;
}

type OpenDialog =
  | { kind: "prompt"; options: PromptOptions; resolve: (answer: PromptAnswer | null) => void }
  | { kind: "confirm"; options: ConfirmOptions; resolve: (ok: boolean) => void };

const DialogContext = createContext<DialogApi | null>(null);

/** Diálogos próprios (em vez de window.prompt): vários campos, confirmação de ação perigosa. */
export function DialogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<OpenDialog | null>(null);
  const prompt = useCallback((options: PromptOptions) => new Promise<PromptAnswer | null>((resolve) => setOpen({ kind: "prompt", options, resolve })), []);
  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => setOpen({ kind: "confirm", options, resolve })), []);
  const api = useMemo(() => ({ prompt, confirm }), [prompt, confirm]);
  const close = () => setOpen(null);
  return (
    <DialogContext.Provider value={api}>
      {children}
      {open?.kind === "prompt" && <PromptDialog options={open.options} onDone={(answer) => (open.resolve(answer), close())} />}
      {open?.kind === "confirm" && <ConfirmDialog options={open.options} onDone={(ok) => (open.resolve(ok), close())} />}
    </DialogContext.Provider>
  );
}

/** Ex.: const { prompt, confirm } = useDialogs(); if (await confirm({ title, message })) ... */
export function useDialogs(): DialogApi {
  const api = useContext(DialogContext);
  if (api === null) throw new Error("useDialogs fora de <DialogProvider>; envolva o app nele");
  return api;
}

function PromptDialog({ options, onDone }: { options: PromptOptions; onDone: (answer: PromptAnswer | null) => void }) {
  const [text, setText] = useState(() => Object.fromEntries(options.fields.map((field) => [field.name, field.initial ?? ""])));
  const [checked, setChecked] = useState(() => Object.fromEntries((options.checkboxes ?? []).map((box) => [box.name, box.initial ?? false])));
  const submit = () => onDone({ text, checked });
  return (
    <DialogFrame title={options.title} onCancel={() => onDone(null)} onSubmit={submit} confirmLabel={options.confirmLabel ?? "OK"}>
      {options.fields.map((field, index) => (
        <label key={field.name} className="dialog-field">
          <span>{field.label}</span>
          {field.multiline ? (
            <textarea autoFocus={index === 0} rows={4} value={text[field.name]} placeholder={field.placeholder} onChange={(e) => setText({ ...text, [field.name]: e.target.value })} />
          ) : (
            <input autoFocus={index === 0} value={text[field.name]} placeholder={field.placeholder} onChange={(e) => setText({ ...text, [field.name]: e.target.value })} />
          )}
        </label>
      ))}
      {(options.checkboxes ?? []).map((box) => (
        <label key={box.name} className="dialog-check">
          <input type="checkbox" checked={checked[box.name]} onChange={(e) => setChecked({ ...checked, [box.name]: e.target.checked })} />
          {box.label}
        </label>
      ))}
    </DialogFrame>
  );
}

function ConfirmDialog({ options, onDone }: { options: ConfirmOptions; onDone: (ok: boolean) => void }) {
  return (
    <DialogFrame title={options.title} onCancel={() => onDone(false)} onSubmit={() => onDone(true)} confirmLabel={options.confirmLabel ?? "Confirmar"} danger={options.danger}>
      <p className="dialog-message">{options.message}</p>
    </DialogFrame>
  );
}

interface DialogFrameProps {
  title: string;
  confirmLabel: string;
  danger?: boolean;
  onCancel: () => void;
  onSubmit: () => void;
  children: ReactNode;
}

function DialogFrame({ title, confirmLabel, danger, onCancel, onSubmit, children }: DialogFrameProps) {
  return (
    <div className="dialog-backdrop" onMouseDown={onCancel} onKeyDown={(e) => e.key === "Escape" && onCancel()}>
      <form className="dialog" onMouseDown={(e) => e.stopPropagation()} onSubmit={(e) => (e.preventDefault(), onSubmit())}>
        <h2>{title}</h2>
        {children}
        <div className="dialog-buttons">
          <button type="button" onClick={onCancel}>Cancelar</button>
          <button type="submit" className={danger ? "danger" : "primary"} autoFocus={danger === undefined ? undefined : !danger}>{confirmLabel}</button>
        </div>
      </form>
    </div>
  );
}
