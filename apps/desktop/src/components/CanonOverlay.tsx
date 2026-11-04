import { useCallback, useEffect, useId, useMemo, useState } from "react";
import type { Book, CanonFact, Chapter, SpoilerMode, TimelineEvent } from "@libris/core";
import { createCanonFactId, createTimelineEventId } from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import { Button } from "@libris/ui";
import { SpoilerControl } from "./ai-panel/SpoilerControl";
import {
  canonSpoilerBound,
  loadCanonLists,
  mergeCanonFactProposals,
  mergeTimelineProposals,
  proposeCanonFromBook,
} from "../lib/canon";
import { loadSpoilerMode, saveSpoilerMode } from "../lib/spoilerPrefs";
import { t, tf, type AppLocale } from "../lib/locale";

interface CanonOverlayProps {
  locale: AppLocale;
  open: boolean;
  db: LibrisDatabase;
  book: Book;
  chapters: Chapter[];
  chapterIndex: number;
  onClose: () => void;
}

type Tab = "facts" | "timeline";
type View =
  | { kind: "list" }
  | { kind: "edit-fact"; draft: CanonFact; isNew: boolean }
  | { kind: "edit-event"; draft: TimelineEvent; isNew: boolean };

export function CanonOverlay({
  locale,
  open,
  db,
  book,
  chapters,
  chapterIndex,
  onClose,
}: CanonOverlayProps) {
  const titleId = useId();
  const [spoilerMode, setSpoilerMode] = useState<SpoilerMode>(() => loadSpoilerMode());
  const [tab, setTab] = useState<Tab>("facts");
  const [facts, setFacts] = useState<CanonFact[]>([]);
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [view, setView] = useState<View>({ kind: "list" });
  const [busy, setBusy] = useState(false);
  const [busyText, setBusyText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const maxChapter = useMemo(
    () => canonSpoilerBound(spoilerMode, chapterIndex, chapters.length),
    [spoilerMode, chapterIndex, chapters.length],
  );

  const reload = useCallback(async () => {
    const { facts: f, events: e } = await loadCanonLists(
      db,
      book.id,
      spoilerMode,
      chapterIndex,
      chapters.length,
    );
    setFacts(f);
    setEvents(e);
  }, [db, book.id, spoilerMode, chapterIndex, chapters.length]);

  useEffect(() => {
    if (!open) return;
    setView({ kind: "list" });
    setError(null);
    void reload().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [open, reload]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (view.kind !== "list") {
          setView({ kind: "list" });
          return;
        }
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, view.kind]);

  const onSpoilerChange = (mode: SpoilerMode) => {
    setSpoilerMode(mode);
    saveSpoilerMode(mode);
  };

  const extract = async () => {
    setBusy(true);
    setBusyText(t(locale, "canonExtracting"));
    setError(null);
    try {
      const { facts: fp, events: ep } = await proposeCanonFromBook(
        db,
        book,
        chapters,
        spoilerMode,
        chapterIndex,
        locale,
      );
      await mergeCanonFactProposals(db, book.id, fp);
      await mergeTimelineProposals(db, book.id, ep);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setBusyText("");
    }
  };

  const confirmFact = async (fact: CanonFact) => {
    const updated = { ...fact, confirmed: true, updatedAt: Date.now() };
    await db.upsertCanonFact(updated);
    await reload();
  };

  const confirmEvent = async (event: TimelineEvent) => {
    const updated = { ...event, confirmed: true, updatedAt: Date.now() };
    await db.upsertTimelineEvent(updated);
    await reload();
  };

  const saveFact = async (draft: CanonFact) => {
    const text = draft.text.trim();
    if (!text) {
      setError(t(locale, "canonTextRequired"));
      return;
    }
    await db.upsertCanonFact({ ...draft, text, updatedAt: Date.now() });
    await reload();
    setView({ kind: "list" });
  };

  const saveEvent = async (draft: TimelineEvent) => {
    const summary = draft.summary.trim();
    if (!summary) {
      setError(t(locale, "canonTextRequired"));
      return;
    }
    await db.upsertTimelineEvent({ ...draft, summary, updatedAt: Date.now() });
    await reload();
    setView({ kind: "list" });
  };

  const removeFact = async (id: string) => {
    await db.deleteCanonFact(id);
    await reload();
    setView({ kind: "list" });
  };

  const removeEvent = async (id: string) => {
    await db.deleteTimelineEvent(id);
    await reload();
    setView({ kind: "list" });
  };

  if (!open) return null;

  const spoilerLabel =
    maxChapter == null
      ? t(locale, "searchSpoilerFull")
      : tf(locale, "searchSpoilerBound", { n: maxChapter + 1 });

  const chapterCount = Math.max(1, chapters.length);

  return (
    <div className="chars-overlay" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <button
        type="button"
        className="chars-overlay-backdrop"
        aria-label={t(locale, "close")}
        onClick={onClose}
      />
      <div className="chars-panel">
        <header className="chars-panel-head">
          <div>
            <h2 id={titleId}>{t(locale, "canon")}</h2>
            <p className="chars-spoiler-hint">{spoilerLabel}</p>
          </div>
          <button type="button" className="chars-close" onClick={onClose} aria-label={t(locale, "close")}>
            ×
          </button>
        </header>

        <div className="chars-spoiler-row">
          <SpoilerControl locale={locale} value={spoilerMode} onChange={onSpoilerChange} />
        </div>

        {error && (
          <p className="chars-error" role="alert">
            {error}
          </p>
        )}
        {busy && <p className="chars-busy">{busyText || t(locale, "busyThink")}</p>}

        {view.kind === "list" && (
          <div className="chars-body">
            <div className="canon-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "facts"}
                className={`canon-tab${tab === "facts" ? " canon-tab--active" : ""}`}
                onClick={() => setTab("facts")}
              >
                {t(locale, "canonFacts")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "timeline"}
                className={`canon-tab${tab === "timeline" ? " canon-tab--active" : ""}`}
                onClick={() => setTab("timeline")}
              >
                {t(locale, "canonTimeline")}
              </button>
            </div>

            <div className="chars-toolbar">
              <Button variant="ghost" disabled={busy} onClick={() => void extract()}>
                {t(locale, "canonExtract")}
              </Button>
              {tab === "facts" ? (
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    setView({
                      kind: "edit-fact",
                      isNew: true,
                      draft: {
                        id: createCanonFactId(),
                        bookId: book.id,
                        chapterIndex,
                        text: "",
                        spoiler: false,
                        confirmed: true,
                        createdAt: Date.now(),
                        updatedAt: Date.now(),
                      },
                    })
                  }
                >
                  {t(locale, "canonAddFact")}
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    setView({
                      kind: "edit-event",
                      isNew: true,
                      draft: {
                        id: createTimelineEventId(),
                        bookId: book.id,
                        chapterIndex,
                        summary: "",
                        sortOrder: events.length,
                        confirmed: true,
                        createdAt: Date.now(),
                        updatedAt: Date.now(),
                      },
                    })
                  }
                >
                  {t(locale, "canonAddEvent")}
                </Button>
              )}
            </div>

            {tab === "facts" &&
              (facts.length === 0 ? (
                <p className="chars-empty">{t(locale, "canonFactsEmpty")}</p>
              ) : (
                <ul className="chars-list">
                  {facts.map((f) => (
                    <li key={f.id}>
                      <div className="canon-row">
                        <button
                          type="button"
                          className="chars-row"
                          onClick={() =>
                            setView({ kind: "edit-fact", draft: f, isNew: false })
                          }
                        >
                          <span className="chars-row-name">
                            {f.text}
                            {!f.confirmed && (
                              <span className="chars-badge">{t(locale, "charsProposed")}</span>
                            )}
                            {f.spoiler && (
                              <span className="chars-badge canon-badge-secret">
                                {t(locale, "canonSecret")}
                              </span>
                            )}
                          </span>
                          <span className="chars-row-meta">
                            {tf(locale, "charsFirstSeen", { n: f.chapterIndex + 1 })}
                          </span>
                        </button>
                        {!f.confirmed && (
                          <Button variant="ghost" onClick={() => void confirmFact(f)}>
                            {t(locale, "charsConfirm")}
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              ))}

            {tab === "timeline" &&
              (events.length === 0 ? (
                <p className="chars-empty">{t(locale, "canonTimelineEmpty")}</p>
              ) : (
                <ul className="chars-list canon-timeline">
                  {events.map((ev) => (
                    <li key={ev.id}>
                      <div className="canon-row">
                        <button
                          type="button"
                          className="chars-row"
                          onClick={() =>
                            setView({ kind: "edit-event", draft: ev, isNew: false })
                          }
                        >
                          <span className="chars-row-name">
                            {ev.summary}
                            {!ev.confirmed && (
                              <span className="chars-badge">{t(locale, "charsProposed")}</span>
                            )}
                          </span>
                          <span className="chars-row-meta">
                            {tf(locale, "charsFirstSeen", { n: ev.chapterIndex + 1 })}
                          </span>
                        </button>
                        {!ev.confirmed && (
                          <Button variant="ghost" onClick={() => void confirmEvent(ev)}>
                            {t(locale, "charsConfirm")}
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              ))}
          </div>
        )}

        {view.kind === "edit-fact" && (
          <FactEditForm
            locale={locale}
            draft={view.draft}
            chapterCount={chapterCount}
            onCancel={() => setView({ kind: "list" })}
            onChange={(draft) => setView({ kind: "edit-fact", draft, isNew: view.isNew })}
            onSave={() => void saveFact(view.draft)}
            onDelete={view.isNew ? undefined : () => void removeFact(view.draft.id)}
          />
        )}

        {view.kind === "edit-event" && (
          <EventEditForm
            locale={locale}
            draft={view.draft}
            chapterCount={chapterCount}
            onCancel={() => setView({ kind: "list" })}
            onChange={(draft) => setView({ kind: "edit-event", draft, isNew: view.isNew })}
            onSave={() => void saveEvent(view.draft)}
            onDelete={view.isNew ? undefined : () => void removeEvent(view.draft.id)}
          />
        )}
      </div>
    </div>
  );
}

function FactEditForm({
  locale,
  draft,
  chapterCount,
  onChange,
  onCancel,
  onSave,
  onDelete,
}: {
  locale: AppLocale;
  draft: CanonFact;
  chapterCount: number;
  onChange: (f: CanonFact) => void;
  onCancel: () => void;
  onSave: () => void;
  onDelete?: () => void;
}) {
  return (
    <div className="chars-body chars-edit">
      <button type="button" className="chars-back" onClick={onCancel}>
        ← {t(locale, "canonBack")}
      </button>
      <label className="chars-field">
        <span>{t(locale, "canonFactText")}</span>
        <textarea
          value={draft.text}
          rows={4}
          onChange={(e) => onChange({ ...draft, text: e.target.value })}
          autoFocus
        />
      </label>
      <label className="chars-field">
        <span>{t(locale, "canonChapterLabel")}</span>
        <input
          type="number"
          min={1}
          max={chapterCount}
          value={draft.chapterIndex + 1}
          onChange={(e) => {
            const n = Number(e.target.value);
            const idx = Number.isFinite(n)
              ? Math.max(0, Math.min(chapterCount - 1, Math.floor(n) - 1))
              : 0;
            onChange({ ...draft, chapterIndex: idx });
          }}
        />
      </label>
      <label className="chars-check">
        <input
          type="checkbox"
          checked={draft.spoiler}
          onChange={(e) => onChange({ ...draft, spoiler: e.target.checked })}
        />
        <span>{t(locale, "canonSecret")}</span>
      </label>
      <label className="chars-check">
        <input
          type="checkbox"
          checked={draft.confirmed}
          onChange={(e) => onChange({ ...draft, confirmed: e.target.checked })}
        />
        <span>{t(locale, "charsConfirmed")}</span>
      </label>
      <div className="chars-toolbar">
        <Button onClick={onSave}>{t(locale, "charsSave")}</Button>
        {onDelete && (
          <Button variant="ghost" onClick={onDelete}>
            {t(locale, "charsDelete")}
          </Button>
        )}
      </div>
    </div>
  );
}

function EventEditForm({
  locale,
  draft,
  chapterCount,
  onChange,
  onCancel,
  onSave,
  onDelete,
}: {
  locale: AppLocale;
  draft: TimelineEvent;
  chapterCount: number;
  onChange: (e: TimelineEvent) => void;
  onCancel: () => void;
  onSave: () => void;
  onDelete?: () => void;
}) {
  return (
    <div className="chars-body chars-edit">
      <button type="button" className="chars-back" onClick={onCancel}>
        ← {t(locale, "canonBack")}
      </button>
      <label className="chars-field">
        <span>{t(locale, "canonEventSummary")}</span>
        <textarea
          value={draft.summary}
          rows={3}
          onChange={(e) => onChange({ ...draft, summary: e.target.value })}
          autoFocus
        />
      </label>
      <label className="chars-field">
        <span>{t(locale, "canonChapterLabel")}</span>
        <input
          type="number"
          min={1}
          max={chapterCount}
          value={draft.chapterIndex + 1}
          onChange={(e) => {
            const n = Number(e.target.value);
            const idx = Number.isFinite(n)
              ? Math.max(0, Math.min(chapterCount - 1, Math.floor(n) - 1))
              : 0;
            onChange({ ...draft, chapterIndex: idx });
          }}
        />
      </label>
      <label className="chars-check">
        <input
          type="checkbox"
          checked={draft.confirmed}
          onChange={(e) => onChange({ ...draft, confirmed: e.target.checked })}
        />
        <span>{t(locale, "charsConfirmed")}</span>
      </label>
      <div className="chars-toolbar">
        <Button onClick={onSave}>{t(locale, "charsSave")}</Button>
        {onDelete && (
          <Button variant="ghost" onClick={onDelete}>
            {t(locale, "charsDelete")}
          </Button>
        )}
      </div>
    </div>
  );
}
