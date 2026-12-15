import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

export type ToastKind = "ok" | "erro" | "info";

interface Toast {
  id: number;
  kind: ToastKind;
  title: string;
  detail: string;
}

type ShowToast = (kind: ToastKind, title: string, detail?: string) => void;

const ToastContext = createContext<ShowToast | null>(null);
// Erros ficam até o usuário fechar: costumam ter a saída do git que explica o que fazer.
const AUTO_CLOSE_MS: Record<ToastKind, number | null> = { ok: 3500, info: 3500, erro: null };

let nextToastId = 1;

/** Avisos no canto da tela (saída do git, erros). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);
  const show = useCallback<ShowToast>((kind, title, detail = "") => {
    const id = nextToastId++;
    setToasts((current) => [...current.slice(-4), { id, kind, title, detail }]);
    const delay = AUTO_CLOSE_MS[kind];
    if (delay !== null) window.setTimeout(() => dismiss(id), delay);
  }, [dismiss]);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast-${toast.kind}`} onClick={() => dismiss(toast.id)} title="Clique para fechar">
            <strong>{toast.title}</strong>
            {toast.detail && <pre>{toast.detail}</pre>}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** Ex.: const toast = useToast(); toast("erro", "Push falhou", mensagem) */
export function useToast(): ShowToast {
  const show = useContext(ToastContext);
  if (show === null) throw new Error("useToast fora de <ToastProvider>; envolva o app nele");
  return show;
}
