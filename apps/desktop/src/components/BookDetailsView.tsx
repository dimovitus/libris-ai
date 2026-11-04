import { useEffect, useRef, useState } from "react";
import {
  LIBRIS_REFERENCE_PAGE_WORDS_RESEARCH,
  type CondenseContentKind,
  type CondenseJobPhase,
  type CondenseMode,
} from "@libris/ai";
import type { Book, CondenseChapterMapEntry, Note, ReadingProgress } from "@libris/core";
import { isExportableCreatedBook } from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import { BookCover, Button, Progress } from "@libris/ui";
import { formatAuthors } from "@libris/reader";
import type { AppLocale } from "../lib/locale";
import { t, tf } from "../lib/locale";
import {
  generateAndPersistBookDescription,
  hasUsableDescription,
} from "../lib/bookDescription";
import { parseAiNoteBody } from "../lib/aiNotes";
import {
  exportCreatedBookEpub,
  exportCreatedBookMarkdown,
  loadBookTextExportHistory,
  type BookTextExportRecord,
} from "../lib/bookExport";
import {
  clearCondenseCheckpoint,
  createCondensePauseHandle,
  formatCondenseError,
  loadCondenseCheckpointDurable,
  runCondenseJob,
  type CondensePauseHandle,
} from "../lib/condense";
import { CondenseCompareOverlay } from "./CondenseCompareOverlay";

interface BookDetailsViewProps {
  db: LibrisDatabase;
  book: Book;
  locale: AppLocale;
  progress: ReadingProgress | null;
  notes: Note[];
  onContinue: () => void;
  onPlay?: () => void;
  onBack: () => void;
  onDelete: () => void;
  onDescriptionSaved: (bookId: string, description: string) => void;
  /** After Condense saves a derived book — refresh library and open it. */
  onAbridgedCreated?: (bookId: string) => void;
  /** Open an already-created abridged edition in the reader. */
  onOpenAbridged?: (bookId: string) => void;
  /** Open source book (optionally at a chapter) for Compare / Jump. */
  onOpenSourceBook?: (bookId: string, chapterIndex?: number) => void;
  /** Whether the linked source still exists in the library. */
  sourceBookAvailable?: boolean;
}

type TargetKind = "pages" | "percent";

function phaseLabel(locale: AppLocale, phase: CondenseJobPhase): string {
  switch (phase) {
    case "ANALYZING":
      return t(locale, "condensePhaseAnalyzing");
    case "ALLOCATING":
      return t(locale, "condensePhaseAllocating");
    case "CONDENSING":
      return t(locale, "condensePhaseCondensing");
    case "CONTINUITY":
      return t(locale, "condensePhaseContinuity");
    case "ASSEMBLING":
      return t(locale, "condensePhaseAssembling");
    case "PAUSED":
      return t(locale, "condensePhasePaused");
    case "COMPLETED":
      return t(locale, "condensePhaseCompleted");
    case "FAILED":
      return t(locale, "condensePhaseFailed");
    case "CANCELLED":
      return t(locale, "condensePhaseCancelled");
    default:
      return phase;
  }
}

export function BookDetailsView({
  db,
  book,
  locale,
  progress,
  notes,
  onContinue,
  onPlay,
  onBack,
  onDelete,
  onDescriptionSaved,
  onAbridgedCreated,
  onOpenAbridged,
  onOpenSourceBook,
  sourceBookAvailable,
}: BookDetailsViewProps) {
  const pct = progress?.percent ?? 0;
  const [description, setDescription] = useState(book.description?.trim() ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [exportHistory, setExportHistory] = useState<BookTextExportRecord[]>([]);
  const runIdRef = useRef(0);
  const latestRef = useRef({ book, locale, onDescriptionSaved });
  latestRef.current = { book, locale, onDescriptionSaved };
  const autoGenKey = hasUsableDescription(book.description) ? null : book.id;
  const canExport = isExportableCreatedBook(book);

  const canCondense = book.origin !== "abridged";
  const isAbridged = book.origin === "abridged";
  const [targetKind, setTargetKind] = useState<TargetKind>("percent");
  const [targetPages, setTargetPages] = useState(120);
  const [targetPercent, setTargetPercent] = useState(20);
  const [condenseMode, setCondenseMode] = useState<CondenseMode>("balanced");
  const [contentKind, setContentKind] = useState<CondenseContentKind>("auto");
  const [condenseBusy, setCondenseBusy] = useState(false);
  const [condensePhase, setCondensePhase] = useState<CondenseJobPhase | null>(null);
  const [condensePct, setCondensePct] = useState(0);
  const [condenseError, setCondenseError] = useState<string | null>(null);
  const [condenseDone, setCondenseDone] = useState<{
    bookId: string;
    targetWords: number;
    resultWords: number;
  } | null>(null);
  const [hasCheckpoint, setHasCheckpoint] = useState(false);
  const [compareEntry, setCompareEntry] = useState<CondenseChapterMapEntry | null>(
    null,
  );
  const condenseAbortRef = useRef<AbortController | null>(null);
  const condensePauseRef = useRef<CondensePauseHandle | null>(null);

  useEffect(() => {
    setDescription(book.description?.trim() ?? "");
    setError(null);
    setExportError(null);
    setExportNote(null);
    setExportHistory(canExport ? loadBookTextExportHistory(book.id) : []);
    setCondenseError(null);
    setCondenseDone(null);
    setCondensePhase(null);
    setCondensePct(0);
    setCompareEntry(null);
    if (condenseAbortRef.current) {
      condenseAbortRef.current.abort();
      condenseAbortRef.current = null;
    }
    condensePauseRef.current = null;
    setCondenseBusy(false);
    setHasCheckpoint(false);
    let cancelled = false;
    if (canCondense) {
      void loadCondenseCheckpointDurable(db, book.id).then((cp) => {
        if (!cancelled) setHasCheckpoint(cp != null);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [book.id, book.description, canExport, canCondense, db]);

  useEffect(() => {
    if (!autoGenKey) return;

    const runId = ++runIdRef.current;
    let cancelled = false;

    (async () => {
      setBusy(true);
      setError(null);
      try {
        const { book: b, locale: loc, onDescriptionSaved: save } = latestRef.current;
        const text = await generateAndPersistBookDescription(db, b, loc);
        if (cancelled || runId !== runIdRef.current) return;
        setDescription(text);
        save(b.id, text);
      } catch (e) {
        if (cancelled || runId !== runIdRef.current) return;
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled && runId === runIdRef.current) setBusy(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [autoGenKey, db]);

  const regenerate = async () => {
    const runId = ++runIdRef.current;
    setBusy(true);
    setError(null);
    try {
      const text = await generateAndPersistBookDescription(db, book, locale);
      if (runId !== runIdRef.current) return;
      setDescription(text);
      onDescriptionSaved(book.id, text);
    } catch (e) {
      if (runId !== runIdRef.current) return;
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (runId === runIdRef.current) setBusy(false);
    }
  };

  const runExport = async (kind: "markdown" | "epub") => {
    setExportBusy(true);
    setExportError(null);
    setExportNote(null);
    try {
      const result =
        kind === "markdown"
          ? await exportCreatedBookMarkdown(db, book.id)
          : await exportCreatedBookEpub(db, book.id);
      setExportHistory(result.history);
      setExportNote(
        tf(
          locale,
          kind === "markdown" ? "studioExportDoneMd" : "studioExportDoneEpub",
          { n: result.chapterCount },
        ),
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setExportError(
        msg === "export_empty"
          ? t(locale, "studioExportEmpty")
          : t(locale, "studioExportFailed"),
      );
    } finally {
      setExportBusy(false);
    }
  };

  const startCondense = async (resume: boolean) => {
    const ac = new AbortController();
    const pauseHandle = createCondensePauseHandle();
    condenseAbortRef.current = ac;
    condensePauseRef.current = pauseHandle;
    setCondenseBusy(true);
    setCondenseError(null);
    setCondenseDone(null);
    setCondensePhase("ANALYZING");
    setCondensePct(1);
    try {
      const outcome = await runCondenseJob({
        db,
        sourceBook: book,
        target:
          targetKind === "pages"
            ? { kind: "pages", pages: Math.max(1, Math.round(targetPages) || 1) }
            : {
                kind: "percent",
                percent: Math.min(95, Math.max(5, Math.round(targetPercent) || 20)),
              },
        mode: condenseMode,
        contentKind,
        preferredLanguage: locale,
        signal: ac.signal,
        pause: pauseHandle,
        resume,
        onProgress: (p) => {
          setCondensePhase(p.phase);
          setCondensePct(p.percent);
        },
      });
      if (outcome.status === "paused") {
        setCondensePhase("PAUSED");
        setCondensePct(outcome.checkpoint.percent);
        setHasCheckpoint(true);
        setCondenseError(t(locale, "condensePausedHint"));
        return;
      }
      setCondensePhase("COMPLETED");
      setCondensePct(100);
      setHasCheckpoint(false);
      setCondenseDone({
        bookId: outcome.result.book.id,
        targetWords: outcome.result.targetWords,
        resultWords: outcome.result.resultWords,
      });
      onAbridgedCreated?.(outcome.result.book.id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const aborted =
        (e instanceof Error && e.name === "AbortError") || msg === "cancelled";
      if (aborted) {
        setCondensePhase("CANCELLED");
        setCondenseError(t(locale, "condensePhaseCancelled"));
        void loadCondenseCheckpointDurable(db, book.id).then((cp) =>
          setHasCheckpoint(cp != null),
        );
      } else {
        setCondensePhase("FAILED");
        setCondenseError(formatCondenseError(e, locale));
        // Keep durable checkpoint if any, so Resume / Discard stay available.
        void loadCondenseCheckpointDurable(db, book.id).then((cp) =>
          setHasCheckpoint(cp != null),
        );
      }
    } finally {
      condenseAbortRef.current = null;
      condensePauseRef.current = null;
      setCondenseBusy(false);
    }
  };

  const pauseCondense = () => {
    condensePauseRef.current?.requestPause();
  };

  const cancelCondense = () => {
    condenseAbortRef.current?.abort();
  };

  const discardCheckpoint = () => {
    void clearCondenseCheckpoint(book.id, db).then(() => {
      setHasCheckpoint(false);
      setCondensePhase(null);
      setCondensePct(0);
      setCondenseError(null);
      setCondenseDone(null);
    });
  };

  const retryCondenseFresh = () => {
    void clearCondenseCheckpoint(book.id, db).then(() => {
      setHasCheckpoint(false);
      setCondensePhase(null);
      setCondensePct(0);
      setCondenseError(null);
      setCondenseDone(null);
      void startCondense(false);
    });
  };

  const showText = hasUsableDescription(description);
  const originLabel =
    book.origin === "remixed"
      ? t(locale, "bookDetailsOriginRemixed")
      : book.origin === "created"
        ? t(locale, "bookDetailsOriginCreated")
        : book.origin === "abridged"
          ? t(locale, "bookDetailsOriginAbridged")
          : null;

  return (
    <div className="book-details">
      <button type="button" className="book-details-back" onClick={onBack}>
        ← {t(locale, "library")}
      </button>

      <header className="book-details-hero">
        <div className="book-details-cover">
          <BookCover title={book.title} coverDataUrl={book.coverDataUrl} />
        </div>
        <div className="book-details-info">
          <p className="book-details-format">
            {book.format.toUpperCase()}
            {originLabel ? ` · ${originLabel}` : ""}
          </p>
          <h1 className="book-details-title">{book.title}</h1>
          <p className="book-details-author">{formatAuthors(book.authors)}</p>

          <div className="book-details-progress">
            <div className="book-details-progress-label">
              <span>{tf(locale, "pctCompleted", { n: Math.round(pct) })}</span>
              {progress && (
                <span className="muted">
                  {t(locale, "chapter")} {(progress.chapterIndex ?? 0) + 1}
                </span>
              )}
            </div>
            <Progress value={pct} className="book-details-progress-bar" />
          </div>

          <div className="book-details-actions">
            {onPlay && <Button variant="secondary" onClick={onPlay}>Libris Play</Button>}
            <Button className="book-details-continue" onClick={onContinue}>
              {t(locale, "continueReading")}
            </Button>
            <Button
              variant="ghost"
              className="book-details-remove"
              onClick={() => {
                if (window.confirm(tf(locale, "removeBookConfirmLong", { title: book.title }))) {
                  onDelete();
                }
              }}
            >
              {t(locale, "removeFromLibrary")}
            </Button>
          </div>
        </div>
      </header>

      <div className="book-details-body">
        {canExport && (
          <section className="book-details-section book-details-export">
            <h2>{t(locale, "bookDetailsExportHeading")}</h2>
            <p className="book-details-section-lead">{t(locale, "bookDetailsExportHint")}</p>
            <div className="book-details-actions book-details-actions--secondary">
              <Button
                variant="secondary"
                disabled={exportBusy || busy || condenseBusy}
                onClick={() => void runExport("markdown")}
              >
                {t(locale, "bookDetailsExportMd")}
              </Button>
              <Button
                variant="secondary"
                disabled={exportBusy || busy || condenseBusy}
                onClick={() => void runExport("epub")}
              >
                {t(locale, "bookDetailsExportEpub")}
              </Button>
            </div>
            {exportNote && <p className="book-details-export-note">{exportNote}</p>}
            {exportError && <p className="book-details-desc-error-detail">{exportError}</p>}
            {exportHistory.length > 0 && (
              <ul className="book-details-export-history">
                {exportHistory.map((ex) => (
                  <li key={`${ex.kind}-${ex.exportedAt}-${ex.filename}`}>
                    {ex.kind === "epub"
                      ? t(locale, "studioExportKindEpub")
                      : t(locale, "studioExportKindMd")}
                    {" · "}
                    {ex.filename}
                    {" · "}
                    {new Date(ex.exportedAt).toLocaleString()}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {isAbridged && book.sourceBookId && (
          <section className="book-details-section book-details-condense-source">
            <h2>{t(locale, "condenseSourceHeading")}</h2>
            <p className="book-details-section-lead">{t(locale, "condenseSourceLead")}</p>
            {sourceBookAvailable === false ? (
              <p className="book-details-desc-error-detail">
                {t(locale, "condenseSourceMissing")}
              </p>
            ) : (
              <div className="book-details-actions book-details-actions--secondary">
                <Button
                  variant="secondary"
                  onClick={() => onOpenSourceBook?.(book.sourceBookId!)}
                >
                  {t(locale, "condenseJumpOriginal")}
                </Button>
              </div>
            )}
            {book.condenseMap?.chapters?.length ? (
              <ul className="book-details-condense-map">
                {book.condenseMap.chapters.map((entry) => (
                  <li key={`map-${entry.abridgedChapterIndex}`}>
                    <button
                      type="button"
                      className="book-details-condense-map-link"
                      disabled={sourceBookAvailable === false}
                      onClick={() => setCompareEntry(entry)}
                    >
                      {tf(locale, "condenseCompareChapter", {
                        n: String(entry.sourceChapterIndex + 1),
                        title: entry.sourceChapterTitle || `Chapter ${entry.sourceChapterIndex + 1}`,
                      })}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="book-details-section-lead muted">
                {t(locale, "condenseMapEmpty")}
              </p>
            )}
          </section>
        )}

        <section className="book-details-section book-details-description" aria-live="polite">
          <div className="book-details-description-head">
            <h2>{t(locale, "description")}</h2>
            {(showText || error) && !busy && (
              <button
                type="button"
                className="book-details-regen"
                onClick={() => void regenerate()}
              >
                {t(locale, "regenerateWithAi")}
              </button>
            )}
          </div>

          {busy && (
            <div className="book-details-desc-loading" aria-busy="true">
              <div className="book-details-skeleton" />
              <div className="book-details-skeleton" />
              <div className="book-details-skeleton short" />
              <p className="book-details-desc-busy">{t(locale, "busyDescription")}</p>
            </div>
          )}

          {!busy && error && (
            <div className="book-details-desc-error">
              <p className="book-details-desc-error-title">{t(locale, "descriptionFailed")}</p>
              <p className="book-details-desc-error-detail">{error}</p>
              <Button variant="secondary" onClick={() => void regenerate()}>
                {t(locale, "retry")}
              </Button>
            </div>
          )}

          {!busy && !error && showText && (
            <p className="book-details-desc-body">{description}</p>
          )}

          {!busy && !error && !showText && (
            <div className="book-details-desc-empty">
              <p className="book-details-section-lead">{t(locale, "descriptionEmpty")}</p>
              <Button variant="secondary" onClick={() => void regenerate()}>
                {t(locale, "generateDescription")}
              </Button>
            </div>
          )}
        </section>

        <section className="book-details-section book-details-notes-section">
          <h2>{t(locale, "notes")}</h2>
          {notes.length === 0 ? (
            <div className="book-details-notes-empty">
              <p className="book-details-notes-empty-title">{t(locale, "notesEmptyTitle")}</p>
              <p className="book-details-section-lead">{t(locale, "notesEmpty")}</p>
            </div>
          ) : (
            <>
              <ul className="book-details-notes">
                {notes.slice(0, 8).map((n) => {
                  const parsed = parseAiNoteBody(n.body);
                  return (
                    <li key={n.id} className={parsed.isAi ? "is-ai-note" : undefined}>
                      {parsed.isAi && parsed.label && (
                        <p className="note-ai-tag">{parsed.label}</p>
                      )}
                      {n.quote && <p className="note-q">“{n.quote}”</p>}
                      {parsed.question && (
                        <p className="note-ai-q">
                          {t(locale, "aiNoteQuestion")}: {parsed.question}
                        </p>
                      )}
                      <p className="note-b">{parsed.answer}</p>
                    </li>
                  );
                })}
              </ul>
              {notes.length > 8 && (
                <p className="book-details-notes-more">
                  {tf(locale, "notesMore", { n: notes.length - 8 })}
                </p>
              )}
            </>
          )}
        </section>

        {canCondense && (
          <section className="book-details-section book-details-condense">
            <h2>{t(locale, "condenseHeading")}</h2>
            <p className="book-details-section-lead">{t(locale, "condenseLead")}</p>
            <p className="book-details-condense-spoiler" role="note">
              {t(locale, "condenseSpoilerNotice")}
            </p>
            <p className="book-details-section-lead muted">
              {t(locale, "condenseReferencePageHint")} ({LIBRIS_REFERENCE_PAGE_WORDS_RESEARCH})
            </p>

                {hasCheckpoint && !condenseBusy && !condenseDone && (
                  <p className="book-details-export-note" role="status">
                    {t(locale, "condenseCheckpointHint")}
                  </p>
                )}

                <div className="book-details-condense-form">
                  <fieldset className="book-details-condense-fieldset" disabled={condenseBusy}>
                    <legend className="sr-only">{t(locale, "condenseTargetKindPages")}</legend>
                    <div className="book-details-condense-target-kinds">
                      <label className="book-details-condense-radio">
                        <input
                          type="radio"
                          name="condense-target-kind"
                          checked={targetKind === "pages"}
                          onChange={() => setTargetKind("pages")}
                        />
                        {t(locale, "condenseTargetKindPages")}
                      </label>
                      <label className="book-details-condense-radio">
                        <input
                          type="radio"
                          name="condense-target-kind"
                          checked={targetKind === "percent"}
                          onChange={() => setTargetKind("percent")}
                        />
                        {t(locale, "condenseTargetKindPercent")}
                      </label>
                    </div>
                    {targetKind === "pages" ? (
                      <label className="book-details-condense-field">
                        <span>{t(locale, "condenseTargetPages")}</span>
                        <input
                          type="number"
                          min={1}
                          max={2000}
                          value={targetPages}
                          onChange={(e) => setTargetPages(Number(e.target.value) || 1)}
                        />
                      </label>
                    ) : (
                      <label className="book-details-condense-field">
                        <span>{t(locale, "condenseTargetPercent")}</span>
                        <input
                          type="number"
                          min={5}
                          max={95}
                          value={targetPercent}
                          onChange={(e) => setTargetPercent(Number(e.target.value) || 20)}
                        />
                      </label>
                    )}
                  </fieldset>

                  <label className="book-details-condense-field">
                    <span>{t(locale, "condenseContentKindLabel")}</span>
                    <select
                      value={contentKind}
                      disabled={condenseBusy}
                      onChange={(e) =>
                        setContentKind(e.target.value as CondenseContentKind)
                      }
                    >
                      <option value="auto">{t(locale, "condenseContentKindAuto")}</option>
                      <option value="fiction">
                        {t(locale, "condenseContentKindFiction")}
                      </option>
                      <option value="nonfiction">
                        {t(locale, "condenseContentKindNonfiction")}
                      </option>
                    </select>
                  </label>
                  <p className="book-details-section-lead muted">
                    {t(locale, "condenseContentKindHint")}
                  </p>

                  <label className="book-details-condense-field">
                    <span>{t(locale, "condenseModeLabel")}</span>
                    <select
                      value={condenseMode}
                      disabled={condenseBusy}
                      onChange={(e) => setCondenseMode(e.target.value as CondenseMode)}
                    >
                      <option value="balanced">{t(locale, "condenseModeBalanced")}</option>
                      <option value="plot_focus">{t(locale, "condenseModePlotFocus")}</option>
                      <option value="preserve_detail">
                        {t(locale, "condenseModePreserveDetail")}
                      </option>
                      <option value="core_ideas">{t(locale, "condenseModeCoreIdeas")}</option>
                    </select>
                  </label>
                </div>

                {(condenseBusy || condensePhase) && (
                  <div className="book-details-condense-progress" aria-live="polite">
                    <p className="book-details-condense-phase">
                      {condensePhase ? phaseLabel(locale, condensePhase) : null}
                    </p>
                    <Progress value={condensePct} className="book-details-progress-bar" />
                  </div>
                )}

                {condenseDone && (
                  <p className="book-details-export-note">
                    {tf(locale, "condenseDoneHint", {
                      target: String(condenseDone.targetWords),
                      result: String(condenseDone.resultWords),
                    })}
                  </p>
                )}
                {condenseError && (
                  <p className="book-details-desc-error-detail">{condenseError}</p>
                )}

                <div className="book-details-actions book-details-actions--secondary">
                  {!condenseBusy && !condenseDone && !hasCheckpoint && condensePhase !== "FAILED" && (
                    <Button
                      variant="secondary"
                      disabled={busy || exportBusy}
                      onClick={() => void startCondense(false)}
                    >
                      {t(locale, "condenseCreate")}
                    </Button>
                  )}
                  {!condenseBusy && !condenseDone && (hasCheckpoint || condensePhase === "FAILED") && (
                    <>
                      {hasCheckpoint && (
                        <Button
                          variant="secondary"
                          disabled={busy || exportBusy}
                          onClick={() => void startCondense(true)}
                        >
                          {t(locale, "condenseResume")}
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        disabled={busy || exportBusy}
                        onClick={retryCondenseFresh}
                      >
                        {t(locale, "condenseRetry")}
                      </Button>
                      <Button variant="ghost" onClick={discardCheckpoint}>
                        {t(locale, "condenseDiscardCheckpoint")}
                      </Button>
                    </>
                  )}
                  {condenseBusy && (
                    <>
                      <Button variant="secondary" onClick={pauseCondense}>
                        {t(locale, "condensePause")}
                      </Button>
                      <Button variant="ghost" onClick={cancelCondense}>
                        {t(locale, "condenseCancel")}
                      </Button>
                    </>
                  )}
                  {condenseDone && (
                    <Button
                      variant="secondary"
                      onClick={() => onOpenAbridged?.(condenseDone.bookId)}
                    >
                      {t(locale, "condenseOpen")}
                    </Button>
                  )}
                </div>
          </section>
        )}
      </div>

      {compareEntry && book.sourceBookId && (
        <CondenseCompareOverlay
          db={db}
          abridgedBook={book}
          sourceBookId={book.sourceBookId}
          entry={compareEntry}
          locale={locale}
          onClose={() => setCompareEntry(null)}
          onJumpToSource={(sourceId, chapterIndex) => {
            setCompareEntry(null);
            onOpenSourceBook?.(sourceId, chapterIndex);
          }}
        />
      )}
    </div>
  );
}
