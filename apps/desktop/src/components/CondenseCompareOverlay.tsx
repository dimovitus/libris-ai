/**
 * Thin side-by-side Compare: abridged chapter vs mapped source chapter.
 * Read-only; Jump opens original in Reader. No Restore / Show More yet.
 */

import { useEffect, useId, useState } from "react";
import type { Book, CondenseChapterMapEntry } from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import { Button } from "@libris/ui";
import type { AppLocale } from "../lib/locale";
import { t, tf } from "../lib/locale";

interface CondenseCompareOverlayProps {
  db: LibrisDatabase;
  abridgedBook: Book;
  sourceBookId: string;
  entry: CondenseChapterMapEntry;
  locale: AppLocale;
  onClose: () => void;
  onJumpToSource: (sourceBookId: string, chapterIndex: number) => void;
}

async function loadChapterProse(
  db: LibrisDatabase,
  bookId: string,
  chapterIndex: number,
): Promise<{ title: string; text: string } | null> {
  const chapters = await db.getChapters(bookId);
  const ch =
    chapters.find((c) => c.index === chapterIndex) ??
    chapters.slice().sort((a, b) => a.index - b.index)[chapterIndex];
  if (!ch) return null;
  const paras = await db.getParagraphs(ch.id);
  const text = paras
    .slice()
    .sort((a, b) => a.index - b.index)
    .map((p) => p.text.trim())
    .filter(Boolean)
    .join("\n\n");
  return {
    title: ch.title?.trim() || `Chapter ${ch.index + 1}`,
    text: text || "(empty)",
  };
}

export function CondenseCompareOverlay({
  db,
  abridgedBook,
  sourceBookId,
  entry,
  locale,
  onClose,
  onJumpToSource,
}: CondenseCompareOverlayProps) {
  const titleId = useId();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [abridged, setAbridged] = useState<{ title: string; text: string } | null>(
    null,
  );
  const [source, setSource] = useState<{ title: string; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setBusy(true);
      setError(null);
      try {
        const [a, s] = await Promise.all([
          loadChapterProse(db, abridgedBook.id, entry.abridgedChapterIndex),
          loadChapterProse(db, sourceBookId, entry.sourceChapterIndex),
        ]);
        if (cancelled) return;
        if (!a || !s) {
          setError(t(locale, "condenseCompareLoadFailed"));
          setAbridged(a);
          setSource(s);
        } else {
          setAbridged(a);
          setSource(s);
        }
      } catch {
        if (!cancelled) setError(t(locale, "condenseCompareLoadFailed"));
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    db,
    abridgedBook.id,
    sourceBookId,
    entry.abridgedChapterIndex,
    entry.sourceChapterIndex,
    locale,
  ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="chars-overlay condense-compare-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <button
        type="button"
        className="chars-overlay-backdrop"
        aria-label={t(locale, "close")}
        onClick={onClose}
      />
      <div className="chars-panel condense-compare-panel">
        <header className="chars-panel-head">
          <div>
            <h2 id={titleId}>{t(locale, "condenseCompareTitle")}</h2>
            <p className="chars-spoiler-hint">
              {tf(locale, "condenseCompareSubtitle", {
                n: String(entry.sourceChapterIndex + 1),
                title:
                  entry.sourceChapterTitle ||
                  `Chapter ${entry.sourceChapterIndex + 1}`,
              })}
            </p>
          </div>
          <button
            type="button"
            className="chars-close"
            onClick={onClose}
            aria-label={t(locale, "close")}
          >
            ×
          </button>
        </header>

        <div className="condense-compare-toolbar">
          <Button
            variant="secondary"
            onClick={() =>
              onJumpToSource(sourceBookId, entry.sourceChapterIndex)
            }
          >
            {t(locale, "condenseJumpOriginal")}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {t(locale, "close")}
          </Button>
        </div>

        {busy && (
          <p className="condense-compare-status" aria-busy="true">
            {t(locale, "condenseCompareLoading")}
          </p>
        )}
        {error && (
          <p className="chars-error" role="alert">
            {error}
          </p>
        )}

        {!busy && (
          <div className="condense-compare-columns">
            <section className="condense-compare-col" aria-label={t(locale, "condenseCompareAbridged")}>
              <h3>{t(locale, "condenseCompareAbridged")}</h3>
              <p className="condense-compare-col-title">{abridged?.title ?? "—"}</p>
              <div className="condense-compare-prose">{abridged?.text ?? ""}</div>
            </section>
            <section className="condense-compare-col" aria-label={t(locale, "condenseCompareOriginal")}>
              <h3>{t(locale, "condenseCompareOriginal")}</h3>
              <p className="condense-compare-col-title">{source?.title ?? "—"}</p>
              <div className="condense-compare-prose">{source?.text ?? ""}</div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
