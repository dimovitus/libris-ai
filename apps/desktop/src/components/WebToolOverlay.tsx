import { useEffect, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { IconButton } from "@libris/ui";
import { loadLocale, t } from "../lib/locale";
import { isClassicUiChrome } from "../lib/uiChrome";
import {
  closeDockedWebview,
  type DockedWebviewHandle,
  LIBRIS_DOCK_SEARCH_LABEL,
  LIBRIS_DOCK_TRANSLATE_LABEL,
  mountDockedWebview,
} from "../lib/dockedWebview";
import { openWebToolExternal } from "../lib/webTools";
import { IconClose } from "./shellIcons";

export type WebToolOverlayState =
  | {
      kind: "search";
      url: string;
      title: string;
      query: string;
    }
  | {
      kind: "translate";
      url: string;
      title: string;
      query: string;
      x: number;
      y: number;
    };

interface WebToolOverlayProps {
  tool: WebToolOverlayState;
  onClose: () => void;
  /** Force classic parchment chrome (ICE reader). */
  chrome?: "classic" | "modern";
}

const POPOVER_MIN_W = 320;
const POPOVER_MIN_H = 280;

/**
 * In-app Google side panel / translate popover.
 * Translate popover: drag header + CSS resize; docked webview follows.
 */
export function WebToolOverlay({ tool, onClose, chrome }: WebToolOverlayProps) {
  const locale = loadLocale();
  const classic = chrome === "classic" || (chrome !== "modern" && isClassicUiChrome());
  const openExternalLabel = t(locale, "webToolOpenExternal");
  const hostRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const dockHandleRef = useRef<DockedWebviewHandle | null>(null);
  const dragRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const [docked, setDocked] = useState(false);
  const [dockFailed, setDockFailed] = useState(false);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(() =>
    tool.kind === "translate"
      ? clampTranslatePos(
          Math.min(Math.max(tool.x, 16), window.innerWidth - 360),
          Math.min(Math.max(tool.y + 8, 16), window.innerHeight - 280),
        )
      : null,
  );

  const dockLabel =
    tool.kind === "search" ? LIBRIS_DOCK_SEARCH_LABEL : LIBRIS_DOCK_TRANSLATE_LABEL;

  function clampTranslatePos(x: number, y: number) {
    const rect = popoverRef.current?.getBoundingClientRect();
    const w = rect?.width ?? 440;
    const h = rect?.height ?? 560;
    return {
      x: Math.max(8, Math.min(x, window.innerWidth - w - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - h - 8)),
    };
  }

  const syncDock = () => {
    dockHandleRef.current?.sync();
  };

  useEffect(() => {
    if (tool.kind !== "translate") return;
    const keepVisible = () => {
      setPosition((current) => {
        if (!current) return current;
        const next = clampTranslatePos(current.x, current.y);
        return next.x === current.x && next.y === current.y ? current : next;
      });
      // After clamp, sync dock on next frame when layout is settled.
      requestAnimationFrame(() => syncDock());
    };
    window.addEventListener("resize", keepVisible);
    const el = popoverRef.current;
    const observer =
      el && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            keepVisible();
            syncDock();
          })
        : null;
    if (el && observer) observer.observe(el);
    return () => {
      window.removeEventListener("resize", keepVisible);
      observer?.disconnect();
    };
  }, [tool.kind]);

  useEffect(() => {
    let disposed = false;
    dockHandleRef.current = null;
    setDocked(false);
    setDockFailed(false);

    if (!isTauri()) {
      return () => {
        disposed = true;
      };
    }

    const run = async () => {
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      if (disposed || !hostRef.current) return;
      try {
        const handle = await mountDockedWebview({
          label: dockLabel,
          url: tool.url,
          observeEl: hostRef.current,
          getRect: () => {
            const el = hostRef.current;
            if (!el) return { x: 0, y: 0, width: 1, height: 1 };
            const r = el.getBoundingClientRect();
            return { x: r.left, y: r.top, width: r.width, height: r.height };
          },
        });
        if (disposed) {
          handle.dispose();
          return;
        }
        dockHandleRef.current = handle;
        setDocked(true);
      } catch {
        if (!disposed) setDockFailed(true);
      }
    };

    void run();

    return () => {
      disposed = true;
      dockHandleRef.current?.dispose();
      dockHandleRef.current = null;
      void closeDockedWebview(dockLabel);
    };
  }, [tool.url, tool.kind, dockLabel]);

  // Keep docked webview aligned after React position updates (drag).
  useEffect(() => {
    if (tool.kind !== "translate" || position == null) return;
    requestAnimationFrame(() => syncDock());
  }, [position, tool.kind]);

  const frame = (
    <div ref={hostRef} className="web-tool-host">
      {docked ? null : (
        <iframe
          className="web-tool-frame"
          title={tool.title}
          src={tool.url}
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
        />
      )}
      {dockFailed ? (
        <div className="web-tool-host-fallback">
          <p>{t(locale, "webToolEmbedHint")}</p>
          <button
            type="button"
            className="web-tool-external"
            onClick={() => void openWebToolExternal(tool.url)}
          >
            {openExternalLabel}
          </button>
        </div>
      ) : null}
    </div>
  );

  if (tool.kind === "search") {
    return (
      <div
        className={`web-tool-side${classic ? " web-tool--classic" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={tool.title}
      >
        <button
          type="button"
          className="web-tool-side-backdrop"
          aria-label={t(locale, "close")}
          onClick={onClose}
        />
        <aside className="web-tool-side-panel libris-panel">
          <header className="web-tool-side-head">
            <div className="web-tool-side-title">
              <h2>{tool.title}</h2>
              {tool.query ? <p className="web-tool-side-query">{tool.query}</p> : null}
            </div>
            <div className="web-tool-side-actions">
              <button
                type="button"
                className="web-tool-external"
                onClick={() => void openWebToolExternal(tool.url)}
              >
                {openExternalLabel}
              </button>
              <IconButton aria-label={t(locale, "close")} onClick={onClose}>
                <IconClose />
              </IconButton>
            </div>
          </header>
          {frame}
        </aside>
      </div>
    );
  }

  const pos = position ?? { x: 16, y: 16 };

  return (
    <div
      ref={popoverRef}
      className={`web-tool-popover libris-panel ai-popover ai-popover--anchored${classic ? " ai-popover--classic" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={tool.title}
      style={{
        left: pos.x,
        top: pos.y,
        right: "auto",
        bottom: "auto",
        transform: "none",
        minWidth: POPOVER_MIN_W,
        minHeight: POPOVER_MIN_H,
      }}
    >
      <header
        className="ai-popover-header web-tool-popover-head"
        onPointerDown={(event) => {
          if (event.button !== 0 || (event.target as Element).closest("button")) return;
          const rect = popoverRef.current?.getBoundingClientRect();
          if (!rect) return;
          event.preventDefault();
          dragRef.current = {
            id: event.pointerId,
            x: event.clientX - rect.left,
            y: event.clientY - rect.top,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
          setPosition(clampTranslatePos(rect.left, rect.top));
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag || drag.id !== event.pointerId) return;
          setPosition(clampTranslatePos(event.clientX - drag.x, event.clientY - drag.y));
        }}
        onPointerUp={(event) => {
          if (dragRef.current?.id !== event.pointerId) return;
          dragRef.current = null;
          event.currentTarget.releasePointerCapture(event.pointerId);
          syncDock();
        }}
        onPointerCancel={() => {
          dragRef.current = null;
          syncDock();
        }}
        onLostPointerCapture={() => {
          dragRef.current = null;
          syncDock();
        }}
      >
        <div className="ai-popover-title">
          <h2>{tool.title}</h2>
        </div>
        <div className="ai-popover-header-actions">
          <button
            type="button"
            className="web-tool-external"
            onClick={() => void openWebToolExternal(tool.url)}
          >
            {openExternalLabel}
          </button>
          <IconButton aria-label={t(locale, "close")} onClick={onClose}>
            <IconClose />
          </IconButton>
        </div>
      </header>
      {tool.query ? (
        <div className="ai-popover-chips">
          <span className="ai-popover-chip ai-popover-chip--sel" title={tool.query}>
            {tool.query}
          </span>
        </div>
      ) : null}
      {frame}
    </div>
  );
}
