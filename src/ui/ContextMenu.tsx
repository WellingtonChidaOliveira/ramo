import { createContext, useCallback, useContext, useEffect, useState, type MouseEvent, type ReactNode } from "react";

export type MenuItem = { label: string; onSelect: () => void; danger?: boolean; disabled?: boolean } | "separator";

interface OpenMenu {
  x: number;
  y: number;
  items: MenuItem[];
}

type OpenMenuFunction = (event: MouseEvent, items: MenuItem[]) => void;

const ContextMenuContext = createContext<OpenMenuFunction | null>(null);

/** Menu de clique direito compartilhado pelo app inteiro (só um aberto por vez). */
export function ContextMenuProvider({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const openMenu = useCallback<OpenMenuFunction>((event, items) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({ x: event.clientX, y: event.clientY, items });
  }, []);
  useEffect(() => {
    if (menu === null) return;
    const close = () => setMenu(null);
    window.addEventListener("click", close);
    window.addEventListener("blur", close);
    window.addEventListener("keydown", close);
    return () => ["click", "blur", "keydown"].forEach((name) => window.removeEventListener(name, close));
  }, [menu]);
  return (
    <ContextMenuContext.Provider value={openMenu}>
      {children}
      {menu && <MenuList menu={menu} />}
    </ContextMenuContext.Provider>
  );
}

/** Ex.: const openMenu = useContextMenu(); <div onContextMenu={(e) => openMenu(e, itens)} /> */
export function useContextMenu(): OpenMenuFunction {
  const open = useContext(ContextMenuContext);
  if (open === null) throw new Error("useContextMenu fora de <ContextMenuProvider>; envolva o app nele");
  return open;
}

function MenuList({ menu }: { menu: OpenMenu }) {
  // Mantém o menu dentro da janela quando o clique é perto da borda.
  const style = { left: Math.min(menu.x, window.innerWidth - 260), top: Math.min(menu.y, window.innerHeight - menu.items.length * 30 - 16) };
  return (
    <ul className="context-menu" style={style} role="menu">
      {menu.items.map((item, index) =>
        item === "separator" ? (
          <li key={index} className="context-separator" role="separator" />
        ) : (
          <li key={index} role="menuitem" className={item.danger ? "danger" : ""} aria-disabled={item.disabled} onClick={() => !item.disabled && item.onSelect()}>
            {item.label}
          </li>
        ),
      )}
    </ul>
  );
}
