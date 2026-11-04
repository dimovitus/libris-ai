import { useEffect, useMemo, useRef, useState } from "react";
import { createNoteId } from "@libris/core";
import type { Book, Chapter, Note, Paragraph, SpoilerMode } from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import { readCanonByBound } from "@libris/db";
import {
  buildReadingContext,
  createProviderFromSettings,
  loadAiSettings,
  type AiAction,
  type AiActionKind,
  type AiMessage,
} from "@libris/ai";
import { IconButton } from "@libris/ui";
import type { AiSeed } from "./AiPanel";
import {
  ensureChapterParagraphs,
  immersionAuthors,
  loadPriorDigest,
} from "../lib/bookImmersion";
import {
  isSpoilerSafe,
  loadSpoilerMode,
  saveSpoilerMode,
  spoilerModeFromSafe,
} from "../lib/spoilerPrefs";
import { formatAiNoteBody } from "../lib/aiNotes";
import { loadLocale, t } from "../lib/locale";
import { isClassicUiChrome } from "../lib/uiChrome";
import { IconCheck, IconClose, IconExpand, IconNote, IconSend, IconSpark } from "./shellIcons";

interface AiPopoverProps {
  db: LibrisDatabase;
  book: Book;
  chapter: Chapter;
  chapterCount: number;
  chapters: Chapter[];
  percent: number;
  paragraphs: Paragraph[];
  notes: Note[];
  selection: string;
  focusParagraphId?: string;
  seed: AiSeed;
  anchor?: { x: number; y: number };
  /** Classic ICE chrome (paper panel). Default matches modern shell. */
  chrome?: "classic" | "modern";
  onClose: () => void;
  onOpenFullPanel: () => void;
  onNotesChanged?: () => void;
}

const TITLES: Record<AiActionKind, "explain" | "translate" | "summarize" | "ask"> = {
  explain: "explain",
  translate: "translate",
  summarize: "summarize",
  ask: "ask",
};

function seedToAction(seed: AiSeed, spoilerSafe: boolean): AiAction {
  if (seed.kind === "ask") {
    return {
      kind: "ask",
      question:
        seed.prompt?.trim() ||
        "Talk to me about this book from where I am. What matters on these pages, and what should I feel or notice?",
    };
  }
  if (seed.kind === "translate") {
    return { kind: "translate", mode: "natural", explain: false };
  }
  if (seed.kind === "summarize") {
    return {
      kind: "summarize",
      level: "chapter",
      style: "tldr",
      noSpoilers: spoilerSafe,
    };
  }
  return { kind: "explain" };
}

function renderAiMarkdown(text: string) {
  const blocks = text.replace(/\r\n/g, "\n").split(/\n{2,}/);
  return blocks.map((block, bi) => {
    const lines = block.split("\n");
    const listLike = lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l) || !l.trim());
    if (listLike && lines.some((l) => l.trim())) {
      return (
        <ul key={bi} className="ai-pop-list">
          {lines
            .filter((l) => l.trim())
            .map((l, li) => (
              <li key={li}>{inlineFormat(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ""))}</li>
            ))}
        </ul>
      );
    }
    return (
      <p key={bi} className="ai-pop-p">
        {lines.map((line, li) => (
          <span key={li}>
            {li > 0 && <br />}
            {inlineFormat(line)}
          </span>
        ))}
      </p>
    );
  });
}

function inlineFormat(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    return <span key={i}>{part}</span>;
  });
}

export function AiPopover({
  db,
  book,
  chapter,
  chapterCount,
  chapters,
  percent,
  paragraphs,
  notes,
  selection,
  focusParagraphId,
  seed,
  chrome = "modern",
  onClose,
  onOpenFullPanel,
  onNotesChanged,
}: AiPopoverProps) {
  const locale = loadLocale();
  const [busy, setBusy] = useState(false);
  const [absorbing, setAbsorbing] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [followUp, setFollowUp] = useState("");
  const [history, setHistory] = useState<AiMessage[]>([]);
  const [chapterParas, setChapterParas] = useState(paragraphs);
  const [outline, setOutline] = useState<string[]>([]);
  const [priorDigest, setPriorDigest] = useState("");
  const [knownCast, setKnownCast] = useState<Array<{ name: string; aliases: string[] }>>([]);
  const [knownCanon, setKnownCanon] = useState<
    Array<{ text: string; chapterIndex: number; spoiler: boolean }>
  >([]);
  const [knownTimeline, setKnownTimeline] = useState<
    Array<{ summary: string; chapterIndex: number }>
  >([]);
  const [spoilerMode, setSpoilerMode] = useState<SpoilerMode>(() => loadSpoilerMode());
  const [noteSaved, setNoteSaved] = useState(false);
  const [noteSaving, setNoteSaving] = useState(false);
  const [notePreview, setNotePreview] = useState<string | null>(null);
  const [notePreviewOpen, setNotePreviewOpen] = useState(false);
  const spoilerSafe = isSpoilerSafe(spoilerMode);
  const ranRef = useRef(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);

  function clampPosition(x: number, y: number) {
    const rect = popoverRef.current?.getBoundingClientRect();
    return {
      x: Math.max(8, Math.min(x, window.innerWidth - (rect?.width ?? 380) - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - (rect?.height ?? 560) - 8)),
    };
  }

  useEffect(() => {
    const keepVisible = () => setPosition((current) => {
      if (!current) return current;
      const next = clampPosition(current.x, current.y);
      return next.x === current.x && next.y === current.y ? current : next;
    });
    window.addEventListener("resize", keepVisible);
    const observer = new ResizeObserver(keepVisible);
    if (popoverRef.current) observer.observe(popoverRef.current);
    return () => {
      window.removeEventListener("resize", keepVisible);
      observer.disconnect();
    };
  }, []);

  const lastAssistantContent = useMemo(() => {
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i]?.role === "assistant") return history[i].content;
    }
    return null;
  }, [history]);

  useEffect(() => {
    setNoteSaved(false);
    setNotePreview(null);
    setNotePreviewOpen(false);
  }, [lastAssistantContent]);

  useEffect(() => {
    saveSpoilerMode(spoilerMode);
  }, [spoilerMode]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setAbsorbing(true);
      try {
        const absorbThrough = spoilerSafe
          ? chapter.index
          : Math.max(0, chapters.length - 1);
        const [fullParas, digest, castRows, continuity] = await Promise.all([
          ensureChapterParagraphs(db, chapter.id, paragraphs),
          loadPriorDigest(db, chapters, absorbThrough),
          db.listCharacters(book.id, {
            maxFirstSeenChapter: absorbThrough,
            confirmedOnly: true,
          }),
          readCanonByBound(db, {
            bookId: book.id,
            spoilerMode,
            chapterIndex: chapter.index,
            chapterCount: chapters.length,
            confirmedOnly: true,
          }),
        ]);
        if (cancelled) return;
        setChapterParas(fullParas);
        setOutline(digest.outline);
        setPriorDigest(digest.priorDigest);
        setKnownCast(
          castRows.map((c) => ({ name: c.name, aliases: c.aliases })).slice(0, 40),
        );
        setKnownCanon(
          continuity.facts
            .map((f) => ({
              text: f.text,
              chapterIndex: f.chapterIndex,
              spoiler: f.spoiler,
            }))
            .slice(0, 24),
        );
        setKnownTimeline(
          continuity.events
            .map((e) => ({ summary: e.summary, chapterIndex: e.chapterIndex }))
            .slice(0, 24),
        );
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
        }
      } finally {
        if (!cancelled) setAbsorbing(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [db, book.id, chapter.id, chapter.index, chapters, paragraphs, spoilerSafe, spoilerMode]);

  const context = useMemo(
    () =>
      buildReadingContext({
        bookId: book.id,
        bookTitle: book.title,
        authors: immersionAuthors(book),
        description: book.description,
        chapterId: chapter.id,
        chapterIndex: chapter.index,
        chapterTitle: chapter.title,
        chapterCount,
        percent,
        selection,
        paragraphs: chapterParas,
        focusParagraphId,
        notes,
        spoilerMode,
        preferredLanguage: loadLocale(),
        chapterOutline: outline,
        priorDigest,
        knownCast,
        knownCanon,
        knownTimeline,
      }),
    [
      book,
      chapter,
      chapterCount,
      percent,
      selection,
      chapterParas,
      focusParagraphId,
      notes,
      spoilerMode,
      outline,
      priorDigest,
      knownCast,
      knownCanon,
      knownTimeline,
    ],
  );

  const run = async (action: AiAction, prior: AiMessage[]) => {
    setBusy(true);
    setError(null);
    try {
      const provider = createProviderFromSettings(loadAiSettings());
      const res = await provider.chat({
        action,
        context,
        history: prior,
      });
      const shownUser =
        action.kind === "ask" && prior.length > 0
          ? ([{ role: "user" as const, content: action.question }] as AiMessage[])
          : [];
      setHistory([...prior, ...shownUser, { role: "assistant", content: res.content }]);
      requestAnimationFrame(() => {
        bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: "smooth" });
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (absorbing || ranRef.current) return;
    ranRef.current = true;
    void run(seedToAction(seed, spoilerSafe), []);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once after book is absorbed
  }, [absorbing]);

  const sendFollowUp = () => {
    const q = followUp.trim();
    if (!q || busy || absorbing) return;
    setFollowUp("");
    setNoteSaved(false);
    const prior = history;
    setHistory([...prior, { role: "user", content: q }]);
    void (async () => {
      setBusy(true);
      setError(null);
      try {
        const provider = createProviderFromSettings(loadAiSettings());
        const res = await provider.chat({
          action: { kind: "ask", question: q },
          context,
          history: prior,
        });
        setHistory([...prior, { role: "user", content: q }, { role: "assistant", content: res.content }]);
        requestAnimationFrame(() => {
          bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: "smooth" });
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    })();
  };

  const saveLastAnswer = async () => {
    const last = [...history].reverse().find((m) => m.role === "assistant");
    if (!last || noteSaved || noteSaving) return;
    const lastUser = [...history].reverse().find((m) => m.role === "user");
    const kind: AiActionKind = seed.kind;
    const formatted = formatAiNoteBody(locale, kind, last.content, lastUser?.content);
    setNoteSaving(true);
    try {
      const now = Date.now();
      await db.addNote({
        id: createNoteId(),
        bookId: book.id,
        chapterId: chapter.id,
        paragraphId: focusParagraphId,
        quote: selection.slice(0, 280) || undefined,
        body: formatted,
        createdAt: now,
        updatedAt: now,
      });
      setNoteSaved(true);
      setNotePreview(formatted);
      onNotesChanged?.();
    } finally {
      setNoteSaving(false);
    }
  };

  const selPreview =
    selection.length > 48 ? `${selection.slice(0, 48).trim()}…` : selection;
  const chapterLabel =
    chapter.title.length > 22 ? `${chapter.title.slice(0, 22)}…` : chapter.title;
  const classicChrome = chrome === "classic" || isClassicUiChrome();

  return (
    <div
      className={`ai-popover libris-panel${classicChrome ? " ai-popover--classic" : ""}`}
      ref={popoverRef}
      style={position ? {
        position: "fixed", left: position.x, top: position.y,
        right: "auto", bottom: "auto", transform: "none", animation: "none",
      } : undefined}
      role="dialog"
      aria-label={t(locale, TITLES[seed.kind])}
    >
      <header
        className="ai-popover-header"
        onPointerDown={(event) => {
          if (event.button !== 0 || (event.target as Element).closest("button")) return;
          const rect = popoverRef.current?.getBoundingClientRect();
          if (!rect) return;
          event.preventDefault();
          dragRef.current = { id: event.pointerId, x: event.clientX - rect.left, y: event.clientY - rect.top };
          event.currentTarget.setPointerCapture(event.pointerId);
          setPosition(clampPosition(rect.left, rect.top));
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag || drag.id !== event.pointerId) return;
          setPosition(clampPosition(event.clientX - drag.x, event.clientY - drag.y));
        }}
        onPointerUp={(event) => {
          if (dragRef.current?.id !== event.pointerId) return;
          dragRef.current = null;
          event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onPointerCancel={() => { dragRef.current = null; }}
        onLostPointerCapture={() => { dragRef.current = null; }}
      >
        <div className="ai-popover-title">
          <span className="ai-popover-mark" aria-hidden>
            <IconSpark size={12} />
          </span>
          <h2>{t(locale, TITLES[seed.kind])}</h2>
        </div>
        <div className="ai-popover-header-actions">
          <IconButton
            title={t(locale, "openFullAi")}
            aria-label={t(locale, "openFullAi")}
            onClick={onOpenFullPanel}
          >
            <IconExpand />
          </IconButton>
          <IconButton title={t(locale, "close")} aria-label={t(locale, "close")} onClick={onClose}>
            <IconClose />
          </IconButton>
        </div>
      </header>

      <div className="ai-popover-chips">
        {selection && (
          <span className="ai-popover-chip ai-popover-chip--sel" title={selection}>
            {t(locale, "selected")}
          </span>
        )}
        <span className="ai-popover-chip" title={book.title}>
          {book.title.length > 28 ? `${book.title.slice(0, 28)}…` : book.title}
        </span>
        <span className="ai-popover-chip" title={chapter.title}>
          {chapterLabel}
        </span>
        <div
          className="ai-popover-spoiler"
          role="radiogroup"
          aria-label={t(locale, "spoilerAria")}
          title={
            spoilerSafe ? t(locale, "spoilerSafeHint") : t(locale, "spoilerFullHint")
          }
        >
          <span className="ai-popover-spoiler-label">{t(locale, "spoilersLabel")}</span>
          <button
            type="button"
            role="radio"
            aria-checked={spoilerSafe}
            className={spoilerSafe ? "active" : ""}
            disabled={busy || absorbing}
            onClick={() => setSpoilerMode(spoilerModeFromSafe(true))}
          >
            {t(locale, "spoilerSafe")}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={!spoilerSafe}
            className={!spoilerSafe ? "active" : ""}
            disabled={busy || absorbing}
            onClick={() => setSpoilerMode(spoilerModeFromSafe(false))}
          >
            {t(locale, "spoilerOff")}
          </button>
        </div>
      </div>
      {selection && <p className="ai-popover-sel-quote">“{selPreview}”</p>}

      <div className="ai-popover-body" ref={bodyRef}>
        <p className="ai-popover-ai-label">
          {absorbing
            ? spoilerSafe
              ? t(locale, "popoverAbsorbingSafe")
              : t(locale, "popoverAbsorbingFull")
            : spoilerSafe
              ? t(locale, "popoverInBookSafe")
              : t(locale, "popoverInBookSpoilers")}
        </p>
        {(busy || absorbing) && history.length === 0 && (
          <p className="ai-popover-busy">
            {absorbing ? t(locale, "popoverReadingChapters") : t(locale, "popoverThinking")}
          </p>
        )}
        {error && <p className="ai-popover-error">{error}</p>}
        {history.map((m, i) =>
          m.role === "user" ? (
            <p key={i} className="ai-popover-user">
              {m.content}
            </p>
          ) : m.role === "assistant" ? (
            <div key={i} className="ai-popover-msg">
              {renderAiMarkdown(m.content)}
            </div>
          ) : null,
        )}
        {busy && history.length > 0 && (
          <p className="ai-popover-busy">{t(locale, "popoverThinking")}</p>
        )}
      </div>

      {history.some((m) => m.role === "assistant") && (
        <div className="ai-popover-note-block">
          <div className="ai-popover-note-row">
            <button
              type="button"
              className={`ai-popover-save-note${noteSaved ? " is-saved" : ""}${noteSaving ? " is-saving" : ""}`}
              disabled={noteSaved || noteSaving || busy}
              onClick={() => void saveLastAnswer()}
              aria-pressed={noteSaved}
            >
              <span className="ai-popover-save-icon" aria-hidden>
                {noteSaved ? <IconCheck size={13} /> : <IconNote size={13} />}
              </span>
              <span>
                {noteSaved
                  ? t(locale, "noteSaved")
                  : noteSaving
                    ? "…"
                    : t(locale, "saveNote")}
              </span>
            </button>
            {noteSaved && notePreview && (
              <button
                type="button"
                className="ai-popover-view-note"
                onClick={() => setNotePreviewOpen((v) => !v)}
                aria-expanded={notePreviewOpen}
              >
                {notePreviewOpen ? t(locale, "hideNote") : t(locale, "viewNote")}
              </button>
            )}
          </div>
          {noteSaved && notePreviewOpen && notePreview && (
            <div className="ai-popover-note-preview" role="status">
              <p className="ai-popover-note-hint">{t(locale, "noteSavedHint")}</p>
              <pre className="ai-popover-note-body">{notePreview}</pre>
            </div>
          )}
        </div>
      )}

      <div className="ai-popover-compose">
        <input
          type="text"
          placeholder={t(locale, "popoverFollowUp")}
          value={followUp}
          disabled={busy || absorbing}
          onChange={(e) => setFollowUp(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              sendFollowUp();
            }
          }}
        />
        <button
          type="button"
          className="ai-popover-send"
          disabled={busy || absorbing || !followUp.trim()}
          aria-label={t(locale, "send")}
          onClick={sendFollowUp}
        >
          <IconSend />
        </button>
      </div>
    </div>
  );
}
