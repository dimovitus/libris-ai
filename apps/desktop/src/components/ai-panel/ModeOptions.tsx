import { useState } from "react";
import {
  SUMMARIZE_LEVELS,
  SUMMARIZE_STYLES,
  TRANSLATE_MODES,
  type AiActionKind,
  type SummarizeLevel,
  type SummarizeStyle,
  type TranslateMode,
} from "@libris/ai";
import type { SpoilerMode } from "@libris/core";
import {
  summarizeLevelLabel,
  summarizeStyleLabel,
  t,
  translateModeLabel,
  type AppLocale,
} from "../../lib/locale";

interface ModeOptionsProps {
  locale: AppLocale;
  tab: AiActionKind;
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
}

export function ModeOptions({
  locale,
  tab,
  spoilerMode,
  translateMode,
  explainTranslation,
  targetLanguage,
  sumLevel,
  sumStyle,
  sumNoSpoilers,
  onTranslateMode,
  onExplainTranslation,
  onTargetLanguage,
  onSumLevel,
  onSumStyle,
  onSumNoSpoilers,
}: ModeOptionsProps) {
  const [advanced, setAdvanced] = useState(false);

  if (tab === "ask") return null;

  if (tab === "explain") {
    return <p className="aip-mode-blurb">{t(locale, "explainBlurb")}</p>;
  }

  if (tab === "translate") {
    const modeLabel = translateModeLabel(locale, translateMode);
    const lang = targetLanguage.trim();
    const summary = lang ? `${modeLabel} · ${lang}` : modeLabel;

    return (
      <div className="aip-mode-opts">
        <div className="aip-mode-bar">
          <p className="aip-mode-summary" title={summary}>
            {summary}
          </p>
          <button
            type="button"
            className="aip-link aip-advanced-toggle"
            aria-expanded={advanced}
            onClick={() => setAdvanced((v) => !v)}
          >
            {advanced ? t(locale, "hideAdvanced") : t(locale, "advanced")}
          </button>
        </div>
        {advanced && (
          <div className="aip-advanced">
            <label className="aip-field">
              <span>{t(locale, "mode")}</span>
              <select
                value={translateMode}
                onChange={(e) => onTranslateMode(e.target.value as TranslateMode)}
              >
                {TRANSLATE_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {translateModeLabel(locale, m.id)}
                  </option>
                ))}
              </select>
            </label>
            <label className="aip-field">
              <span>{t(locale, "langOptional")}</span>
              <input
                placeholder={t(locale, "optional")}
                value={targetLanguage}
                onChange={(e) => onTargetLanguage(e.target.value)}
              />
            </label>
            <label className="aip-check">
              <input
                type="checkbox"
                checked={explainTranslation}
                onChange={(e) => onExplainTranslation(e.target.checked)}
              />
              {t(locale, "explainTranslation")}
            </label>
          </div>
        )}
      </div>
    );
  }

  const levelLabel = summarizeLevelLabel(locale, sumLevel);
  const styleLabel = summarizeStyleLabel(locale, sumStyle);
  const summary = `${levelLabel} · ${styleLabel}`;

  return (
    <div className="aip-mode-opts">
      <div className="aip-mode-bar">
        <p className="aip-mode-summary" title={summary}>
          {summary}
        </p>
        <button
          type="button"
          className="aip-link aip-advanced-toggle"
          aria-expanded={advanced}
          onClick={() => setAdvanced((v) => !v)}
        >
          {advanced ? t(locale, "hideAdvanced") : t(locale, "advancedOptions")}
        </button>
      </div>
      {spoilerMode === "book" && (
        <label className="aip-check">
          <input
            type="checkbox"
            checked={sumNoSpoilers}
            onChange={(e) => onSumNoSpoilers(e.target.checked)}
          />
          {t(locale, "hideFuturePlot")}
        </label>
      )}
      {advanced && (
        <div className="aip-advanced">
          <div className="aip-sum-row">
            <label className="aip-field">
              <span>{t(locale, "level")}</span>
              <select
                value={sumLevel}
                onChange={(e) => onSumLevel(e.target.value as SummarizeLevel)}
              >
                {SUMMARIZE_LEVELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {summarizeLevelLabel(locale, m.id)}
                  </option>
                ))}
              </select>
            </label>
            <label className="aip-field">
              <span>{t(locale, "style")}</span>
              <select
                value={sumStyle}
                onChange={(e) => onSumStyle(e.target.value as SummarizeStyle)}
              >
                {SUMMARIZE_STYLES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {summarizeStyleLabel(locale, m.id)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
