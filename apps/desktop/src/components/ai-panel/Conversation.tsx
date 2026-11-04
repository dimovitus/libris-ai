import { useEffect, useMemo, useRef } from "react";
import type { AiActionKind, AiMessage as AiMsg } from "@libris/ai";
import { classifyProviderError } from "@libris/ai";
import type { SpoilerMode } from "@libris/core";
import type { SummarizeLevel, SummarizeStyle, TranslateMode } from "@libris/ai";
import {
  suggestedPrompts,
  t,
  type AppLocale,
} from "../../lib/locale";
import { IconSpark } from "../shellIcons";
import { AiMessage, UserMessage } from "./AiMessage";
import { ModeOptions } from "./ModeOptions";
import { SuggestedPrompts } from "./SuggestedPrompts";

interface ConversationProps {
  locale: AppLocale;
  bookTitle: string;
  selection?: string;
  tab: AiActionKind;
  ready: boolean;
  busy: boolean;
  busyText: string;
  error: string | null;
  chatHistory: AiMsg[];
  oneShotAnswer: string | null;
  spoilerMode: SpoilerMode;
  translateMode: TranslateMode;
  explainTranslation: boolean;
  targetLanguage: string;
  sumLevel: SummarizeLevel;
  sumStyle: SummarizeStyle;
  sumNoSpoilers: boolean;
  onTranslateMode: (m: TranslateMode) => void;
  onExplainTranslation: (v: boolean) => void;
  onTargetLanguage: (v: string) => void;
  onSumLevel: (v: SummarizeLevel) => void;
  onSumStyle: (v: SummarizeStyle) => void;
  onSumNoSpoilers: (v: boolean) => void;
  onSuggestion: (prompt: string) => void;
  onQuickAction: (kind: "explain" | "translate" | "summarize") => void;
  onRetry: () => void;
  onOpenProviderSettings: () => void;
  onUseOllama: () => void;
  onCopy: (text: string) => void;
  onRegenerate: () => void;
  onFollowUp: () => void;
  onSaveNote: (text: string, noteKey: string) => void;
  savedNoteKeys?: Set<string>;
  pendingNoteKeys?: Set<string>;
  savedNotePreviews?: Record<string, string>;
}

export function Conversation(props: ConversationProps) {
  const {
    locale,
    bookTitle,
    selection,
    tab,
    ready,
    busy,
    busyText,
    error,
    chatHistory,
    oneShotAnswer,
    onSuggestion,
    onQuickAction,
    onRetry,
    onOpenProviderSettings,
    onUseOllama,
    onCopy,
    onRegenerate,
    onFollowUp,
    onSaveNote,
    savedNoteKeys,
    pendingNoteKeys,
    savedNotePreviews,
  } = props;

  const scrollerRef = useRef<HTMLDivElement>(null);
  const hasAskThread = chatHistory.length > 0;
  const hasOneShot = Boolean(oneShotAnswer) && tab !== "ask";
  const isEmpty = ready && !hasAskThread && !hasOneShot && !error && !busy;
  const classified = useMemo(
    () => (error ? classifyProviderError(error) : null),
    [error],
  );

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [chatHistory, oneShotAnswer, busy, error]);

  return (
    <div className="aip-conversation" ref={scrollerRef}>
      <ModeOptions
        locale={locale}
        tab={tab}
        spoilerMode={props.spoilerMode}
        translateMode={props.translateMode}
        explainTranslation={props.explainTranslation}
        targetLanguage={props.targetLanguage}
        sumLevel={props.sumLevel}
        sumStyle={props.sumStyle}
        sumNoSpoilers={props.sumNoSpoilers}
        onTranslateMode={props.onTranslateMode}
        onExplainTranslation={props.onExplainTranslation}
        onTargetLanguage={props.onTargetLanguage}
        onSumLevel={props.onSumLevel}
        onSumStyle={props.onSumStyle}
        onSumNoSpoilers={props.onSumNoSpoilers}
      />

      {isEmpty && (
        <div className="aip-empty">
          <p className="aip-empty-mark" aria-hidden>
            <IconSpark size={18} />
          </p>
          <h3>
            {t(locale, "askAnythingAbout")}
            <br />
            <em>{bookTitle}</em>
          </h3>
          {selection && (
            <p className="aip-empty-sel">
              {t(locale, "selected")}:{" "}
              <span>
                “{selection.length > 80 ? `${selection.slice(0, 80)}…` : selection}”
              </span>
            </p>
          )}
          <SuggestedPrompts
            locale={locale}
            prompts={suggestedPrompts(locale)}
            disabled={busy || !ready}
            onPick={onSuggestion}
          />
          <div className="aip-suggestion-chips aip-quick-actions">
            <button
              type="button"
              className="aip-chip"
              disabled={busy || !ready}
              onClick={() => onQuickAction("explain")}
            >
              {t(locale, "explainThis")}
            </button>
            <button
              type="button"
              className="aip-chip"
              disabled={busy || !ready}
              onClick={() => onQuickAction("summarize")}
            >
              {t(locale, "summarizeChapter")}
            </button>
            <button
              type="button"
              className="aip-chip"
              disabled={busy || !ready}
              onClick={() => onQuickAction("translate")}
            >
              {t(locale, "translate")}
            </button>
          </div>
        </div>
      )}

      {tab === "ask" &&
        chatHistory.map((m, i) =>
          m.role === "user" ? (
            <UserMessage key={i} locale={locale} content={m.content} />
          ) : m.role === "assistant" ? (
            <AiMessage
              key={i}
              locale={locale}
              content={m.content}
              noteSaved={savedNoteKeys?.has(`ask:${i}`)}
              noteSaving={pendingNoteKeys?.has(`ask:${i}`)}
              savedNotePreview={savedNotePreviews?.[`ask:${i}`]}
              onCopy={() => onCopy(m.content)}
              onRegenerate={i === chatHistory.length - 1 ? onRegenerate : undefined}
              onFollowUp={i === chatHistory.length - 1 ? onFollowUp : undefined}
              onSaveNote={() => onSaveNote(m.content, `ask:${i}`)}
            />
          ) : null,
        )}

      {hasOneShot && oneShotAnswer && (
        <AiMessage
          locale={locale}
          content={oneShotAnswer}
          noteSaved={savedNoteKeys?.has(`oneshot:${tab}`)}
          noteSaving={pendingNoteKeys?.has(`oneshot:${tab}`)}
          savedNotePreview={savedNotePreviews?.[`oneshot:${tab}`]}
          onCopy={() => onCopy(oneShotAnswer)}
          onRegenerate={onRegenerate}
          onFollowUp={onFollowUp}
          onSaveNote={() => onSaveNote(oneShotAnswer, `oneshot:${tab}`)}
        />
      )}

      {(!ready || busy) && (
        <p className={`aip-loading${!ready || busy ? " aip-loading--busy" : ""}`} role="status">
          <span className="aip-mark" aria-hidden>
            <IconSpark size={12} />
          </span>
          <span>{!ready ? t(locale, "absorbing") : busyText}</span>
        </p>
      )}

      {error && classified && (
        <div className="aip-error" role="alert">
          <p>{t(locale, "somethingWrong")}</p>
          <p className="aip-error-detail">{classified.message}</p>
          {classified.kind === "offline" && (
            <p className="aip-error-hint">{t(locale, "providerOfflineHint")}</p>
          )}
          {classified.kind === "rate_limit" && (
            <p className="aip-error-hint">{t(locale, "providerRateHint")}</p>
          )}
          <div className="aip-error-actions">
            {classified.suggestRetry && (
              <button type="button" className="aip-error-btn" onClick={onRetry}>
                {t(locale, "retry")}
              </button>
            )}
            {classified.suggestSettings && (
              <button
                type="button"
                className="aip-error-btn aip-error-btn--ghost"
                onClick={onOpenProviderSettings}
              >
                {t(locale, "providerSettings")}
              </button>
            )}
            {classified.suggestLocal && (
              <button
                type="button"
                className="aip-error-btn aip-error-btn--ghost"
                onClick={onUseOllama}
              >
                {t(locale, "useOllama")}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
