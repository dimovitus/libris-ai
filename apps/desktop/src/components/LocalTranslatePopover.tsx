import { useEffect, useRef, useState } from "react";
import { IconButton } from "@libris/ui";
import type { AppLocale } from "../lib/locale";
import { loadLocale, t } from "../lib/locale";
import { isClassicUiChrome } from "../lib/uiChrome";
import {
  loadLocalTranslatorSettings,
  translateLocal,
} from "../lib/localTranslator";
import { IconClose } from "./shellIcons";

export type LocalTranslatePopoverState = {
  text: string;
  x: number;
  y: number;
};

interface LocalTranslatePopoverProps {
  state: LocalTranslatePopoverState;
  locale: AppLocale;
  onClose: () => void;
  onOpenSettings?: () => void;
  chrome?: "classic" | "modern";
}

const MIN_W = 320;
const MIN_H = 240;

function clampPos(x: number, y: number, w: number, h: number) {
  return {
    x: Math.max(8, Math.min(x, window.innerWidth - w - 8)),
    y: Math.max(8, Math.min(y, window.innerHeight - h - 8)),
  };
}

/**
 * In-app popover for LibreTranslate-compatible local MT.
 * Drag header; CSS resize like the web / AI popovers.
 */
export function LocalTranslatePopover({
  state,
  locale,
  onClose,
  onOpenSettings,
  chrome,
}: LocalTranslatePopoverProps) {
  const uiLocale = loadLocale();
  const classic = chrome === "classic" || (chrome !== "modern" && isClassicUiChrome());
  const popoverRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const [position, setPosition] = useState(() =>
    clampPos(state.x, state.y + 8, 420, 360),
  );
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    setError(null);
    setResult(null);
    setCopied(false);

    void (async () => {
      try {
        const settings = loadLocalTranslatorSettings();
        if (!settings.baseUrl.trim()) {
          if (!cancelled) {
            setError("no_url");
            setBusy(false);
          }
          return;
        }
        const out = await translateLocal(state.text, locale, settings);
        if (!cancelled) {
          setResult(out.translatedText);
          setBusy(false);
        }
      } catch (e) {
        if (!cancelled) {
          const msg = e instanceof Error ? e.message : String(e);
          setError(msg);
          setBusy(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [state.text, locale]);

  useEffect(() => {
    const keepVisible = () => {
      setPosition((current) => {
        const rect = popoverRef.current?.getBoundingClientRect();
        const next = clampPos(
          current.x,
          current.y,
          rect?.width ?? 420,
          rect?.height ?? 360,
        );
        return next.x === current.x && next.y === current.y ? current : next;
      });
    };
    window.addEventListener("resize", keepVisible);
    const el = popoverRef.current;
    const observer =
      el && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(keepVisible)
        : null;
    if (el && observer) observer.observe(el);
    return () => {
      window.removeEventListener("resize", keepVisible);
      observer?.disconnect();
    };
  }, []);

  const errorLabel = (() => {
    if (!error) return null;
    if (error === "no_url" || error === "empty") return t(uiLocale, "localTranslatorNeedSetup");
    if (
      error === "windows_translator_unavailable" ||
      error === "windows_translator_pair_unavailable"
    ) {
      return t(uiLocale, "localTranslatorWindowsMissing");
    }
    if (
      error.startsWith("local_translate_http_") ||
      error.startsWith("google_translate_") ||
      /fetch|network|econnrefused/i.test(error)
    ) {
      return t(uiLocale, "localTranslatorUnreachable");
    }
    return t(uiLocale, "localTranslatorFailed");
  })();

  return (
    <div
      ref={popoverRef}
      className={`local-translate-popover libris-panel ai-popover ai-popover--anchored${classic ? " ai-popover--classic" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={t(uiLocale, "localTranslator")}
      style={{
        left: position.x,
        top: position.y,
        right: "auto",
        bottom: "auto",
        transform: "none",
        minWidth: MIN_W,
        minHeight: MIN_H,
        width: "min(420px, calc(100vw - 2rem))",
        height: "min(420px, calc(100dvh - 2rem))",
      }}
    >
      <header
        className="ai-popover-header"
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
          setPosition(clampPos(rect.left, rect.top, rect.width, rect.height));
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag || drag.id !== event.pointerId) return;
          const rect = popoverRef.current?.getBoundingClientRect();
          setPosition(
            clampPos(
              event.clientX - drag.x,
              event.clientY - drag.y,
              rect?.width ?? 420,
              rect?.height ?? 360,
            ),
          );
        }}
        onPointerUp={(event) => {
          if (dragRef.current?.id !== event.pointerId) return;
          dragRef.current = null;
          event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
        onLostPointerCapture={() => {
          dragRef.current = null;
        }}
      >
        <div className="ai-popover-title">
          <h2>{t(uiLocale, "localTranslator")}</h2>
        </div>
        <div className="ai-popover-header-actions">
          <IconButton aria-label={t(uiLocale, "close")} onClick={onClose}>
            <IconClose />
          </IconButton>
        </div>
      </header>

      <div className="ai-popover-chips">
        <span className="ai-popover-chip ai-popover-chip--sel" title={state.text}>
          {state.text.length > 80 ? `${state.text.slice(0, 80)}…` : state.text}
        </span>
      </div>

      <div className="local-translate-body">
        {busy ? <p className="ai-popover-busy">{t(uiLocale, "localTranslatorWorking")}</p> : null}
        {errorLabel ? (
          <div className="local-translate-error">
            <p>{errorLabel}</p>
            {onOpenSettings ? (
              <button type="button" className="web-tool-external" onClick={onOpenSettings}>
                {t(uiLocale, "localTranslatorOpenSettings")}
              </button>
            ) : null}
          </div>
        ) : null}
        {result ? (
          <>
            <p className="local-translate-result">{result}</p>
            <button
              type="button"
              className="local-translate-copy"
              onClick={() => {
                void navigator.clipboard.writeText(result).then(() => {
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1200);
                });
              }}
            >
              {copied ? t(uiLocale, "copied") : t(uiLocale, "copy")}
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
