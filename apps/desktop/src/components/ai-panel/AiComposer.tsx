import { useEffect, useRef, type ReactNode } from "react";
import type { AiActionKind } from "@libris/ai";
import { t, type AppLocale } from "../../lib/locale";
import { IconSend } from "../shellIcons";

interface AiComposerProps {
  locale: AppLocale;
  tab: AiActionKind;
  value: string;
  busy: boolean;
  ready: boolean;
  canSend: boolean;
  providerLabel: string;
  showSettings: boolean;
  focusToken?: number;
  onChange: (v: string) => void;
  onSend: () => void;
  onToggleSettings: () => void;
  settingsSlot?: ReactNode;
}

export function AiComposer({
  locale,
  tab,
  value,
  busy,
  ready,
  canSend,
  providerLabel,
  showSettings,
  focusToken,
  onChange,
  onSend,
  onToggleSettings,
  settingsSlot,
}: AiComposerProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (focusToken == null || focusToken <= 0) return;
    inputRef.current?.focus();
  }, [focusToken]);

  const placeholder =
    tab === "ask"
      ? t(locale, "composerAsk")
      : tab === "explain"
        ? t(locale, "composerExplain")
        : tab === "translate"
          ? t(locale, "composerTranslate")
          : t(locale, "composerSummarize");

  const sendLabel =
    tab === "ask"
      ? t(locale, "ask")
      : tab === "explain"
        ? t(locale, "explain")
        : tab === "translate"
          ? t(locale, "translate")
          : t(locale, "summarize");

  return (
    <div className="aip-composer-wrap">
      <div className="aip-composer">
        <textarea
          ref={inputRef}
          rows={tab === "ask" ? 2 : 1}
          placeholder={placeholder}
          value={value}
          disabled={busy || !ready || tab !== "ask"}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (canSend) onSend();
            }
          }}
          aria-label={sendLabel}
        />
        <button
          type="button"
          className="aip-send"
          disabled={!canSend}
          aria-label={sendLabel}
          title={sendLabel}
          onClick={onSend}
        >
          <IconSend />
        </button>
      </div>
      <footer className="aip-footer">
        <span className="aip-provider">{providerLabel}</span>
        <button type="button" className="aip-link" onClick={onToggleSettings}>
          {showSettings ? t(locale, "hide") : t(locale, "provider")}
        </button>
      </footer>
      {showSettings && settingsSlot}
    </div>
  );
}
