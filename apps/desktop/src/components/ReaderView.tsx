import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from "react";
import type { Book, Chapter, Highlight, Note, Paragraph, VisualBible } from "@libris/core";
import {
  createBookmarkId,
  createHighlightId,
  createNoteId,
} from "@libris/core";
import type { LibrisDatabase, BookSearchHit } from "@libris/db";
import { IceReaderView } from "./IceReaderView";
import { SpeedReader } from "./SpeedReader";
import { createSerializedWriter } from "../lib/serializedWriter";
import { computeBookPercent, scrollFracFromBookPercent } from "@libris/reader";
import { Button, IconButton } from "@libris/ui";
import { IconReaderTools, IconReaderFocus, IconReaderBookmark } from "./shellIcons";
import { loadLocale, t, tf } from "../lib/locale";
import { loadSpoilerMode } from "../lib/spoilerPrefs";
import { setAppFullscreen, subscribeAppFullscreen } from "../lib/windowFullscreen";
import {
  buildFootnoteIndex,
  inferFootnotesFromChapters,
  splitFootnoteRefs,
} from "../lib/footnotes";
import { AiPanel, type AiSeed } from "./AiPanel";
import { AiPopover } from "./AiPopover";
import { CharactersOverlay } from "./CharactersOverlay";
import { CanonOverlay } from "./CanonOverlay";
import { VisualBibleOverlay } from "./VisualBibleOverlay";
import { CommandPalette, type CommandItem } from "./CommandPalette";
import { SearchOverlay, useDebouncedValue } from "./SearchOverlay";
import { ReaderContextMenu, type ReaderContextMenuItem } from "./ReaderContextMenu";
import { ReaderTtsBar } from "./ReaderTtsBar";
import { ReaderAutoScrollBar } from "./ReaderAutoScrollBar";
import { WebToolOverlay, type WebToolOverlayState } from "./WebToolOverlay";
import {
  LocalTranslatePopover,
  type LocalTranslatePopoverState,
} from "./LocalTranslatePopover";
import type { BookFootnote } from "@libris/core";
import {
  generateChapterIllustration,
  generateSceneFromSelection,
  illustrationsForChapter,
  loadVisualBible,
} from "../lib/visual";
import { ILLUSTRATIONS_UI_ENABLED } from "../lib/featureFlags";
import {
  emptyTypographyOverrides,
  loadReadingTypographyPrefs,
  READING_TYPOGRAPHY_PROFILES,
  saveReadingTypographyPrefs,
  typographyOverrideStyle,
  type ReadingTypographyOverrides,
  type ReadingTypographyProfileId,
} from "../lib/readingTypography";
import {
  clampReaderWidthFrac,
  isReaderWidthFull,
  loadReaderWidthFrac,
  readerWidthCssVars,
  saveReaderWidthFrac,
} from "../lib/readerWidth";
import { ReaderTypographyControls } from "./ReaderTypographyControls";
import {
  bumpAutoScrollSpeed,
  loadAutoScrollPrefs,
  prefersReducedMotion,
  saveAutoScrollPrefs,
  type AutoScrollState,
} from "../lib/autoScroll";
import {
  ChapterTtsSession,
  isTtsSupported,
  loadTtsPrefs,
  saveTtsPrefs,
  type TtsPlaybackState,
} from "../lib/tts";
import {
  buildWebTranslateUrl,
  closeLibrisWebWindows,
  googleSearchUrl,
  isLibrisWebToolOpen,
  sanitizeWebQuery,
} from "../lib/webTools";
import { closeAllDockedWebviews } from "../lib/dockedWebview";

export interface ReaderJumpTarget {
  chapterIndex: number;
  paragraphId?: string | null;
}

export interface ReaderViewProps {
  db: LibrisDatabase;
  book: Book;
  onBack: () => void | Promise<void>;
  readerPaper: string;
  onReaderPaperChange: (paper: string) => void;
  readerFlow: "paginated" | "scroll";
  onReaderFlowChange: (flow: "paginated" | "scroll") => void;
  initialJump?: ReaderJumpTarget | null;
  onJumpConsumed?: () => void;
}

interface SelectionState {
  text: string;
  paragraphId: string;
  startOffset: number;
  endOffset: number;
  x: number;
  y: number;
}

interface ContextMenuState {
  x: number;
  y: number;
  mode: "selection" | "empty";
  /** Paragraph under cursor when opening without a text selection. */
  paragraphId?: string;
}

function elementFromNode(node: Node | null): Element | null {
  if (!node) return null;
  return node.nodeType === Node.ELEMENT_NODE
    ? (node as Element)
    : node.parentElement;
}

/** Live window selection inside the reader body (any nonempty range). */
function readSelectionInBody(body: HTMLElement | null): SelectionState | null {
  if (!body) return null;
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const text = sel.toString().trim();
  if (!text) return null;

  const range = sel.getRangeAt(0);
  const startEl = elementFromNode(range.startContainer);
  const endEl = elementFromNode(range.endContainer);
  if (!startEl || !endEl || !body.contains(startEl) || !body.contains(endEl)) {
    return null;
  }

  // Resolve paragraph from the *start* of the range — commonAncestor can be the
  // article when the selection spans paragraphs, which used to force empty menu.
  const paraEl = startEl.closest("[data-paragraph-id]") as HTMLElement | null;
  const paragraphId = paraEl?.dataset.paragraphId ?? "selection";
  const full = paraEl?.textContent ?? "";
  const startOffset = paraEl ? Math.max(0, full.indexOf(text)) : 0;
  const endOffset = startOffset + text.length;
  const rect = range.getBoundingClientRect();
  const bodyRect = body.getBoundingClientRect();
  const x = rect.left + rect.width / 2 - bodyRect.left;
  const y = rect.top - bodyRect.top + body.scrollTop - 8;

  return {
    text,
    paragraphId,
    startOffset: startOffset >= 0 ? startOffset : 0,
    endOffset: endOffset >= 0 ? endOffset : text.length,
    x,
    y,
  };
}

const PAPER_OPTIONS: Array<{
  id: string;
  labelKey:
    | "paperWarm"
    | "paperWhite"
    | "paperCream"
    | "paperGray"
    | "paperSepia"
    | "paperDark"
    | "paperOled";
}> = [
  { id: "paper", labelKey: "paperWarm" },
  { id: "white", labelKey: "paperWhite" },
  { id: "cream", labelKey: "paperCream" },
  { id: "gray", labelKey: "paperGray" },
  { id: "sepia", labelKey: "paperSepia" },
  { id: "dark", labelKey: "paperDark" },
  { id: "oled", labelKey: "paperOled" },
];

type ReaderFlow = "paginated" | "scroll";
type LineHeight = "tight" | "comfort" | "loose";

const FONT_MIN = 0.8;
const FONT_MAX = 2.2;
const FONT_STEP = 0.1;
const FONT_DEFAULT = 1;
const WHEEL_PAGE_MS = 320;
/** Throttle Ctrl/Cmd+wheel font steps so trackpads don't race through the range. */
const FONT_WHEEL_MS = 80;
const PROGRESS_DEBOUNCE_MS = 400;
const CHROME_PEEK_MS = 2400;
const AUTO_SCROLL_CHAPTER_MS = 700;

const FLOW_OPTIONS: Array<{ id: ReaderFlow; labelKey: "flowPaginated" | "flowScroll" }> = [
  { id: "paginated", labelKey: "flowPaginated" },
  { id: "scroll", labelKey: "flowScroll" },
];

const LINE_OPTIONS: Array<{ id: LineHeight; labelKey: "lineTight" | "lineComfort" | "lineLoose" }> = [
  { id: "tight", labelKey: "lineTight" },
  { id: "comfort", labelKey: "lineComfort" },
  { id: "loose", labelKey: "lineLoose" },
];

function loadLineHeight(): LineHeight {
  const raw = localStorage.getItem("libris.lineHeight");
  if (raw === "tight" || raw === "comfort" || raw === "loose") return raw;
  return "comfort";
}

function clampFontScale(value: number): number {
  return Math.min(FONT_MAX, Math.max(FONT_MIN, +value.toFixed(2)));
}

const FONT_SCALE_KEY = "libris.fontScale";

function loadFontScale(): number {
  const raw = localStorage.getItem(FONT_SCALE_KEY);
  if (raw == null) return FONT_DEFAULT;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return FONT_DEFAULT;
  return clampFontScale(parsed);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
}

/** First paragraph near the top of the viewport — used for resume. */
function topVisibleParagraphId(container: HTMLElement): string | undefined {
  const nodes = container.querySelectorAll<HTMLElement>("[data-paragraph-id]");
  if (!nodes.length) return undefined;
  const cRect = container.getBoundingClientRect();
  const targetY = cRect.top + Math.min(96, container.clientHeight * 0.2);
  let best: HTMLElement | null = null;
  for (const node of nodes) {
    const rect = node.getBoundingClientRect();
    if (rect.bottom < cRect.top + 4) continue;
    if (rect.top <= targetY) {
      best = node;
      continue;
    }
    break;
  }
  return (best ?? nodes[0])?.dataset.paragraphId;
}

export function ReaderView(props: ReaderViewProps) {
  const [speedOpen, setSpeedOpen] = useState(false);
  const [layout, setLayout] = useState(() => localStorage.getItem("libris.readerLayout") === "standard" ? "standard" : "ice");
  const changeLayout = (next: "standard" | "ice") => {
    localStorage.setItem("libris.readerLayout", next);
    setLayout(next);
  };
  if (speedOpen) return <SpeedReader key={props.book.id} db={props.db} book={props.book} onClose={() => setSpeedOpen(false)} />;
  return layout === "ice"
    ? <IceReaderView key={props.book.id} {...props} onSpeedMode={() => setSpeedOpen(true)} onStandardMode={() => changeLayout("standard")} />
    : <StandardReaderView key={props.book.id} {...props} onSpeedMode={() => setSpeedOpen(true)} onIceMode={() => changeLayout("ice")} />;
}

function StandardReaderView({
  db,
  book,
  onBack,
  readerPaper,
  onReaderPaperChange,
  readerFlow,
  onReaderFlowChange,
  initialJump,
  onJumpConsumed,
  onIceMode,
  onSpeedMode,
}: ReaderViewProps & { onIceMode: () => void; onSpeedMode: () => void }) {
  const locale = loadLocale();
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [chapterIndex, setChapterIndex] = useState(0);
  const [paragraphs, setParagraphs] = useState<Paragraph[]>([]);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [selection, setSelection] = useState<SelectionState | null>(null);
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiSeed, setAiSeed] = useState<AiSeed | undefined>();
  const [aiPopover, setAiPopover] = useState<{
    seed: AiSeed;
    selection: string;
    focusParagraphId?: string;
    x: number;
    y: number;
  } | null>(null);
  const [webTool, setWebTool] = useState<WebToolOverlayState | null>(null);
  const [localTranslate, setLocalTranslate] = useState<LocalTranslatePopoverState | null>(null);
  const [aiContextSnap, setAiContextSnap] = useState<{
    selection?: string;
    focusParagraphId?: string;
  }>({});
  const [fontMenuOpen, setFontMenuOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [charsOpen, setCharsOpen] = useState(false);
  const [canonOpen, setCanonOpen] = useState(false);
  const [visualOpen, setVisualOpen] = useState(false);
  const [visualFlash, setVisualFlash] = useState<string | null>(null);
  const [visualBible, setVisualBible] = useState<VisualBible | null>(null);
  const [illustrateBusy, setIllustrateBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchHits, setSearchHits] = useState<BookSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const debouncedSearch = useDebouncedValue(searchQuery, 240);
  const [fontScale, setFontScale] = useState(() => loadFontScale());
  const [readerWidthFrac, setReaderWidthFrac] = useState(() => loadReaderWidthFrac());
  const [lineHeight, setLineHeight] = useState<LineHeight>(() => loadLineHeight());
  const readerWidthFull = isReaderWidthFull(readerWidthFrac);
  const [readingProfile, setReadingProfile] = useState<ReadingTypographyProfileId>(
    () => loadReadingTypographyPrefs().profile,
  );
  const [typoOverrides, setTypoOverrides] = useState<ReadingTypographyOverrides>(
    () => loadReadingTypographyPrefs().overrides,
  );
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [progressError, setProgressError] = useState(false);
  const writeProgress = useMemo(() => createSerializedWriter((value: Parameters<LibrisDatabase["upsertProgress"]>[0]) => db.upsertProgress(value)), [db]);
  const [chromeHidden, setChromeHidden] = useState(false);
  const [chromePeek, setChromePeek] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const readerRef = useRef<HTMLDivElement>(null);
  const chromePeekTimerRef = useRef<number | null>(null);
  const turnPageRef = useRef<(dir: 1 | -1) => void>(() => {});
  const [paraTotal, setParaTotal] = useState(0);
  const [scrollFrac, setScrollFrac] = useState(0);
  const pendingScrollRef = useRef<"start" | "end">("start");
  const pendingFocusParaRef = useRef<string | null>(null);
  /** In-chapter frac to restore when paragraphId is missing or not found. */
  const pendingScrollFracRef = useRef<number | null>(null);
  const wheelLockRef = useRef(0);
  const fontWheelLockRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const progressTimerRef = useRef<number | null>(null);
  const persistReadyRef = useRef(false);
  const chapterNavPersistRef = useRef(false);
  /** After resume, skip writes until the reader actually moves (avoids ratchet-back). */
  const allowProgressPersistRef = useRef(true);
  /** Ignore scroll events caused by programmatic resume positioning. */
  const ignoreScrollPersistRef = useRef(false);
  const lastParagraphIdRef = useRef<string | undefined>(undefined);
  const paragraphsRef = useRef<Paragraph[]>([]);
  const paraTotalRef = useRef(0);
  const restoreGenRef = useRef(0);
  const progressStateRef = useRef({
    bookId: book.id,
    chapter: null as Chapter | null,
    chapterIndex: 0,
    chapterCount: 0,
    scrollFrac: 0,
  });
  const [footnoteIndex, setFootnoteIndex] = useState(() => new Map<string, BookFootnote>());
  const [fnPopup, setFnPopup] = useState<{
    label: string;
    body: string;
    x: number;
    y: number;
  } | null>(null);
  const [flashParaId, setFlashParaId] = useState<string | null>(null);
  const [ttsState, setTtsState] = useState<TtsPlaybackState>("idle");
  const [ttsActiveParaId, setTtsActiveParaId] = useState<string | null>(null);
  const [ttsRate, setTtsRate] = useState(() => loadTtsPrefs().rate);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [ttsBarOpen, setTtsBarOpen] = useState(false);
  const ttsSessionRef = useRef<ChapterTtsSession | null>(null);
  const [autoScrollState, setAutoScrollState] = useState<AutoScrollState>("idle");
  const [autoScrollSpeed, setAutoScrollSpeed] = useState(
    () => loadAutoScrollPrefs().speedPxPerSec,
  );
  const [autoScrollBarOpen, setAutoScrollBarOpen] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => prefersReducedMotion());
  const autoScrollChapterLockRef = useRef(0);
  /** Ignore our own programmatic scrollTop writes when deciding to pause on wheel. */
  const autoScrollProgrammaticRef = useRef(false);
  const pendingAutoScrollStartRef = useRef(false);
  const prevReaderFlowRef = useRef<"paginated" | "scroll">(readerFlow);
  const PAGE = 80;

  const chapter = chapters[chapterIndex] ?? null;
  const percent = computeBookPercent(chapterIndex, chapters.length, scrollFrac);

  paragraphsRef.current = paragraphs;
  paraTotalRef.current = paraTotal;

  progressStateRef.current = {
    bookId: book.id,
    chapter,
    chapterIndex,
    chapterCount: chapters.length,
    scrollFrac,
  };

  const clearProgressTimer = useCallback(() => {
    if (progressTimerRef.current != null) {
      window.clearTimeout(progressTimerRef.current);
      progressTimerRef.current = null;
    }
  }, []);

  const persistProgressNow = useCallback(async () => {
    // Never write progress while resume is in flight (would clobber DB with 0%).
    if (!persistReadyRef.current) return true;
    // After resume, keep the saved percent until the user scrolls / turns a page.
    if (!allowProgressPersistRef.current) return true;
    const snap = progressStateRef.current;
    if (!snap.chapter || snap.chapterCount <= 0) return true;
    const el = bodyRef.current;
    const paragraphId =
      (el ? topVisibleParagraphId(el) : undefined) ?? lastParagraphIdRef.current;
    if (paragraphId) lastParagraphIdRef.current = paragraphId;
    try {
      await writeProgress({
        bookId: snap.bookId,
        chapterId: snap.chapter.id,
        chapterIndex: snap.chapterIndex,
        paragraphId,
        percent: computeBookPercent(snap.chapterIndex, snap.chapterCount, snap.scrollFrac),
        updatedAt: Date.now(),
      });
      setProgressError(false);
      return true;
    } catch {
      setProgressError(true);
      return false;
    }
  }, [writeProgress]);

  const noteUserMovedProgress = useCallback(() => {
    allowProgressPersistRef.current = true;
  }, []);

  const schedulePersistProgress = useCallback(() => {
    if (!persistReadyRef.current) return;
    if (!allowProgressPersistRef.current) return;
    clearProgressTimer();
    progressTimerRef.current = window.setTimeout(() => {
      progressTimerRef.current = null;
      void persistProgressNow();
    }, PROGRESS_DEBOUNCE_MS);
  }, [clearProgressTimer, persistProgressNow]);

  const flushProgress = useCallback(async () => {
    clearProgressTimer();
    return persistProgressNow();
  }, [clearProgressTimer, persistProgressNow]);

  const markPersistReady = useCallback(() => {
    persistReadyRef.current = true;
    if (chapterNavPersistRef.current) {
      chapterNavPersistRef.current = false;
      void persistProgressNow();
    }
  }, [persistProgressNow]);

  const leaveReader = useCallback(async () => {
    ttsSessionRef.current?.stop();
    setAutoScrollState("idle");
    setChromeHidden(false);
    try {
      await setAppFullscreen(false);
    } catch {
      // Best-effort — leave reader even if fullscreen exit fails.
    }
    if (!await flushProgress()) return;
    await onBack();
  }, [flushProgress, onBack]);

  /** OS window fullscreen + immersive chrome (not text-width “На весь экран”). */
  const setImmersiveFullscreen = useCallback(async (on: boolean) => {
    setChromeHidden(on);
    try {
      await setAppFullscreen(on);
    } catch {
      // Keep immersive chrome even if OS/browser fullscreen is unavailable.
    }
  }, []);

  const toggleImmersiveFullscreen = useCallback(() => {
    void setImmersiveFullscreen(!chromeHidden);
  }, [chromeHidden, setImmersiveFullscreen]);

  const bumpChromePeek = useCallback(() => {
    if (!chromeHidden) return;
    setChromePeek((v) => (v ? v : true));
    if (chromePeekTimerRef.current != null) {
      window.clearTimeout(chromePeekTimerRef.current);
    }
    chromePeekTimerRef.current = window.setTimeout(() => {
      chromePeekTimerRef.current = null;
      setChromePeek(false);
    }, CHROME_PEEK_MS);
  }, [chromeHidden]);

  useEffect(() => {
    if (!chromeHidden) {
      setChromePeek(false);
      if (chromePeekTimerRef.current != null) {
        window.clearTimeout(chromePeekTimerRef.current);
        chromePeekTimerRef.current = null;
      }
    }
  }, [chromeHidden]);

  // Sync immersive UI when OS/browser leaves (or enters) real fullscreen.
  // Only clear chrome when we observed a true→false transition (avoids racing setFullscreen).
  useEffect(() => {
    let knownFullscreen: boolean | null = null;
    return subscribeAppFullscreen((fullscreen) => {
      if (knownFullscreen === true && !fullscreen) {
        setChromeHidden(false);
      } else if (fullscreen) {
        setChromeHidden(true);
      }
      knownFullscreen = fullscreen;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (chromePeekTimerRef.current != null) {
        window.clearTimeout(chromePeekTimerRef.current);
      }
      void setAppFullscreen(false).catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!toolsOpen && !fontMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (el?.closest(".reader-tools-wrap, .font-menu, [data-font-menu-trigger]")) return;
      setToolsOpen(false);
      setFontMenuOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [toolsOpen, fontMenuOpen]);

  useEffect(() => {
    if (!selection || noteDraft !== null) return;
    const onDown = (e: MouseEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (el?.closest(".selection-toolbar, .note-sheet, .reader-body, .reader-context-menu")) return;
      setSelection(null);
      window.getSelection()?.removeAllRanges();
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [selection, noteDraft]);

  useEffect(() => {
    const session = new ChapterTtsSession({
      onState: setTtsState,
      onChunk: (id) => {
        setTtsActiveParaId(id);
        if (!id || !bodyRef.current) return;
        const node = bodyRef.current.querySelector<HTMLElement>(
          `[data-paragraph-id="${CSS.escape(id)}"]`,
        );
        node?.scrollIntoView({ block: "center", behavior: "smooth" });
      },
      onError: (code) => setTtsError(code),
      onDone: () => {
        setTtsActiveParaId(null);
      },
    });
    ttsSessionRef.current = session;
    return () => {
      session.stop();
      ttsSessionRef.current = null;
    };
  }, []);

  // Stop narration when leaving the chapter so text stays in sync.
  useEffect(() => {
    ttsSessionRef.current?.stop();
    setTtsActiveParaId(null);
  }, [chapter?.id]);

  const chapterPlates = useMemo(
    () =>
      ILLUSTRATIONS_UI_ENABLED && chapter
        ? illustrationsForChapter(visualBible, chapter.id)
        : [],
    [visualBible, chapter],
  );

  const refreshVisualBible = useCallback(async () => {
    if (!ILLUSTRATIONS_UI_ENABLED) {
      setVisualBible(null);
      return;
    }
    const b = await loadVisualBible(db, book.id);
    setVisualBible(b);
  }, [db, book.id]);

  useEffect(() => {
    if (!ILLUSTRATIONS_UI_ENABLED) {
      setVisualBible(null);
      return;
    }
    void refreshVisualBible().catch(() => setVisualBible(null));
  }, [refreshVisualBible]);

  useEffect(() => {
    saveReaderWidthFrac(readerWidthFrac);
  }, [readerWidthFrac]);

  useEffect(() => {
    localStorage.setItem("libris.lineHeight", lineHeight);
  }, [lineHeight]);

  useEffect(() => {
    localStorage.setItem(FONT_SCALE_KEY, String(fontScale));
  }, [fontScale]);

  useEffect(() => {
    saveReadingTypographyPrefs({ profile: readingProfile, overrides: typoOverrides });
  }, [readingProfile, typoOverrides]);

  const readerTypoStyle = useMemo(
    () =>
      ({
        ...typographyOverrideStyle(typoOverrides),
        ...readerWidthCssVars(readerWidthFrac),
      }) as CSSProperties,
    [typoOverrides, readerWidthFrac],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (book.footnotes?.length) {
        setFootnoteIndex(buildFootnoteIndex(book.footnotes));
        return;
      }
      const fresh = await db.getBook(book.id);
      if (cancelled) return;
      if (fresh?.footnotes?.length) {
        setFootnoteIndex(buildFootnoteIndex(fresh.footnotes));
        return;
      }
      const chs = chapters.length ? chapters : await db.getChapters(book.id, { limit: 450 });
      if (cancelled) return;
      const noteChs = chs.filter((c) =>
        /примеч|сноск|коммент|notes?|footnotes?/i.test(c.title),
      );
      if (!noteChs.length) {
        setFootnoteIndex(new Map());
        return;
      }
      const paras = (
        await Promise.all(noteChs.map((c) => db.getParagraphs(c.id, { limit: 250 })))
      ).flat();
      if (cancelled) return;
      setFootnoteIndex(buildFootnoteIndex(inferFootnotesFromChapters(chs, paras)));
    })();
    return () => {
      cancelled = true;
    };
  }, [db, book.id, book.footnotes, chapters]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLoadError(null);
      setParagraphs([]);
      setParaTotal(0);
      try {
        const chapterCount = await db.countChapters(book.id);
        if (chapterCount > 450) {
          setLoadError(
            `Broken FB2 import (${chapterCount} chapters). Remove the book and import again.`,
          );
          setLoading(false);
          return;
        }
        const chs = await db.getChapters(book.id, { limit: 450 });
        const progress = await db.getProgress(book.id);
        const allNotes = await db.listNotes(book.id);
        if (cancelled) return;
        setChapters(chs);
        setNotes(allNotes);
        if (!chs.length) {
          setLoadError(
            "This book has no chapters. Remove it and import the FB2 again.",
          );
          setLoading(false);
          return;
        }
        const idx = Math.min(
          Math.max(progress?.chapterIndex ?? 0, 0),
          Math.max(chs.length - 1, 0),
        );
        pendingFocusParaRef.current = null;
        pendingScrollFracRef.current = null;
        if (progress?.paragraphId) {
          pendingFocusParaRef.current = progress.paragraphId;
          lastParagraphIdRef.current = progress.paragraphId;
        }
        if (progress && progress.percent > 0) {
          const frac = scrollFracFromBookPercent(progress.percent, idx, chs.length);
          pendingScrollFracRef.current = frac;
          // Seed chrome % immediately — before DOM restore — so Continue reading
          // never flashes 0% while paragraphs are still mounting.
          setScrollFrac(frac);
        } else {
          setScrollFrac(0);
        }
        setChapterIndex(idx);
        setLoading(false);
      } catch (e) {
        if (cancelled) return;
        setLoadError(e instanceof Error ? e.message : String(e));
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [db, book.id]);

  useEffect(() => {
    if (!chapter) return;
    let cancelled = false;
    persistReadyRef.current = false;
    // Sync loading gate so resume cannot start against an empty body between
    // chapter-id change and the first paragraphs fetch.
    setLoading(true);
    setParagraphs([]);
    if (pendingFocusParaRef.current == null && pendingScrollFracRef.current == null) {
      setScrollFrac(0);
    }
    (async () => {
      try {
        const [total, paras, hls] = await Promise.all([
          db.countParagraphs(chapter.id),
          db.getParagraphs(chapter.id, { limit: PAGE, offset: 0 }),
          db.listHighlights(book.id, chapter.id),
        ]);
        if (cancelled) return;
        setParaTotal(total);
        setParagraphs(paras);
        setHighlights(hls);
        setSelection(null);
        setFnPopup(null);
        setLoading(false);
        // Do not upsert here — that used to wipe scroll/paragraph progress on every open.
        if (!pendingFocusParaRef.current && pendingScrollFracRef.current == null) {
          markPersistReady();
        }
      } catch (e) {
        if (cancelled) return;
        setLoadError(e instanceof Error ? e.message : String(e));
        setLoading(false);
        markPersistReady();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [db, book.id, chapter?.id, chapterIndex, markPersistReady]);

  const loadMoreParagraphs = useCallback(async () => {
    if (!chapter || loadingMoreRef.current) return;
    const loaded = paragraphsRef.current.length;
    const total = paraTotalRef.current;
    if (loaded >= total) return;
    loadingMoreRef.current = true;
    try {
      const more = await db.getParagraphs(chapter.id, {
        limit: PAGE,
        offset: loaded,
      });
      if (!more.length) return;
      setParagraphs((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const fresh = more.filter((p) => !seen.has(p.id));
        return fresh.length ? [...prev, ...fresh] : prev;
      });
    } finally {
      loadingMoreRef.current = false;
    }
  }, [chapter, db]);

  const ensureChapterParagraphsLoaded = useCallback(async () => {
    if (!chapter) return [] as Paragraph[];
    let paras = paragraphsRef.current;
    const total = paraTotalRef.current;
    while (paras.length < total) {
      const more = await db.getParagraphs(chapter.id, {
        limit: PAGE,
        offset: paras.length,
      });
      if (!more.length) break;
      const seen = new Set(paras.map((p) => p.id));
      const fresh = more.filter((p) => !seen.has(p.id));
      if (!fresh.length) break;
      paras = [...paras, ...fresh];
    }
    setParagraphs(paras);
    paragraphsRef.current = paras;
    return paras;
  }, [chapter, db]);

  const startChapterTts = useCallback(
    async (fromParagraphId?: string | null) => {
      setTtsError(null);
      setTtsBarOpen(true);
      if (!isTtsSupported()) {
        setTtsError("unsupported");
        return;
      }
      const paras = await ensureChapterParagraphsLoaded();
      if (!paras.length) {
        setTtsError("empty");
        return;
      }
      let fromIndex = 0;
      const focusId =
        fromParagraphId ||
        (bodyRef.current ? topVisibleParagraphId(bodyRef.current) : undefined);
      if (focusId) {
        const idx = paras.findIndex((p) => p.id === focusId);
        if (idx >= 0) fromIndex = idx;
      }
      const prefs = loadTtsPrefs();
      await ttsSessionRef.current?.start(
        paras.map((p) => ({ id: p.id, text: p.text })),
        {
          fromIndex,
          rate: prefs.rate,
          langHint: locale,
          voiceURI: prefs.voiceURI,
        },
      );
    },
    [ensureChapterParagraphsLoaded, locale],
  );

  const clearSelection = useCallback(() => {
    setSelection(null);
    window.getSelection()?.removeAllRanges();
  }, []);

  const startSelectionTts = useCallback(async () => {
    if (!selection?.text?.trim()) return;
    const text = selection.text;
    const paragraphId = selection.paragraphId || "selection";
    clearSelection();
    setCtxMenu(null);
    setTtsError(null);
    setTtsBarOpen(true);
    if (!isTtsSupported()) {
      setTtsError("unsupported");
      return;
    }
    const prefs = loadTtsPrefs();
    await ttsSessionRef.current?.start([{ id: paragraphId, text }], {
      fromIndex: 0,
      rate: prefs.rate,
      langHint: locale,
      voiceURI: prefs.voiceURI,
    });
  }, [selection, locale, clearSelection]);

  const stopTts = useCallback(() => {
    ttsSessionRef.current?.stop();
    setTtsActiveParaId(null);
    setTtsBarOpen(false);
  }, []);

  const dismissTtsBar = useCallback(() => {
    ttsSessionRef.current?.stop();
    setTtsActiveParaId(null);
    setTtsBarOpen(false);
    setTtsError(null);
  }, []);

  const onTtsRateChange = useCallback((rate: number) => {
    const next = saveTtsPrefs({ rate }).rate;
    setTtsRate(next);
    ttsSessionRef.current?.setRate(next);
  }, []);

  const stopAutoScroll = useCallback(() => {
    pendingAutoScrollStartRef.current = false;
    setAutoScrollState("idle");
  }, []);

  const pauseAutoScroll = useCallback(() => {
    setAutoScrollState((s) => (s === "running" ? "paused" : s));
  }, []);

  const startAutoScroll = useCallback(() => {
    if (prefersReducedMotion()) {
      setReducedMotion(true);
      setAutoScrollBarOpen(true);
      setAutoScrollState("idle");
      return;
    }
    setReducedMotion(false);
    setAutoScrollBarOpen(true);
    setFontMenuOpen(false);
    setToolsOpen(false);
    if (readerFlow !== "scroll") {
      pendingAutoScrollStartRef.current = true;
      onReaderFlowChange("scroll");
      return;
    }
    noteUserMovedProgress();
    setAutoScrollState("running");
  }, [readerFlow, onReaderFlowChange, noteUserMovedProgress]);

  const resumeAutoScroll = useCallback(() => {
    if (prefersReducedMotion()) {
      setReducedMotion(true);
      return;
    }
    if (readerFlow !== "scroll") {
      pendingAutoScrollStartRef.current = true;
      onReaderFlowChange("scroll");
      return;
    }
    noteUserMovedProgress();
    setAutoScrollState("running");
  }, [readerFlow, onReaderFlowChange, noteUserMovedProgress]);

  const toggleAutoScroll = useCallback(() => {
    if (autoScrollState === "running") {
      pauseAutoScroll();
      return;
    }
    if (autoScrollState === "paused") {
      resumeAutoScroll();
      return;
    }
    startAutoScroll();
  }, [autoScrollState, pauseAutoScroll, resumeAutoScroll, startAutoScroll]);

  const onAutoScrollSpeedChange = useCallback((speedPxPerSec: number) => {
    const next = saveAutoScrollPrefs({ speedPxPerSec }).speedPxPerSec;
    setAutoScrollSpeed(next);
  }, []);

  const onAutoScrollFaster = useCallback(() => {
    const next = saveAutoScrollPrefs({
      speedPxPerSec: bumpAutoScrollSpeed(autoScrollSpeed, 1),
    }).speedPxPerSec;
    setAutoScrollSpeed(next);
  }, [autoScrollSpeed]);

  const onAutoScrollSlower = useCallback(() => {
    const next = saveAutoScrollPrefs({
      speedPxPerSec: bumpAutoScrollSpeed(autoScrollSpeed, -1),
    }).speedPxPerSec;
    setAutoScrollSpeed(next);
  }, [autoScrollSpeed]);

  const updateScrollFrac = useCallback(() => {
    const el = bodyRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    const frac =
      max <= 1
        ? paragraphsRef.current.length >= paraTotalRef.current && paraTotalRef.current > 0
          ? 1
          : 0
        : el.scrollTop / max;
    setScrollFrac(Math.min(1, Math.max(0, frac)));
  }, []);

  // Scroll to top on chapter change (unless end-landing or resume is pending).
  useEffect(() => {
    if (loading || !chapter) return;
    if (pendingScrollRef.current === "end") return;
    if (pendingFocusParaRef.current || pendingScrollFracRef.current != null) return;
    const el = bodyRef.current;
    if (!el) return;
    el.scrollTop = 0;
    setScrollFrac(0);
  }, [loading, chapter?.id]);

  // End-landing: finish loading the chapter, then jump to bottom.
  useEffect(() => {
    if (loading || !chapter || pendingScrollRef.current !== "end") return;
    if (!paragraphs.length) return;
    if (paragraphs.length < paraTotal) {
      void loadMoreParagraphs();
      return;
    }
    const el = bodyRef.current;
    if (!el) return;
    pendingScrollRef.current = "start";
    requestAnimationFrame(() => {
      el.scrollTop = Math.max(0, el.scrollHeight - el.clientHeight);
      setScrollFrac(1);
    });
  }, [loading, chapter?.id, paragraphs.length, paraTotal, loadMoreParagraphs]);

  const goChapter = useCallback(
    (next: number, land: "start" | "end" = "start", focusParagraphId?: string | null) => {
      if (next < 0 || next >= chapters.length) return;
      pendingScrollRef.current = land;
      pendingFocusParaRef.current = focusParagraphId || null;
      // Explicit chapter nav (TOC / prev-next) clears percent resume unless focusing a para.
      pendingScrollFracRef.current = focusParagraphId ? pendingScrollFracRef.current : null;
      chapterNavPersistRef.current = true;
      allowProgressPersistRef.current = true;
      setChapterIndex(next);
    },
    [chapters.length],
  );

  const jumpToHit = useCallback(
    (hit: BookSearchHit) => {
      setSearchOpen(false);
      setSearchQuery("");
      setSearchHits([]);
      pendingScrollFracRef.current = null;
      goChapter(hit.chapterIndex, "start", hit.paragraphId || null);
    },
    [goChapter],
  );

  useEffect(() => {
    if (!initialJump || chapters.length === 0) return;
    const idx = Math.min(
      Math.max(initialJump.chapterIndex, 0),
      Math.max(chapters.length - 1, 0),
    );
    pendingScrollFracRef.current = null;
    goChapter(idx, "start", initialJump.paragraphId ?? null);
    onJumpConsumed?.();
  }, [initialJump, chapters.length, goChapter, onJumpConsumed]);

  // Resume: prefer saved in-chapter scrollFrac (from percent); paragraphId loads/flashes.
  // Intentionally does NOT depend on paragraphs.length — the loop uses refs + loadMore so
  // re-entry on each page would cancel finishRestore and leave persistReady stuck false,
  // or clear pending focus before scroll settles.
  useEffect(() => {
    const focusId = pendingFocusParaRef.current;
    const targetFrac = pendingScrollFracRef.current;
    if ((!focusId && targetFrac == null) || loading || !chapter) return;

    const gen = ++restoreGenRef.current;
    const isCurrent = () => gen === restoreGenRef.current;

    const scrollBodyToFrac = (frac: number) => {
      const el = bodyRef.current;
      if (!el) return;
      const max = Math.max(0, el.scrollHeight - el.clientHeight);
      const clamped = Math.min(1, Math.max(0, frac));
      // Suppress scroll-driven persist while we jump; unlock only on real input.
      ignoreScrollPersistRef.current = true;
      el.scrollTop = max * clamped;
      setScrollFrac(clamped);
    };

    const scrollToParagraph = (node: HTMLElement) => {
      const body = bodyRef.current;
      if (!body) return;
      // Manual offset — scrollIntoView can target the wrong ancestor and smooth
      // timing left scrollFrac at 0 long enough to look like a failed resume.
      const bodyRect = body.getBoundingClientRect();
      const nodeRect = node.getBoundingClientRect();
      const nextTop =
        body.scrollTop + (nodeRect.top - bodyRect.top) - body.clientHeight * 0.25;
      ignoreScrollPersistRef.current = true;
      body.scrollTop = Math.max(0, nextTop);
      updateScrollFrac();
    };

    const flashFocus = (id: string) => {
      setFlashParaId(id);
      window.setTimeout(
        () => setFlashParaId((cur) => (cur === id ? null : cur)),
        1600,
      );
    };

    const finishRestore = (trustedFrac?: number | null) => {
      if (!isCurrent()) return;
      pendingFocusParaRef.current = null;
      pendingScrollFracRef.current = null;
      pendingScrollRef.current = "start";
      // Keep the restored percent; do not remeasure into a slightly earlier position
      // and immediately write that lower value back to the DB.
      if (trustedFrac != null) {
        setScrollFrac(Math.min(1, Math.max(0, trustedFrac)));
      } else {
        updateScrollFrac();
      }
      allowProgressPersistRef.current = false;
      ignoreScrollPersistRef.current = true;
      markPersistReady();
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (!isCurrent()) return;
          ignoreScrollPersistRef.current = false;
        });
      });
    };

    const waitFrame = () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve());
      });

    const focusNode = (id: string | null) => {
      if (!id) return null;
      return bodyRef.current?.querySelector(
        `[data-paragraph-id="${CSS.escape(id)}"]`,
      ) as HTMLElement | null;
    };

    const tryRestore = async () => {
      let guard = 0;
      while (isCurrent() && guard < 60) {
        const loaded = paragraphsRef.current.length;
        const total = paraTotalRef.current;
        const el = focusNode(focusId);

        // Primary path: restore by saved scroll fraction once enough of the chapter
        // is mounted. Paragraph-only scrollIntoView systematically undershoots
        // (paragraph start / prior page) by ~1% / ~one viewport.
        if (targetFrac != null && total > 0) {
          const enough =
            loaded >= total || loaded / total >= Math.min(1, targetFrac + 0.08);
          const focusReady = !focusId || el != null || loaded >= total;
          if (enough && focusReady) {
            await waitFrame();
            if (!isCurrent()) return;
            const body = bodyRef.current;
            const max = body ? body.scrollHeight - body.clientHeight : 0;
            if (max > 1 || loaded >= total) {
              scrollBodyToFrac(targetFrac);
              if (focusId && el) flashFocus(focusId);
              finishRestore(targetFrac);
              return;
            }
          }
        } else if (focusId && el) {
          scrollToParagraph(el);
          flashFocus(focusId);
          finishRestore(null);
          return;
        }

        if (total > 0 && loaded >= total) {
          if (targetFrac != null) {
            await waitFrame();
            if (!isCurrent()) return;
            scrollBodyToFrac(targetFrac);
            if (focusId) {
              const late = focusNode(focusId);
              if (late) flashFocus(focusId);
            }
            finishRestore(targetFrac);
          } else if (focusId && el) {
            scrollToParagraph(el);
            flashFocus(focusId);
            finishRestore(null);
          } else {
            finishRestore(null);
          }
          return;
        }

        const before = paragraphsRef.current.length;
        await loadMoreParagraphs();
        // Allow React to commit newly loaded nodes before the next querySelector.
        await waitFrame();
        await waitFrame();
        if (!isCurrent()) return;
        if (paragraphsRef.current.length === before) {
          if (targetFrac != null) {
            scrollBodyToFrac(targetFrac);
            finishRestore(targetFrac);
          } else if (focusId) {
            const late = focusNode(focusId);
            if (late) {
              scrollToParagraph(late);
              flashFocus(focusId);
            }
            finishRestore(null);
          } else {
            finishRestore(null);
          }
          return;
        }
        guard += 1;
      }

      if (isCurrent()) {
        if (targetFrac != null) {
          scrollBodyToFrac(targetFrac);
          finishRestore(targetFrac);
        } else if (focusId) {
          const late = focusNode(focusId);
          if (late) {
            scrollToParagraph(late);
            flashFocus(focusId);
          }
          finishRestore(null);
        } else {
          finishRestore(null);
        }
      }
    };

    void tryRestore();
    return () => {
      // Invalidate in-flight restore without clearing pending* refs so a new
      // effect (e.g. after loading toggles) can retry the same resume target.
      if (restoreGenRef.current === gen) restoreGenRef.current += 1;
    };
  }, [loading, chapter?.id, loadMoreParagraphs, updateScrollFrac, markPersistReady]);

  const spoilerMode = loadSpoilerMode();
  const searchMaxChapter =
    spoilerMode === "book" ? undefined : chapterIndex;

  useEffect(() => {
    if (!searchOpen) return;
    const q = debouncedSearch.trim();
    if (q.length < 2) {
      setSearchHits([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    void (async () => {
      try {
        const hits = await db.searchBook(book.id, q, {
          maxChapterIndex: searchMaxChapter,
          limit: 40,
        });
        if (!cancelled) setSearchHits(hits);
      } catch {
        if (!cancelled) setSearchHits([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [searchOpen, debouncedSearch, db, book.id, searchMaxChapter]);

  const turnPage = useCallback(
    (dir: 1 | -1) => {
      const el = bodyRef.current;
      if (!el || loading) return;
      setFnPopup(null);
      noteUserMovedProgress();

      const max = Math.max(0, el.scrollHeight - el.clientHeight);
      // Full viewport page; tiny overlap keeps a line of context without feeling like free scroll.
      const pageH = Math.max(120, el.clientHeight - 8);
      const atTop = el.scrollTop <= 2;
      const atBottom = el.scrollTop >= max - 2;

      if (dir < 0 && atTop) {
        goChapter(chapterIndex - 1, "end");
        return;
      }
      if (dir > 0 && atBottom) {
        if (paragraphs.length < paraTotal) {
          void loadMoreParagraphs();
          return;
        }
        goChapter(chapterIndex + 1, "start");
        return;
      }

      const nextTop = Math.min(max, Math.max(0, el.scrollTop + dir * pageH));
      // Instant snap — smooth scroll reads as continuous scrolling in book mode.
      el.scrollTop = nextTop;
      updateScrollFrac();
      schedulePersistProgress();

      if (dir > 0 && nextTop >= max - pageH && paragraphs.length < paraTotal) {
        void loadMoreParagraphs();
      }
    },
    [
      loading,
      goChapter,
      chapterIndex,
      paragraphs.length,
      paraTotal,
      loadMoreParagraphs,
      updateScrollFrac,
      noteUserMovedProgress,
      schedulePersistProgress,
    ],
  );

  /** Scroll mode: soft viewport step + chapter edges (never Book-style page snaps). */
  const scrollStreamStep = useCallback(
    (dir: 1 | -1) => {
      const el = bodyRef.current;
      if (!el || loading) return;
      setFnPopup(null);
      noteUserMovedProgress();

      const max = Math.max(0, el.scrollHeight - el.clientHeight);
      const atTop = el.scrollTop <= 2;
      const atBottom = el.scrollTop >= max - 2;
      const fullyLoaded =
        paraTotalRef.current <= 0 ||
        paragraphsRef.current.length >= paraTotalRef.current;

      if (dir < 0 && atTop) {
        goChapter(chapterIndex - 1, "end");
        return;
      }
      if (dir > 0 && atBottom) {
        if (!fullyLoaded) {
          void ensureChapterParagraphsLoaded();
          return;
        }
        goChapter(chapterIndex + 1, "start");
        return;
      }

      const step = Math.max(120, Math.floor(el.clientHeight * 0.85));
      el.scrollBy({ top: dir * step, behavior: "auto" });
      updateScrollFrac();
      schedulePersistProgress();
      if (dir > 0 && !fullyLoaded) void loadMoreParagraphs();
    },
    [
      loading,
      goChapter,
      chapterIndex,
      ensureChapterParagraphsLoaded,
      loadMoreParagraphs,
      updateScrollFrac,
      noteUserMovedProgress,
      schedulePersistProgress,
    ],
  );

  const bumpFont = useCallback((delta: number) => {
    setFontScale((s) => clampFontScale(s + delta));
  }, []);

  // Chrome-like Ctrl/Cmd + mouse wheel font zoom over the reader surface
  useEffect(() => {
    const root = readerRef.current;
    if (!root) return;

    const skipZoomTarget = (target: EventTarget | null) => {
      if (isEditableTarget(target)) return true;
      if (!(target instanceof HTMLElement)) return false;
      return Boolean(
        target.closest(
          ".fn-popup-body, .ai-panel, .ai-popover, .ai-popover-body, .note-sheet, .font-menu, .chars-overlay, .search-overlay, .cmd-palette, .reader-tools-menu, .reader-context-menu",
        ),
      );
    };

    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (skipZoomTarget(e.target)) return;
      if (Math.abs(e.deltaY) < 1 && Math.abs(e.deltaX) < 1) return;
      e.preventDefault();
      e.stopPropagation();
      const now = Date.now();
      if (now - fontWheelLockRef.current < FONT_WHEEL_MS) return;
      fontWheelLockRef.current = now;
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      // Wheel up (negative delta) → larger text, matching Chrome / Ctrl±
      bumpFont(delta < 0 ? FONT_STEP : -FONT_STEP);
    };

    root.addEventListener("wheel", onWheel, { passive: false, capture: true });
    return () => root.removeEventListener("wheel", onWheel, true);
  }, [bumpFont]);

  const openAi = useCallback((seed?: AiSeed) => {
    setAiPopover(null);
    setSelection((sel) => {
      if (sel) {
        setAiContextSnap({
          selection: sel.text,
          focusParagraphId: sel.paragraphId,
        });
      }
      return sel;
    });
    setAiSeed(seed);
    setAiOpen(true);
  }, []);

  turnPageRef.current = turnPage;

  // Keyboard: zoom + page/chapter navigation + AI + command palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const meta = e.ctrlKey || e.metaKey;

      if (e.key === "Escape") {
        // Overlays first, then footnote / Aa / tools, then selection, then TTS / auto-scroll.
        if (visualOpen) {
          e.preventDefault();
          setVisualOpen(false);
          return;
        }
        if (canonOpen) {
          e.preventDefault();
          setCanonOpen(false);
          return;
        }
        if (charsOpen) {
          e.preventDefault();
          setCharsOpen(false);
          return;
        }
        if (searchOpen) {
          e.preventDefault();
          setSearchOpen(false);
          return;
        }
        if (cmdOpen) {
          e.preventDefault();
          setCmdOpen(false);
          return;
        }
        if (aiOpen) {
          e.preventDefault();
          setAiOpen(false);
          setAiSeed(undefined);
          return;
        }
        if (aiPopover) {
          e.preventDefault();
          setAiPopover(null);
          return;
        }
        if (webTool) {
          e.preventDefault();
          setWebTool(null);
          void closeAllDockedWebviews();
          void closeLibrisWebWindows();
          return;
        }
        if (localTranslate) {
          e.preventDefault();
          setLocalTranslate(null);
          return;
        }
        if (noteDraft !== null) {
          e.preventDefault();
          setNoteDraft(null);
          return;
        }
        if (fnPopup) {
          e.preventDefault();
          setFnPopup(null);
          return;
        }
        if (fontMenuOpen) {
          e.preventDefault();
          setFontMenuOpen(false);
          return;
        }
        if (toolsOpen) {
          e.preventDefault();
          setToolsOpen(false);
          return;
        }
        if (ctxMenu) {
          e.preventDefault();
          setCtxMenu(null);
          return;
        }
        if (isLibrisWebToolOpen()) {
          e.preventDefault();
          void closeLibrisWebWindows();
          return;
        }
        if (selection) {
          e.preventDefault();
          clearSelection();
          return;
        }
        if (ttsState !== "idle" || ttsBarOpen) {
          e.preventDefault();
          dismissTtsBar();
          return;
        }
        if (autoScrollState !== "idle") {
          e.preventDefault();
          stopAutoScroll();
          return;
        }
        if (autoScrollBarOpen) {
          e.preventDefault();
          setAutoScrollBarOpen(false);
          return;
        }
        if (chromeHidden) {
          e.preventDefault();
          void setImmersiveFullscreen(false);
          return;
        }
      }

      if (meta && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        setCmdOpen((v) => !v);
        return;
      }

      if (meta && (e.key === "f" || e.key === "F")) {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }

      if (meta && e.shiftKey && (e.key === "c" || e.key === "C")) {
        e.preventDefault();
        setCharsOpen(true);
        return;
      }

      if (meta && e.shiftKey && (e.key === "t" || e.key === "T")) {
        e.preventDefault();
        setCanonOpen(true);
        return;
      }

      if (ILLUSTRATIONS_UI_ENABLED && meta && e.shiftKey && (e.key === "v" || e.key === "V")) {
        e.preventDefault();
        setVisualOpen(true);
        return;
      }

      if (meta && e.shiftKey && (e.key === "l" || e.key === "L")) {
        e.preventDefault();
        if (ttsState !== "idle") stopTts();
        else void startChapterTts();
        return;
      }

      if (meta && (e.key === "=" || e.key === "+" || e.code === "Equal" || e.code === "NumpadAdd")) {
        e.preventDefault();
        bumpFont(FONT_STEP);
        return;
      }
      if (meta && (e.key === "-" || e.key === "_" || e.code === "Minus" || e.code === "NumpadSubtract")) {
        e.preventDefault();
        bumpFont(-FONT_STEP);
        return;
      }
      if (meta && (e.key === "0" || e.code === "Digit0" || e.code === "Numpad0")) {
        e.preventDefault();
        setFontScale(FONT_DEFAULT);
        return;
      }

      if (meta && e.shiftKey && (e.key === "a" || e.key === "A")) {
        e.preventDefault();
        toggleAutoScroll();
        return;
      }

      if (isEditableTarget(e.target)) return;
      if (noteDraft !== null) return;
      if (fnPopup) return;
      if (cmdOpen || searchOpen) return;

      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target?.closest(".ai-panel, .ai-popover, .note-sheet, .font-menu, .reader-tools-menu, .cmd-palette, .search-overlay, .reader-autoscroll-bar")) return;
      if (
        e.key === " " &&
        target?.closest("button, a, [role='button'], [role='menuitem']")
      ) {
        return;
      }

      // Auto-scroll speed / pause while active (Scroll mode).
      if (autoScrollState !== "idle") {
        if (e.key === "[" || e.code === "BracketLeft") {
          e.preventDefault();
          onAutoScrollSlower();
          return;
        }
        if (e.key === "]" || e.code === "BracketRight") {
          e.preventDefault();
          onAutoScrollFaster();
          return;
        }
        if (e.key === " ") {
          e.preventDefault();
          toggleAutoScroll();
          return;
        }
      }

      if (meta && (e.key === "j" || e.key === "J")) {
        e.preventDefault();
        if (aiOpen || aiPopover) {
          setAiOpen(false);
          setAiPopover(null);
          setAiSeed(undefined);
        } else {
          openAi({ kind: "ask" });
        }
        return;
      }

      if (meta && e.key === "ArrowRight") {
        e.preventDefault();
        goChapter(chapterIndex + 1, "start");
        return;
      }
      if (meta && e.key === "ArrowLeft") {
        e.preventDefault();
        goChapter(chapterIndex - 1, "start");
        return;
      }

      if (readerFlow === "scroll") {
        // Continuous stream: arrows left/right = chapters; Page/Space = soft step
        // (not Book page snaps). Arrow up/down stay native.
        if (e.key === "ArrowRight") {
          e.preventDefault();
          goChapter(chapterIndex + 1, "start");
          return;
        }
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          goChapter(chapterIndex - 1, "start");
          return;
        }
        if (e.key === "PageDown" || e.key === " ") {
          e.preventDefault();
          scrollStreamStep(1);
          return;
        }
        if (e.key === "PageUp") {
          e.preventDefault();
          scrollStreamStep(-1);
          return;
        }
        return;
      }

      const pageNext =
        e.key === "ArrowRight" ||
        e.key === "PageDown" ||
        e.key === " " ||
        e.key === "ArrowDown";
      const pagePrev =
        e.key === "ArrowLeft" || e.key === "PageUp" || e.key === "ArrowUp";

      if (pageNext) {
        e.preventDefault();
        turnPage(1);
        return;
      }
      if (pagePrev) {
        e.preventDefault();
        turnPage(-1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    bumpFont,
    turnPage,
    scrollStreamStep,
    fnPopup,
    fontMenuOpen,
    toolsOpen,
    noteDraft,
    readerFlow,
    cmdOpen,
    searchOpen,
    charsOpen,
    canonOpen,
    visualOpen,
    aiOpen,
    aiPopover,
    webTool,
    localTranslate,
    chromeHidden,
    setImmersiveFullscreen,
    chapterIndex,
    goChapter,
    openAi,
    ttsState,
    ttsBarOpen,
    stopTts,
    dismissTtsBar,
    startChapterTts,
    selection,
    ctxMenu,
    clearSelection,
    autoScrollState,
    autoScrollBarOpen,
    stopAutoScroll,
    toggleAutoScroll,
    onAutoScrollFaster,
    onAutoScrollSlower,
  ]);

  // Wheel / trackpad page-turns in paginated mode (capture + non-passive so free scroll cannot win)
  useEffect(() => {
    if (readerFlow !== "paginated") return;
    const root = readerRef.current;
    if (!root) return;

    const allowNativeScroll = (target: EventTarget | null) => {
      if (isEditableTarget(target)) return true;
      if (!(target instanceof HTMLElement)) return false;
      return Boolean(
        target.closest(
          ".fn-popup-body, .ai-panel, .ai-popover, .ai-popover-body, .note-sheet, .font-menu, .chars-overlay",
        ),
      );
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return; // Ctrl/Cmd+wheel → font zoom (separate handler)
      if (allowNativeScroll(e.target)) return;
      if (Math.abs(e.deltaY) < 2 && Math.abs(e.deltaX) < 2) return;
      e.preventDefault();
      e.stopPropagation();
      const now = Date.now();
      if (now - wheelLockRef.current < WHEEL_PAGE_MS) return;
      wheelLockRef.current = now;
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      turnPageRef.current(delta > 0 ? 1 : -1);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (allowNativeScroll(e.target)) return;
      e.preventDefault();
    };

    root.addEventListener("wheel", onWheel, { passive: false, capture: true });
    root.addEventListener("touchmove", onTouchMove, { passive: false, capture: true });
    return () => {
      root.removeEventListener("wheel", onWheel, true);
      root.removeEventListener("touchmove", onTouchMove, true);
    };
  }, [readerFlow, chapter?.id, loading]);

  // Scroll mode: keep free wheel; at chapter edges continue the stream (only when content overflows).
  useEffect(() => {
    if (readerFlow !== "scroll") return;
    const el = bodyRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return; // Ctrl/Cmd+wheel → font zoom (separate handler)
      if (isEditableTarget(e.target)) return;
      if (Math.abs(e.deltaY) < 4) return;
      const max = Math.max(0, el.scrollHeight - el.clientHeight);
      // Short chapters that fit the viewport: never auto-skip on wheel.
      if (max <= 8) return;

      const now = Date.now();
      if (e.deltaY > 0 && el.scrollTop >= max - 2) {
        if (paragraphsRef.current.length < paraTotalRef.current) {
          void ensureChapterParagraphsLoaded();
          return;
        }
        if (chapterIndex >= chapters.length - 1) return;
        if (now - wheelLockRef.current < WHEEL_PAGE_MS) return;
        wheelLockRef.current = now;
        noteUserMovedProgress();
        goChapter(chapterIndex + 1, "start");
        return;
      }
      if (e.deltaY < 0 && el.scrollTop <= 2) {
        if (chapterIndex <= 0) return;
        if (now - wheelLockRef.current < WHEEL_PAGE_MS) return;
        wheelLockRef.current = now;
        noteUserMovedProgress();
        goChapter(chapterIndex - 1, "end");
      }
    };

    el.addEventListener("wheel", onWheel, { passive: true });
    return () => el.removeEventListener("wheel", onWheel);
  }, [
    readerFlow,
    chapter?.id,
    chapterIndex,
    chapters.length,
    goChapter,
    ensureChapterParagraphsLoaded,
    noteUserMovedProgress,
    loading,
  ]);

  // Scroll mode: load the whole chapter into one stream (no 80-pack "pages").
  useEffect(() => {
    if (readerFlow !== "scroll" || loading || !chapter) return;
    if (paragraphsRef.current.length >= paraTotalRef.current) return;
    void ensureChapterParagraphsLoaded();
  }, [readerFlow, loading, chapter?.id, paraTotal, ensureChapterParagraphsLoaded]);

  // Scroll progress + auto-load near bottom (scroll mode safety net)
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const onScroll = () => {
      if (ignoreScrollPersistRef.current) return;
      // Freeze live % after resume until the reader moves — avoids 17%→16% flash
      // from residual layout/scroll events, and blocks ratchet-back saves.
      if (!allowProgressPersistRef.current) return;
      updateScrollFrac();
      schedulePersistProgress();
      if (readerFlow === "scroll" && el.scrollTop + el.clientHeight >= el.scrollHeight - 400) {
        void loadMoreParagraphs();
      }
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [
    readerFlow,
    updateScrollFrac,
    loadMoreParagraphs,
    schedulePersistProgress,
    chapter?.id,
  ]);

  // Unlock progress writes only on real reader input — not on programmatic resume scroll.
  useEffect(() => {
    const el = bodyRef.current;
    if (!el || loading) return;
    const unlock = () => noteUserMovedProgress();
    el.addEventListener("wheel", unlock, { passive: true });
    el.addEventListener("pointerdown", unlock);
    return () => {
      el.removeEventListener("wheel", unlock);
      el.removeEventListener("pointerdown", unlock);
    };
  }, [noteUserMovedProgress, chapter?.id, loading]);

  // P4 — reduced-motion preference (live).
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      const on = mq.matches;
      setReducedMotion(on);
      if (on) setAutoScrollState("idle");
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Leaving Scroll mode must not fight Book page snaps (only on transition into Book).
  useEffect(() => {
    const prev = prevReaderFlowRef.current;
    prevReaderFlowRef.current = readerFlow;
    if (prev !== "paginated" && readerFlow === "paginated") {
      pendingAutoScrollStartRef.current = false;
      setAutoScrollState("idle");
    }
  }, [readerFlow]);

  // If Start was requested from Book, begin once Scroll flow is active.
  useEffect(() => {
    if (readerFlow !== "scroll" || !pendingAutoScrollStartRef.current) return;
    pendingAutoScrollStartRef.current = false;
    if (prefersReducedMotion()) {
      setReducedMotion(true);
      setAutoScrollState("idle");
      return;
    }
    noteUserMovedProgress();
    setAutoScrollState("running");
  }, [readerFlow, noteUserMovedProgress]);

  // Pause auto-scroll when selection / AI / overlays need the stream quiet.
  useEffect(() => {
    if (autoScrollState !== "running") return;
    if (
      selection ||
      ctxMenu ||
      aiOpen ||
      aiPopover ||
      noteDraft !== null ||
      fnPopup ||
      searchOpen ||
      charsOpen ||
      canonOpen ||
      visualOpen ||
      cmdOpen ||
      fontMenuOpen ||
      toolsOpen ||
      ttsState !== "idle"
    ) {
      setAutoScrollState("paused");
    }
  }, [
    autoScrollState,
    selection,
    ctxMenu,
    aiOpen,
    aiPopover,
    noteDraft,
    fnPopup,
    searchOpen,
    charsOpen,
    canonOpen,
    visualOpen,
    cmdOpen,
    fontMenuOpen,
    toolsOpen,
    ttsState,
  ]);

  // Manual wheel / pointer on the body pauses (user took control).
  useEffect(() => {
    if (autoScrollState !== "running") return;
    const el = bodyRef.current;
    if (!el) return;
    const pause = () => {
      if (autoScrollProgrammaticRef.current) return;
      setAutoScrollState("paused");
    };
    el.addEventListener("wheel", pause, { passive: true });
    el.addEventListener("pointerdown", pause);
    return () => {
      el.removeEventListener("wheel", pause);
      el.removeEventListener("pointerdown", pause);
    };
  }, [autoScrollState, chapter?.id]);

  // Native scrollTop crawl via rAF — keep compositor fallback (no custom GPU path).
  useEffect(() => {
    if (autoScrollState !== "running" || readerFlow !== "scroll" || loading) return;
    if (reducedMotion) {
      setAutoScrollState("idle");
      return;
    }

    let raf = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.048, Math.max(0, (now - last) / 1000));
      last = now;
      const el = bodyRef.current;
      if (!el) {
        raf = requestAnimationFrame(tick);
        return;
      }

      const max = Math.max(0, el.scrollHeight - el.clientHeight);
      if (max <= 8) {
        // Short / still-loading chapter: pull stream, or wait for layout.
        if (paragraphsRef.current.length < paraTotalRef.current) {
          void ensureChapterParagraphsLoaded();
        } else if (chapterIndex < chapters.length - 1) {
          const tNow = Date.now();
          if (tNow - autoScrollChapterLockRef.current >= AUTO_SCROLL_CHAPTER_MS) {
            autoScrollChapterLockRef.current = tNow;
            noteUserMovedProgress();
            goChapter(chapterIndex + 1, "start");
          }
        } else {
          setAutoScrollState("idle");
          return;
        }
        raf = requestAnimationFrame(tick);
        return;
      }

      const delta = autoScrollSpeed * dt;
      const next = el.scrollTop + delta;
      autoScrollProgrammaticRef.current = true;
      if (next >= max - 0.5) {
        el.scrollTop = max;
        // Allow the scroll listener to see the final position.
        queueMicrotask(() => {
          autoScrollProgrammaticRef.current = false;
        });
        if (paragraphsRef.current.length < paraTotalRef.current) {
          void loadMoreParagraphs();
          void ensureChapterParagraphsLoaded();
        } else if (chapterIndex >= chapters.length - 1) {
          setAutoScrollState("idle");
          return;
        } else {
          const tNow = Date.now();
          if (tNow - autoScrollChapterLockRef.current >= AUTO_SCROLL_CHAPTER_MS) {
            autoScrollChapterLockRef.current = tNow;
            noteUserMovedProgress();
            goChapter(chapterIndex + 1, "start");
          }
        }
      } else {
        el.scrollTop = next;
        queueMicrotask(() => {
          autoScrollProgrammaticRef.current = false;
        });
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      autoScrollProgrammaticRef.current = false;
    };
  }, [
    autoScrollState,
    readerFlow,
    loading,
    reducedMotion,
    autoScrollSpeed,
    chapterIndex,
    chapters.length,
    goChapter,
    loadMoreParagraphs,
    ensureChapterParagraphsLoaded,
    noteUserMovedProgress,
    chapter?.id,
  ]);

  // Debounced persist when in-chapter position / chapter index changes after ready.
  useEffect(() => {
    if (loading || !persistReadyRef.current) return;
    if (!allowProgressPersistRef.current) return;
    schedulePersistProgress();
  }, [scrollFrac, chapterIndex, loading, schedulePersistProgress]);

  // Flush on app hide / close (Tauri webview + browser).
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") {
        void flushProgress();
      }
    };
    const onPageHide = () => {
      void flushProgress();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [flushProgress]);

  // Flush immediately when leaving the reader (unmount).
  useEffect(() => {
    return () => {
      clearProgressTimer();
      void persistProgressNow();
    };
  }, [clearProgressTimer, persistProgressNow]);

  const highlightedIds = useMemo(() => {
    const set = new Set<string>();
    for (const h of highlights) set.add(h.paragraphId);
    return set;
  }, [highlights]);

  const onMouseUp = useCallback(
    (e: ReactMouseEvent) => {
      // Right-click is handled by onContextMenu; don't clear / reposition on button 2.
      if (e.button !== 0) return;

      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target?.closest(".selection-toolbar, .note-sheet, .fn-popup, .fn-ref, .reader-context-menu")) {
        return;
      }

      const next = readSelectionInBody(bodyRef.current);
      setSelection(next);
    },
    [],
  );

  const closeCtxMenu = useCallback(() => setCtxMenu(null), []);

  const onContextMenu = useCallback(
    (e: ReactMouseEvent) => {
      // Snapshot selection *before* preventDefault / UI side effects — some
      // hosts clear or collapse the range once the native menu is suppressed.
      const live = readSelectionInBody(bodyRef.current);
      const prior =
        selection?.text?.trim()
          ? selection
          : null;
      const captured = live ?? prior;

      e.preventDefault();
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target?.closest(".selection-toolbar, .note-sheet, .fn-popup, .fn-ref, .reader-context-menu")) {
        return;
      }

      setFnPopup(null);
      setFontMenuOpen(false);
      setToolsOpen(false);

      if (captured?.text?.trim()) {
        setSelection(captured);
        setCtxMenu({
          x: e.clientX,
          y: e.clientY,
          mode: "selection",
          paragraphId: captured.paragraphId,
        });
        return;
      }

      const paraEl = target?.closest("[data-paragraph-id]") as HTMLElement | null;
      setSelection(null);
      setCtxMenu({
        x: e.clientX,
        y: e.clientY,
        mode: "empty",
        paragraphId: paraEl?.dataset.paragraphId,
      });
    },
    [selection],
  );

  const addHighlight = async () => {
    if (!selection || !chapter) return;
    const snap = selection;
    setSelection(null);
    window.getSelection()?.removeAllRanges();
    setCtxMenu(null);
    await db.addHighlight({
      id: createHighlightId(),
      bookId: book.id,
      chapterId: chapter.id,
      paragraphId: snap.paragraphId,
      startOffset: snap.startOffset,
      endOffset: snap.endOffset,
      text: snap.text,
      color: "#d4af55",
      createdAt: Date.now(),
    });
    setHighlights(await db.listHighlights(book.id, chapter.id));
  };

  const saveNote = async () => {
    if (!selection || !chapter || !noteDraft?.trim()) {
      setNoteDraft(null);
      return;
    }
    const now = Date.now();
    await db.addNote({
      id: createNoteId(),
      bookId: book.id,
      chapterId: chapter.id,
      paragraphId: selection.paragraphId,
      startOffset: selection.startOffset,
      endOffset: selection.endOffset,
      quote: selection.text,
      body: noteDraft.trim(),
      createdAt: now,
      updatedAt: now,
    });
    setNotes(await db.listNotes(book.id));
    setNoteDraft(null);
    setSelection(null);
    window.getSelection()?.removeAllRanges();
  };

  const addBookmark = async (paragraphId?: string | null) => {
    if (!chapter) return;
    await db.addBookmark({
      id: createBookmarkId(),
      bookId: book.id,
      chapterId: chapter.id,
      paragraphId: paragraphId ?? selection?.paragraphId ?? paragraphs[0]?.id,
      label: chapter.title,
      createdAt: Date.now(),
    });
    setSelection(null);
    setCtxMenu(null);
  };

  const refreshNotes = useCallback(async () => {
    setNotes(await db.listNotes(book.id));
  }, [db, book.id]);

  const openAiPopover = (seed: AiSeed) => {
    if (!selection) {
      openAi(seed);
      setCtxMenu(null);
      return;
    }
    setAiOpen(false);
    setAiSeed(undefined);
    setAiContextSnap({
      selection: selection.text,
      focusParagraphId: selection.paragraphId,
    });
    setAiPopover({
      seed,
      selection: selection.text,
      focusParagraphId: selection.paragraphId,
      x: selection.x,
      y: selection.y,
    });
    setSelection(null);
    window.getSelection()?.removeAllRanges();
    setCtxMenu(null);
  };

  const lockSceneFromSelection = async () => {
    if (!selection || !chapter) return;
    const sel = selection;
    setSelection(null);
    window.getSelection()?.removeAllRanges();
    setVisualFlash(t(locale, "visualGenerating"));
    setVisualOpen(true);
    try {
      const { image } = await generateSceneFromSelection(db, book.id, {
        text: sel.text,
        chapterId: chapter.id,
        paragraphId: sel.paragraphId,
      });
      await refreshVisualBible();
      setVisualFlash(
        image.mocked ? t(locale, "visualSceneMocked") : t(locale, "visualSceneSaved"),
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setVisualFlash(
        msg === "style_lock_required" ? t(locale, "visualSceneNeedLock") : msg,
      );
    }
  };

  const illustrateCurrentChapter = useCallback(async () => {
    if (!chapter || illustrateBusy) return;
    setIllustrateBusy(true);
    setVisualFlash(t(locale, "visualGenerating"));
    try {
      const { image } = await generateChapterIllustration(db, book.id, chapter, {
        preferredLanguage: locale,
        bookTitle: book.title,
        paragraphs,
      });
      await refreshVisualBible();
      setVisualFlash(
        image.mocked ? t(locale, "visualDynamicMocked") : t(locale, "visualDynamicSaved"),
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg === "style_lock_required") {
        setVisualFlash(t(locale, "visualSceneNeedLock"));
        setVisualOpen(true);
      } else if (msg === "chapter_empty") {
        setVisualFlash(t(locale, "visualDynamicEmpty"));
      } else {
        setVisualFlash(msg);
      }
    } finally {
      setIllustrateBusy(false);
    }
  }, [
    chapter,
    illustrateBusy,
    locale,
    db,
    book.id,
    book.title,
    paragraphs,
    refreshVisualBible,
  ]);

  const commands: CommandItem[] = useMemo(
    () => [
      {
        id: "search",
        label: t(locale, "cmdSearch"),
        hint: "⌘F",
        run: () => setSearchOpen(true),
      },
      {
        id: "characters",
        label: t(locale, "cmdCharacters"),
        hint: "⌘⇧C",
        run: () => setCharsOpen(true),
      },
      {
        id: "canon",
        label: t(locale, "cmdCanon"),
        hint: "⌘⇧T",
        run: () => setCanonOpen(true),
      },
      ...(ILLUSTRATIONS_UI_ENABLED
        ? [
            {
              id: "visual",
              label: t(locale, "cmdVisual"),
              hint: "⌘⇧V",
              run: () => setVisualOpen(true),
            },
            {
              id: "illustrate-chapter",
              label: t(locale, "visualIllustrateChapter"),
              run: () => void illustrateCurrentChapter(),
            },
          ]
        : []),
      {
        id: "open-ai",
        label: t(locale, "cmdOpenAi"),
        hint: "⌘J",
        run: () => openAi({ kind: "ask" }),
      },
      {
        id: "next-chapter",
        label: t(locale, "cmdNextChapter"),
        hint: "⌘→",
        run: () => goChapter(chapterIndex + 1, "start"),
      },
      {
        id: "prev-chapter",
        label: t(locale, "cmdPrevChapter"),
        hint: "⌘←",
        run: () => goChapter(chapterIndex - 1, "start"),
      },
      {
        id: "tts-listen",
        label: t(locale, "cmdTtsListen"),
        hint: "⌘⇧L",
        run: () => void startChapterTts(),
      },
      {
        id: "auto-scroll",
        label: t(locale, "cmdAutoScroll"),
        hint: "⌘⇧A",
        run: () => toggleAutoScroll(),
      },
      ...(ttsState !== "idle"
        ? [
            {
              id: "tts-stop",
              label: t(locale, "cmdTtsStop"),
              hint: "Esc",
              run: () => stopTts(),
            },
          ]
        : []),
      ...(autoScrollState !== "idle"
        ? [
            {
              id: "auto-scroll-stop",
              label: t(locale, "cmdAutoScrollStop"),
              hint: "Esc",
              run: () => stopAutoScroll(),
            },
          ]
        : []),
      ...(selection
        ? [
            {
              id: "explain-sel",
              label: t(locale, "cmdExplainSelection"),
              run: () => openAiPopover({ kind: "explain" as const }),
            },
            {
              id: "ask-sel",
              label: t(locale, "cmdAskSelection"),
              run: () => openAiPopover({ kind: "ask" as const }),
            },
          ]
        : []),
    ],
    [
      locale,
      openAi,
      goChapter,
      chapterIndex,
      selection,
      illustrateCurrentChapter,
      startChapterTts,
      stopTts,
      ttsState,
      toggleAutoScroll,
      stopAutoScroll,
      autoScrollState,
    ],
  );

  const ctxMenuItems = useMemo((): ReaderContextMenuItem[] => {
    if (!ctxMenu) return [];
    const finish = (fn: () => void) => {
      fn();
      setCtxMenu(null);
    };

    if (ctxMenu.mode === "selection") {
      return [
        {
          id: "copy",
          label: t(locale, "copy"),
          onSelect: () =>
            finish(() => {
              const text = selection?.text?.trim();
              if (!text) return;
              void navigator.clipboard.writeText(text).catch(() => undefined);
            }),
        },
        {
          id: "explain",
          label: t(locale, "explain"),
          onSelect: () => openAiPopover({ kind: "explain" }),
        },
        {
          id: "web-translate",
          label: t(locale, "ctxWebTranslate"),
          onSelect: () =>
            finish(() => {
              const text = selection?.text?.trim() ?? "";
              if (!text) return;
              const title = t(locale, "sideWebTranslateTitle");
              const anchor = selection ? { x: selection.x, y: selection.y } : null;
              void closeLibrisWebWindows();
              setWebTool({
                kind: "translate",
                url: buildWebTranslateUrl(text, locale),
                title,
                query: sanitizeWebQuery(text),
                x: anchor?.x ?? window.innerWidth / 2,
                y: anchor?.y ?? window.innerHeight / 3,
              });
              clearSelection();
            }),
        },
        {
          id: "local-translate",
          label: t(locale, "ctxLocalTranslate"),
          onSelect: () =>
            finish(() => {
              const text = selection?.text?.trim() ?? "";
              if (!text) return;
              setLocalTranslate({
                text,
                x: selection?.x ?? window.innerWidth / 2,
                y: selection?.y ?? window.innerHeight / 3,
              });
              clearSelection();
            }),
        },
        {
          id: "note",
          label: t(locale, "note"),
          onSelect: () =>
            finish(() => {
              setNoteDraft("");
            }),
        },
        {
          id: "highlight",
          label: t(locale, "highlight"),
          onSelect: () => void addHighlight(),
        },
        {
          id: "listen",
          label: t(locale, "ttsListenSelection"),
          onSelect: () => void startSelectionTts(),
        },
        {
          id: "search",
          label: t(locale, "ctxSearchInBook"),
          onSelect: () =>
            finish(() => {
              const q = selection?.text?.trim() ?? "";
              if (q) setSearchQuery(q);
              setSearchOpen(true);
              clearSelection();
            }),
        },
        {
          id: "search-google",
          label: t(locale, "ctxSearchInGoogle"),
          separatorBefore: true,
          onSelect: () =>
            finish(() => {
              const q = selection?.text?.trim() ?? "";
              if (!q) return;
              const query = sanitizeWebQuery(q);
              // Always in-app side panel — never a separate OS window.
              void closeLibrisWebWindows();
              setWebTool({
                kind: "search",
                url: googleSearchUrl(query),
                title: t(locale, "sideWebSearchTitle"),
                query,
              });
              clearSelection();
            }),
        },
      ];
    }

    return [
      {
        id: "listen-from",
        label: t(locale, "ctxListenFromHere"),
        onSelect: () =>
          finish(() => void startChapterTts(ctxMenu.paragraphId ?? null)),
      },
      {
        id: "bookmark-here",
        label: t(locale, "ctxBookmarkHere"),
        onSelect: () => void addBookmark(ctxMenu.paragraphId),
      },
      {
        id: "prev-chapter",
        label: t(locale, "prevChapter"),
        disabled: chapterIndex <= 0,
        separatorBefore: true,
        onSelect: () => finish(() => goChapter(chapterIndex - 1, "start")),
      },
      {
        id: "next-chapter",
        label: t(locale, "nextChapter"),
        disabled: chapterIndex >= chapters.length - 1,
        onSelect: () => finish(() => goChapter(chapterIndex + 1, "start")),
      },
    ];
  }, [
    ctxMenu,
    locale,
    selection,
    chapterIndex,
    chapters.length,
    goChapter,
    startSelectionTts,
    startChapterTts,
    clearSelection,
    openAiPopover,
    addHighlight,
    addBookmark,
  ]);
  return (
    <div
      ref={readerRef}
      className={`reader${chromeHidden ? " reader--immersive" : ""}${
        chromeHidden && chromePeek ? " reader--peek" : ""
      }`}
      data-reader-paper={readerPaper}
      data-reader-width={readerWidthFull ? "full" : "measure"}
      data-reader-flow={readerFlow}
      data-line-height={lineHeight}
      data-reading-profile={readingProfile}
      style={readerTypoStyle}
      onTouchStart={chromeHidden ? bumpChromePeek : undefined}
    >
      <header className="reader-top">
        <Button variant="ghost" onClick={() => void leaveReader()}>
          {t(locale, "backToLibrary")}
        </Button>
        <div className="reader-top-center">
          <h1>{book.title}</h1>
          <div className="reader-top-progress" aria-hidden>
            <span style={{ width: `${percent}%` }} />
          </div>
        </div>
        <div className="reader-top-actions">
          <Button variant="ghost" onClick={() => { stopAutoScroll(); stopTts(); void flushProgress().then(saved => { if (saved) onSpeedMode(); }); }}>{locale === "ru" ? "Быстрое чтение" : "Speed reading"}</Button>
          <Button variant="ghost" title={locale === "ru" ? "Классический книжный разворот" : "Classic book spread"}
            onClick={() => void flushProgress().then(saved => { if (saved) onIceMode(); })}>{locale === "ru" ? "Классический" : "Classic"}</Button>
          <div className="reader-tools-wrap">
            <IconButton
              title={t(locale, "bookTools")}
              aria-label={t(locale, "bookToolsAria")}
              aria-expanded={toolsOpen}
              aria-haspopup="menu"
              className={
                toolsOpen ||
                ttsState !== "idle" ||
                ttsBarOpen ||
                autoScrollState !== "idle" ||
                autoScrollBarOpen ||
                searchOpen ||
                charsOpen ||
                canonOpen ||
                visualOpen
                  ? "active"
                  : undefined
              }
              onClick={() => {
                setFontMenuOpen(false);
                setToolsOpen((v) => !v);
              }}
            >
              <IconReaderTools />
            </IconButton>
            {toolsOpen && (
              <div className="reader-tools-menu libris-panel" role="menu" aria-label={t(locale, "bookTools")}>
                <button
                  type="button"
                  role="menuitem"
                  className={ttsState !== "idle" || ttsBarOpen ? "active" : undefined}
                  onClick={() => {
                    setToolsOpen(false);
                    if (ttsState !== "idle") {
                      stopTts();
                      return;
                    }
                    if (ttsBarOpen) {
                      dismissTtsBar();
                      return;
                    }
                    void startChapterTts();
                  }}
                >
                  {t(locale, "ttsListen")}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={autoScrollState !== "idle" || autoScrollBarOpen ? "active" : undefined}
                  onClick={() => {
                    setToolsOpen(false);
                    if (autoScrollState !== "idle") {
                      stopAutoScroll();
                      return;
                    }
                    if (autoScrollBarOpen) {
                      setAutoScrollBarOpen(false);
                      return;
                    }
                    setAutoScrollBarOpen(true);
                    startAutoScroll();
                  }}
                >
                  {t(locale, "autoScroll")}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setToolsOpen(false);
                    setSearchOpen(true);
                  }}
                >
                  {t(locale, "searchBook")}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setToolsOpen(false);
                    setCharsOpen(true);
                  }}
                >
                  {t(locale, "characters")}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setToolsOpen(false);
                    setCanonOpen(true);
                  }}
                >
                  {t(locale, "canon")}
                </button>
                {ILLUSTRATIONS_UI_ENABLED && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsOpen(false);
                      setVisualOpen(true);
                    }}
                  >
                    {t(locale, "visual")}
                  </button>
                )}
              </div>
            )}
          </div>
          <IconButton
            title={t(locale, "focusMode")}
            aria-label={t(locale, "focusModeAria")}
            aria-pressed={chromeHidden}
            className={`reader-focus-btn${chromeHidden ? " active" : ""}`}
            onClick={toggleImmersiveFullscreen}
          >
            <IconReaderFocus />
          </IconButton>
          <IconButton
            title={t(locale, "bookmarkChapter")}
            aria-label={t(locale, "bookmarkChapterAria")}
            onClick={() => void addBookmark()}
          >
            <IconReaderBookmark />
          </IconButton>
        </div>
      </header>
      {progressError && <div className="reader-save-error" role="alert">
        <span>{locale === "ru" ? "Не удалось сохранить место чтения. Повторите сохранение перед выходом." : "Could not save your reading position. Retry before leaving."}</span>
        <Button variant="secondary" onClick={() => void flushProgress()}>{locale === "ru" ? "Повторить сохранение" : "Retry saving"}</Button>
      </div>}

      <div
        className="reader-body"
        ref={bodyRef}
        onMouseUp={onMouseUp}
        onContextMenu={onContextMenu}
        onScroll={() => {
          setFnPopup(null);
          setCtxMenu(null);
          if (noteDraft === null) setSelection(null);
        }}
        onClick={(e) => {
          if (!(e.target as HTMLElement).closest?.(".fn-ref, .fn-popup")) {
            setFnPopup(null);
          }
        }}
      >
        {loadError ? (
          <article className="reader-article" lang={locale}>
            <p className="reader-loading reader-error">{loadError}</p>
            <p className="reader-loading">
              <Button variant="secondary" onClick={() => void leaveReader()}>
                {t(locale, "backToLibraryLong")}
              </Button>
            </p>
          </article>
        ) : loading || !chapter ? (
          <article className="reader-article" lang={locale}>
            <p className="reader-loading">{t(locale, "openingChapter")}</p>
          </article>
        ) : (
          <article className="reader-article" lang={locale} style={{ fontSize: `${fontScale}em` }}>
            <p className="chapter-kicker">
              {chapters.length > 1
                ? tf(locale, "chapterOf", { n: chapter.index + 1, total: chapters.length })
                : tf(locale, "chapterOnly", { n: chapter.index + 1 })}
            </p>
            <h2 className="chapter-title">{chapter.title}</h2>
            {ILLUSTRATIONS_UI_ENABLED && (
              <div className="chapter-visual-actions">
                <Button
                  className="reader-illustrate"
                  variant="secondary"
                  disabled={illustrateBusy || loading}
                  onClick={() => void illustrateCurrentChapter()}
                >
                  {illustrateBusy
                    ? t(locale, "visualGenerating")
                    : t(locale, "visualIllustrateChapter")}
                </Button>
              </div>
            )}
            {ILLUSTRATIONS_UI_ENABLED && chapterPlates.length > 0 && (
              <div className="chapter-plates" aria-label={t(locale, "visualChapterPlate")}>
                {chapterPlates.slice(0, 3).map((plate) => (
                  <figure key={plate.id} className="chapter-plate">
                    {plate.assetId && (
                      <img src={plate.assetId} alt={t(locale, "visualChapterPlate")} />
                    )}
                  </figure>
                ))}
              </div>
            )}
            {paragraphs.map((p) => (
              <p
                key={p.id}
                className={`paragraph${highlightedIds.has(p.id) ? " highlighted" : ""}${
                  flashParaId === p.id ? " search-hit-flash" : ""
                }${ttsActiveParaId === p.id ? " tts-active" : ""}`}
                data-paragraph-id={p.id}
              >
                {splitFootnoteRefs(p.text).map((part, i) =>
                  part.kind === "text" ? (
                    <span key={i}>{part.text}</span>
                  ) : (
                    <button
                      key={i}
                      type="button"
                      className="fn-ref"
                      aria-label={`${t(locale, "footnote")} ${part.marker}`}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setSelection(null);
                        const fn = footnoteIndex.get(part.key);
                        const rect = (e.currentTarget as HTMLButtonElement).getBoundingClientRect();
                        const host = bodyRef.current?.getBoundingClientRect();
                        setFnPopup({
                          label: part.marker,
                          body: fn?.body?.trim() || t(locale, "footnoteMissing"),
                          x: rect.left + rect.width / 2 - (host?.left ?? 0),
                          y: rect.top - (host?.top ?? 0) + (bodyRef.current?.scrollTop ?? 0),
                        });
                      }}
                    >
                      {part.marker}
                    </button>
                  ),
                )}
              </p>
            ))}
            {readerFlow === "paginated" && paragraphs.length < paraTotal && (
              <div className="reader-more">
                <Button variant="secondary" onClick={() => void loadMoreParagraphs()}>
                  {tf(locale, "showMoreLeft", { n: paraTotal - paragraphs.length })}
                </Button>
              </div>
            )}
            {readerFlow === "scroll" && paragraphs.length < paraTotal && (
              <p className="reader-stream-loading" aria-live="polite">
                {t(locale, "streamLoadingMore")}
              </p>
            )}
            {readerFlow === "scroll" &&
              paragraphs.length >= paraTotal &&
              paraTotal > 0 &&
              chapterIndex < chapters.length - 1 && (
                <div className="reader-stream-continue">
                  <Button
                    variant="secondary"
                    onClick={() => goChapter(chapterIndex + 1, "start")}
                  >
                    {t(locale, "continueNextChapter")}
                  </Button>
                </div>
              )}
          </article>
        )}

        {selection && noteDraft === null && !ctxMenu && (
          <div
            className="selection-toolbar"
            style={{
              left: selection.x,
              top: selection.y,
              transform: "translate(-50%, -100%)",
            }}
            onMouseDown={(e) => e.preventDefault()}
          >
            <button type="button" onClick={() => void startSelectionTts()}>
              {t(locale, "ttsListenSelection")}
            </button>
            <button type="button" onClick={() => openAiPopover({ kind: "explain" })}>
              {t(locale, "explain")}
            </button>
            <button type="button" onClick={() => openAiPopover({ kind: "translate" })}>
              {t(locale, "aiTranslate")}
            </button>
            <button type="button" onClick={() => openAiPopover({ kind: "summarize" })}>
              {t(locale, "summarize")}
            </button>
            <button type="button" onClick={() => openAiPopover({ kind: "ask" })}>
              {t(locale, "ask")}
            </button>
            {ILLUSTRATIONS_UI_ENABLED && (
              <button type="button" onClick={() => void lockSceneFromSelection()}>
                {t(locale, "visualSceneFromSelection")}
              </button>
            )}
            <button type="button" onClick={() => setNoteDraft("")}>
              {t(locale, "note")}
            </button>
            <button type="button" onClick={() => void addHighlight()}>
              {t(locale, "highlight")}
            </button>
            <button
              type="button"
              className="selection-toolbar-close"
              aria-label={t(locale, "selectionToolbarCloseAria")}
              title={t(locale, "close")}
              onClick={clearSelection}
            >
              ×
            </button>
          </div>
        )}
        {fnPopup && (
          <div
            className="fn-popup libris-panel"
            style={{
              left: Math.min(
                Math.max(fnPopup.x, 120),
                (bodyRef.current?.clientWidth ?? 400) - 120,
              ),
              top: fnPopup.y,
              transform: "translate(-50%, calc(-100% - 8px))",
            }}
            role="dialog"
            aria-label={t(locale, "footnote")}
          >
            <header className="fn-popup-head">
              <span>{t(locale, "footnote")} {fnPopup.label}</span>
              <button type="button" className="fn-popup-close" onClick={() => setFnPopup(null)}>
                ✕
              </button>
            </header>
            <p className="fn-popup-body">{fnPopup.body}</p>
          </div>
        )}
      </div>

      {(ttsBarOpen || ttsState !== "idle") && (
        <ReaderTtsBar
          locale={locale}
          supported={isTtsSupported()}
          state={ttsState}
          rate={ttsRate}
          error={ttsError}
          onPlay={() => void startChapterTts()}
          onPause={() => ttsSessionRef.current?.pause()}
          onResume={() => ttsSessionRef.current?.resume()}
          onStop={stopTts}
          onDismiss={dismissTtsBar}
          onRateChange={onTtsRateChange}
          onDismissError={() => setTtsError(null)}
        />
      )}

      {(autoScrollBarOpen || autoScrollState !== "idle") && (
        <ReaderAutoScrollBar
          locale={locale}
          state={autoScrollState}
          speedPxPerSec={autoScrollSpeed}
          scrollMode={readerFlow === "scroll"}
          reducedMotion={reducedMotion}
          onStart={startAutoScroll}
          onPause={pauseAutoScroll}
          onResume={resumeAutoScroll}
          onStop={stopAutoScroll}
          onSpeedChange={onAutoScrollSpeedChange}
          onFaster={onAutoScrollFaster}
          onSlower={onAutoScrollSlower}
        />
      )}

      <footer className="reader-chrome">
        <Button
          variant="ghost"
          data-font-menu-trigger
          aria-label={t(locale, "fontMenuAria")}
          aria-expanded={fontMenuOpen}
          onClick={() => {
            setToolsOpen(false);
            setFontMenuOpen((v) => !v);
          }}
        >
          Aa
        </Button>
        <div className="chrome-center">
          <Button
            variant="ghost"
            disabled={chapterIndex <= 0}
            aria-label={t(locale, "cmdPrevChapter")}
            onClick={() => goChapter(chapterIndex - 1, "start")}
          >
            {t(locale, "prevChapter")}
          </Button>
          <div className="chrome-progress">
            <span className="chrome-pct">{Math.round(percent)}%</span>
            <div
              className="chrome-progress-bar"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(percent)}
              aria-label={t(locale, "progress")}
            >
              <span style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
            </div>
          </div>
          <Button
            variant="ghost"
            disabled={chapterIndex >= chapters.length - 1}
            aria-label={t(locale, "cmdNextChapter")}
            onClick={() => goChapter(chapterIndex + 1, "start")}
          >
            {t(locale, "nextChapter")}
          </Button>
        </div>
        <Button
          variant="ai"
          className={aiOpen || aiPopover ? "active" : ""}
          onClick={() => {
            if (aiOpen || aiPopover) {
              setAiOpen(false);
              setAiSeed(undefined);
              setAiPopover(null);
            } else {
              openAi({ kind: "ask" });
            }
          }}
        >
          ✦ AI
        </Button>
      </footer>

      {fontMenuOpen && (
        <div className="font-menu libris-panel">
          <div className="font-menu-row">
            <Button variant="ghost" onClick={() => bumpFont(-FONT_STEP)}>
              A−
            </Button>
            <Button variant="ghost" onClick={() => setFontScale(FONT_DEFAULT)}>
              {t(locale, "fontReset")}
            </Button>
            <Button variant="ghost" onClick={() => bumpFont(FONT_STEP)}>
              A+
            </Button>
          </div>
          <div className="font-menu-width" role="group" aria-label={t(locale, "readingProfile")}>
            <p className="font-menu-label">{t(locale, "readingProfile")}</p>
            <div className="font-menu-profiles">
              {READING_TYPOGRAPHY_PROFILES.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`flow-chip${readingProfile === opt.id ? " active" : ""}`}
                  aria-pressed={readingProfile === opt.id}
                  onClick={() => setReadingProfile(opt.id)}
                >
                  {t(locale, opt.labelKey)}
                </button>
              ))}
            </div>
          </div>
          <ReaderTypographyControls
            locale={locale}
            overrides={typoOverrides}
            onChange={setTypoOverrides}
            onResetToProfile={() => setTypoOverrides(emptyTypographyOverrides())}
          />
          <div className="font-menu-width" role="group" aria-label={t(locale, "lineHeight")}>
            <p className="font-menu-label">{t(locale, "lineHeight")}</p>
            <div className="font-menu-flow-row">
              {LINE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`flow-chip${lineHeight === opt.id && typoOverrides.lineHeight == null ? " active" : ""}`}
                  aria-pressed={lineHeight === opt.id && typoOverrides.lineHeight == null}
                  onClick={() => {
                    setLineHeight(opt.id);
                    setTypoOverrides((prev) => {
                      if (prev.lineHeight == null) return prev;
                      const next = { ...prev };
                      delete next.lineHeight;
                      return next;
                    });
                  }}
                >
                  {t(locale, opt.labelKey)}
                </button>
              ))}
            </div>
          </div>
          <div className="font-menu-width" role="group" aria-label={t(locale, "readingFlow")}>
            <p className="font-menu-label">{t(locale, "readingFlow")}</p>
            <div className="font-menu-flow-row">
              {FLOW_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`flow-chip${readerFlow === opt.id ? " active" : ""}`}
                  aria-pressed={readerFlow === opt.id}
                  onClick={() => onReaderFlowChange(opt.id)}
                >
                  {t(locale, opt.labelKey)}
                </button>
              ))}
            </div>
          </div>
          <div className="font-menu-width font-menu-autoscroll" role="group" aria-label={t(locale, "autoScroll")}>
            <p className="font-menu-label">{t(locale, "autoScrollMenu")}</p>
            <div className="font-menu-autoscroll-row">
              {autoScrollState === "running" ? (
                <Button variant="ghost" onClick={pauseAutoScroll}>
                  ⏸ {t(locale, "autoScrollPause")}
                </Button>
              ) : autoScrollState === "paused" ? (
                <Button variant="ghost" onClick={resumeAutoScroll}>
                  ▶ {t(locale, "autoScrollResume")}
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setAutoScrollBarOpen(true);
                    startAutoScroll();
                  }}
                  disabled={reducedMotion}
                >
                  ▶ {t(locale, "autoScrollStart")}
                </Button>
              )}
              {autoScrollState !== "idle" && (
                <Button variant="ghost" onClick={stopAutoScroll}>
                  ■ {t(locale, "autoScrollStop")}
                </Button>
              )}
              <Button variant="ghost" onClick={onAutoScrollSlower} aria-label={t(locale, "autoScrollSlower")}>
                −
              </Button>
              <Button variant="ghost" onClick={onAutoScrollFaster} aria-label={t(locale, "autoScrollFaster")}>
                +
              </Button>
              <Button
                variant="ghost"
                onClick={() => setAutoScrollBarOpen((v) => !v)}
                aria-pressed={autoScrollBarOpen || autoScrollState !== "idle"}
              >
                {t(locale, "autoScroll")}
              </Button>
            </div>
            <p className="reader-autoscroll-hint">
              {reducedMotion
                ? t(locale, "autoScrollReducedMotion")
                : readerFlow === "scroll"
                  ? t(locale, "autoScrollHint")
                  : t(locale, "autoScrollBookHint")}
            </p>
          </div>
          <div className="font-menu-width" role="group" aria-label={t(locale, "textWidth")}>
            <div className="font-menu-field-head">
              <p className="font-menu-label">{t(locale, "textWidth")}</p>
              <span className="font-menu-field-value" aria-live="polite">
                {readerWidthFull
                  ? t(locale, "widthFull")
                  : `${Math.round(clampReaderWidthFrac(readerWidthFrac) * 100)}%`}
              </span>
            </div>
            <div className="font-menu-width-slider">
              <span className="font-menu-width-end" aria-hidden>
                {t(locale, "widthNarrower")}
              </span>
              <input
                className="font-menu-range"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={clampReaderWidthFrac(readerWidthFrac)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(clampReaderWidthFrac(readerWidthFrac) * 100)}
                aria-valuetext={
                  readerWidthFull
                    ? t(locale, "widthFull")
                    : t(locale, "widthSliderHint")
                }
                aria-label={t(locale, "textWidth")}
                onChange={(e) => setReaderWidthFrac(clampReaderWidthFrac(Number(e.target.value)))}
              />
              <span className="font-menu-width-end" aria-hidden>
                {t(locale, "widthWider")}
              </span>
            </div>
          </div>
          <div className="font-menu-papers">
            {PAPER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`paper-chip${readerPaper === opt.id ? " active" : ""}`}
                onClick={() => onReaderPaperChange(opt.id)}
              >
                {t(locale, opt.labelKey)}
              </button>
            ))}
          </div>
        </div>
      )}

      {ctxMenu && ctxMenuItems.length > 0 && (
        <ReaderContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          items={ctxMenuItems}
          ariaLabel={t(locale, "ctxMenuAria")}
          onClose={closeCtxMenu}
        />
      )}

      {noteDraft !== null && selection && (
        <div className="note-sheet libris-panel" role="dialog" aria-label={t(locale, "addNoteTitle")}>
          <header className="note-sheet-head">
            <h3>{t(locale, "note")}</h3>
          </header>
          <blockquote className="note-quote">“{selection.text}”</blockquote>
          <textarea
            autoFocus
            rows={3}
            placeholder={t(locale, "notePlaceholder")}
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
          />
          <div className="note-actions">
            <Button variant="ghost" onClick={() => setNoteDraft(null)}>
              {t(locale, "cancel")}
            </Button>
            <Button onClick={() => void saveNote()} disabled={!noteDraft.trim()}>
              {t(locale, "saveNote")}
            </Button>
          </div>
        </div>
      )}

      {cmdOpen && (
        <CommandPalette
          locale={locale}
          commands={commands}
          onClose={() => setCmdOpen(false)}
        />
      )}

      <SearchOverlay
        locale={locale}
        open={searchOpen}
        title={t(locale, "searchBook")}
        spoilerBoundLabel={
          searchMaxChapter == null
            ? t(locale, "searchSpoilerFull")
            : tf(locale, "searchSpoilerBound", { n: searchMaxChapter + 1 })
        }
        placeholder={t(locale, "searchPlaceholder")}
        hits={searchHits}
        searching={searching}
        query={searchQuery}
        onQueryChange={setSearchQuery}
        onClose={() => setSearchOpen(false)}
        onPick={jumpToHit}
      />

      <CharactersOverlay
        locale={locale}
        open={charsOpen}
        db={db}
        book={book}
        chapters={chapters}
        chapterIndex={chapterIndex}
        onClose={() => setCharsOpen(false)}
        onJumpToHit={jumpToHit}
      />

      <CanonOverlay
        locale={locale}
        open={canonOpen}
        db={db}
        book={book}
        chapters={chapters}
        chapterIndex={chapterIndex}
        onClose={() => setCanonOpen(false)}
      />

      {ILLUSTRATIONS_UI_ENABLED && (
        <VisualBibleOverlay
          locale={locale}
          open={visualOpen}
          db={db}
          book={book}
          chapters={chapters}
          chapter={chapter}
          notice={visualFlash}
          onBibleChanged={() => void refreshVisualBible()}
          onClose={() => {
            setVisualOpen(false);
            setVisualFlash(null);
            void refreshVisualBible();
          }}
        />
      )}

      {aiPopover && chapter && (
        <AiPopover
          db={db}
          book={book}
          chapter={chapter}
          chapterCount={chapters.length}
          chapters={chapters}
          percent={percent}
          paragraphs={paragraphs}
          notes={notes}
          selection={aiPopover.selection}
          focusParagraphId={aiPopover.focusParagraphId}
          seed={aiPopover.seed}
          anchor={{ x: aiPopover.x, y: aiPopover.y }}
          onClose={() => setAiPopover(null)}
          onNotesChanged={() => void refreshNotes()}
          onOpenFullPanel={() => {
            const snap = aiPopover;
            setAiPopover(null);
            setAiSeed(snap.seed);
            setAiOpen(true);
          }}
        />
      )}

      {webTool && (
        <WebToolOverlay
          tool={webTool}
          onClose={() => {
            setWebTool(null);
            void closeAllDockedWebviews();
            void closeLibrisWebWindows();
          }}
        />
      )}

      {localTranslate && (
        <LocalTranslatePopover
          state={localTranslate}
          locale={locale}
          onClose={() => setLocalTranslate(null)}
        />
      )}

      {aiOpen && chapter && (
        <AiPanel
          db={db}
          book={book}
          chapter={chapter}
          chapters={chapters}
          chapterCount={chapters.length}
          percent={percent}
          paragraphs={paragraphs}
          notes={notes}
          selection={selection?.text ?? aiContextSnap.selection}
          focusParagraphId={selection?.paragraphId ?? aiContextSnap.focusParagraphId}
          seed={aiSeed}
          onNotesChanged={() => void refreshNotes()}
          onMinimize={() => {
            const sel = selection?.text ?? aiContextSnap.selection ?? "";
            const focus = selection?.paragraphId ?? aiContextSnap.focusParagraphId;
            const seed: AiSeed = aiSeed ?? { kind: "ask" };
            setAiOpen(false);
            setAiSeed(undefined);
            setAiContextSnap({ selection: sel, focusParagraphId: focus });
            setAiPopover({
              seed,
              selection: sel,
              focusParagraphId: focus,
              x: typeof window !== "undefined" ? window.innerWidth - 220 : 400,
              y: typeof window !== "undefined" ? window.innerHeight - 480 : 120,
            });
          }}
          onClose={() => {
            setAiOpen(false);
            setAiSeed(undefined);
          }}
        />
      )}
    </div>
  );
}
