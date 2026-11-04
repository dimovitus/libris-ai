import { useState } from "react";
import { t, type AppLocale } from "../../lib/locale";

interface ContextSummaryProps {
  locale: AppLocale;
  chapterIndex: number;
  chapterCount: number;
  chapterTitle: string;
  percent: number;
  selection?: string;
  nearbyPreview?: string;
  castPreview?: string[];
  canonPreview?: string[];
  timelinePreview?: string[];
}

export function ContextSummary({
  locale,
  chapterIndex,
  chapterCount,
  chapterTitle,
  percent,
  selection,
  nearbyPreview,
  castPreview,
  canonPreview,
  timelinePreview,
}: ContextSummaryProps) {
  const [open, setOpen] = useState(false);
  const shortSel = selection
    ? selection.length > 36
      ? `${selection.slice(0, 36).trim()}…`
      : selection
    : null;
  const line = shortSel
    ? `${t(locale, "chapter")} ${chapterIndex + 1} · “${shortSel}”`
    : `${t(locale, "chapter")} ${chapterIndex + 1} · ${Math.round(percent)}%`;

  return (
    <section className="aip-context" aria-label={t(locale, "context")}>
      <div className="aip-context-row">
        <div className="aip-context-chip">
          <span className="aip-context-label">{t(locale, "context")}</span>
          <span className="aip-context-line" title={line}>
            {line}
          </span>
        </div>
        <button
          type="button"
          className="aip-link"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? t(locale, "hide") : t(locale, "view")}
        </button>
      </div>
      {open && (
        <div className="aip-context-detail">
          <p>
            <span className="aip-muted">{t(locale, "chapter")}</span> {chapterIndex + 1} /{" "}
            {chapterCount} — {chapterTitle}
          </p>
          <p>
            <span className="aip-muted">{t(locale, "progress")}</span> {Math.round(percent)}%
          </p>
          {castPreview && castPreview.length > 0 && (
            <p>
              <span className="aip-muted">{t(locale, "characters")}</span>{" "}
              {castPreview.slice(0, 6).join(", ")}
              {castPreview.length > 6 ? "…" : ""}
            </p>
          )}
          {canonPreview && canonPreview.length > 0 && (
            <p>
              <span className="aip-muted">{t(locale, "canonFacts")}</span>{" "}
              {canonPreview.slice(0, 3).join(" · ")}
              {canonPreview.length > 3 ? "…" : ""}
            </p>
          )}
          {timelinePreview && timelinePreview.length > 0 && (
            <p>
              <span className="aip-muted">{t(locale, "canonTimeline")}</span>{" "}
              {timelinePreview.slice(0, 3).join(" → ")}
              {timelinePreview.length > 3 ? "…" : ""}
            </p>
          )}
          {(selection || nearbyPreview) && (
            <p className="aip-context-quote">
              <span className="aip-muted">
                {selection ? t(locale, "selected") : t(locale, "nearby")}
              </span>
              <br />“{selection || nearbyPreview}”
            </p>
          )}
        </div>
      )}
    </section>
  );
}
