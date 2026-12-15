import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";

const rootElement = document.getElementById("raiz");
if (rootElement === null) throw new Error('elemento #raiz não encontrado no index.html; esperado <div id="raiz">');
createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
