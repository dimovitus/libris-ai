import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import { applyUiChrome, loadUiChrome } from "./lib/uiChrome";
import "./fonts.css";
import "@libris/ui/styles.css";
import "./app.css";
import "./ice-app.css";
import "./literary-concept.css";

applyUiChrome(loadUiChrome());

const rootEl = document.getElementById("root");

function showFatal(message: string) {
  if (!rootEl) return;
  rootEl.innerHTML = `
    <div style="font-family:Segoe UI,sans-serif;padding:2.5rem;max-width:36rem;margin:auto;color:#1c1914">
      <h1 style="font-family:Georgia,serif;font-size:2rem;margin:0 0 .75rem">Libris AI</h1>
      <p style="color:#9b2c2c;margin:0 0 1rem">${message}</p>
      <p style="color:#5c564c;margin:0">Open DevTools (Ctrl+Shift+I) for details, then run <code>pnpm dev</code> from the repo root.</p>
    </div>
  `;
}

async function boot() {
  if (!rootEl) {
    throw new Error("Missing #root element");
  }

  // PDF worker is optional at boot — never block first paint.
  try {
    const [{ setPdfWorkerSrc }, workerMod] = await Promise.all([
      import("@libris/pdf"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ]);
    setPdfWorkerSrc(workerMod.default);
  } catch (e) {
    console.warn("PDF worker failed to load; PDF import may be unavailable", e);
  }

  createRoot(rootEl).render(
    <StrictMode>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </StrictMode>,
  );
}

boot().catch((e) => {
  console.error(e);
  showFatal(e instanceof Error ? e.message : String(e));
});
