import { useEffect, useId, useMemo, useRef, useState } from "react";
import { groupHitsByBook, type BookSearchHit } from "@libris/db";
import { t, tf, type AppLocale } from "../lib/locale";

export interface SearchBookOption {
  id: string;
  title: string;
}

interface SearchOverlayProps {
  locale: AppLocale;
  open: boolean;
  title: string;
  spoilerBoundLabel?: string;
  placeholder: string;
  hits: BookSearchHit[];
  searching: boolean;
  query: string;
  emptyLabel?: string;
  onQueryChange: (q: string) => void;
  onClose: () => void;
  onPick: (hit: BookSearchHit) => void;
  showBookTitle?: boolean;
  /** Wave 6D — multi-select books + grouped hit counts. */
  compareMode?: boolean;
  books?: SearchBookOption[];
  selectedBookIds?: string[];
  onSelectedBookIdsChange?: (ids: string[]) => void;
  compareHint?: string;
}

export function SearchOverlay({
  locale,
  open,
  title,
  spoilerBoundLabel,
  placeholder,
  hits,
  searching,
  query,
  emptyLabel,
  onQueryChange,
  onClose,
  onPick,
  showBookTitle,
  compareMode,
  books,
  selectedBookIds,
  onSelectedBookIdsChange,
  compareHint,
}: SearchOverlayProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();

  const groups = useMemo(
    () => (compareMode ? groupHitsByBook(hits) : null),
    [compareMode, hits],
  );

  useEffect(() => {
    if (!open) return;
    const tmr = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(tmr);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const toggleBook = (id: string) => {
    if (!onSelectedBookIdsChange || !selectedBookIds) return;
    if (selectedBookIds.includes(id)) {
      onSelectedBookIdsChange(selectedBookIds.filter((x) => x !== id));
    } else {
      onSelectedBookIdsChange([...selectedBookIds, id]);
    }
  };

  const needMoreBooks =
    compareMode && (selectedBookIds?.length ?? 0) < 2;

  return (
    <div className="search-overlay" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <button type="button" className="search-overlay-backdrop" aria-label={t(locale, "close")} onClick={onClose} />
      <div className={`search-panel${compareMode ? " search-panel-compare" : ""}`}>
        <header className="search-panel-head">
          <div>
            <h2 id={titleId}>{title}</h2>
            {spoilerBoundLabel && <p className="search-spoiler-hint">{spoilerBoundLabel}</p>}
            {compareHint && <p className="search-spoiler-hint">{compareHint}</p>}
          </div>
          <button type="button" className="search-close" onClick={onClose} aria-label={t(locale, "close")}>
            ×
          </button>
        </header>

        {compareMode && books && books.length > 0 && (
          <div className="search-book-picks" role="group" aria-label={t(locale, "comparePickBooks")}>
            {books.map((book) => {
              const on = selectedBookIds?.includes(book.id) ?? false;
              return (
                <button
                  key={book.id}
                  type="button"
                  className={`search-book-chip${on ? " is-on" : ""}`}
                  aria-pressed={on}
                  onClick={() => toggleBook(book.id)}
                >
                  {book.title}
                </button>
              );
            })}
          </div>
        )}

        {compareMode && groups && groups.length > 0 && query.trim() && (
          <div className="search-compare-summary" aria-live="polite">
            {groups.map((g, i) => (
              <span key={g.bookId} className="search-compare-stat">
                {i > 0 ? <span aria-hidden> · </span> : null}
                <strong>{g.bookTitle}</strong>
                {tf(locale, "compareHitCount", { n: g.hits.length })}
              </span>
            ))}
          </div>
        )}

        <label className="search-field">
          <span className="sr-only">{placeholder}</span>
          <input
            ref={inputRef}
            value={query}
            placeholder={placeholder}
            onChange={(e) => onQueryChange(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <div className="search-results" role="listbox">
          {needMoreBooks && (
            <p className="search-status">{t(locale, "compareNeedBooks")}</p>
          )}
          {searching && query.trim() && !needMoreBooks && (
            <p className="search-status">{t(locale, "searching")}</p>
          )}
          {!searching && query.trim() && hits.length === 0 && !needMoreBooks && (
            <p className="search-status">{emptyLabel ?? t(locale, "searchEmpty")}</p>
          )}
          {!query.trim() && !needMoreBooks && (
            <p className="search-status">{t(locale, "searchHint")}</p>
          )}

          {groups
            ? groups.map((group) => (
                <div key={group.bookId} className="search-hit-group">
                  <h3 className="search-hit-group-title">
                    {group.bookTitle}
                    <span className="search-hit-group-count">
                      {tf(locale, "compareHitCount", { n: group.hits.length })}
                    </span>
                  </h3>
                  {group.hits.map((hit, i) => (
                    <button
                      key={`${hit.bookId}:${hit.chapterId}:${hit.paragraphId ?? "ch"}:${i}`}
                      type="button"
                      className="search-hit"
                      role="option"
                      onClick={() => onPick(hit)}
                    >
                      <span className="search-hit-meta">
                        {hit.chapterTitle || `${t(locale, "chapter")} ${hit.chapterIndex + 1}`}
                      </span>
                      <span className="search-hit-snip">{hit.snippet}</span>
                    </button>
                  ))}
                </div>
              ))
            : hits.map((hit, i) => (
                <button
                  key={`${hit.bookId}:${hit.chapterId}:${hit.paragraphId ?? "ch"}:${i}`}
                  type="button"
                  className="search-hit"
                  role="option"
                  onClick={() => onPick(hit)}
                >
                  <span className="search-hit-meta">
                    {showBookTitle && hit.bookTitle ? (
                      <>
                        <strong>{hit.bookTitle}</strong>
                        <span aria-hidden> · </span>
                      </>
                    ) : null}
                    {hit.chapterTitle || `${t(locale, "chapter")} ${hit.chapterIndex + 1}`}
                  </span>
                  <span className="search-hit-snip">{hit.snippet}</span>
                </button>
              ))}
        </div>
      </div>
    </div>
  );
}

/** Debounced query helper for search overlays. */
export function useDebouncedValue<T>(value: T, ms = 220): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return debounced;
}
