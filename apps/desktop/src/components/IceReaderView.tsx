import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from "react";
import { createBookmarkId, createHighlightId, createNoteId, type Bookmark, type Chapter, type Highlight, type Note, type Paragraph } from "@libris/core";
import { computeBookPercent, scrollFracFromBookPercent } from "@libris/reader";
import type { BookSearchHit } from "@libris/db";
import type { ReaderViewProps } from "./ReaderView";
import { AiPopover } from "./AiPopover";
import type { AiSeed } from "./AiPanel";
import { ReaderContextMenu, type ReaderContextMenuItem } from "./ReaderContextMenu";
import { SearchOverlay, useDebouncedValue } from "./SearchOverlay";
import { WebToolOverlay, type WebToolOverlayState } from "./WebToolOverlay";
import { LocalTranslatePopover, type LocalTranslatePopoverState } from "./LocalTranslatePopover";
import { loadLocale, t, tf } from "../lib/locale";
import { getAppFullscreen, setAppFullscreen } from "../lib/windowFullscreen";
import { ChapterTtsSession, isTtsSupported, loadTtsPrefs, type TtsPlaybackState } from "../lib/tts";
import { buildFootnoteIndex, splitFootnoteRefs } from "../lib/footnotes";
import { iceSpreadForOffset, icePageMetrics, icePageRange } from "../lib/icePagination";
import { readerKeyAction } from "../lib/readerKeyboard";
import {
  clampReaderWidthFrac,
  isReaderWidthFull,
  loadReaderWidthFrac,
  saveReaderWidthFrac,
} from "../lib/readerWidth";
import {
  buildWebTranslateUrl,
  closeLibrisWebWindows,
  googleSearchUrl,
  sanitizeWebQuery,
} from "../lib/webTools";
import { loadSpoilerMode } from "../lib/spoilerPrefs";
import "./ice-reader.css";

type Selection = {
  text: string;
  paragraphId: string;
  start: number;
  end: number;
  singleParagraph: boolean;
  /** Toolbar anchor, relative to `.ice-reader`. */
  x: number;
  y: number;
  place: "above" | "below";
  /** Viewport coords for web / local overlays. */
  clientX: number;
  clientY: number;
};

type CtxMenu = {
  x: number;
  y: number;
  mode: "selection" | "empty";
  paragraphId?: string;
};

export function IceReaderView({ db, book, readerFlow, onReaderFlowChange, onBack, initialJump, onJumpConsumed, onStandardMode, onSpeedMode }: ReaderViewProps & { onStandardMode: () => void; onSpeedMode: () => void }) {
  const locale = loadLocale();
  const tr = (ru: string, en: string) => locale === "ru" ? ru : en;
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [chapterIndex, setChapterIndex] = useState(0);
  const [paragraphs, setParagraphs] = useState<Paragraph[]>([]);
  const [loadedId, setLoadedId] = useState("");
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [page, setPage] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [chapterPages, setChapterPages] = useState(1);
  const [bookPages, setBookPages] = useState<number | null>(null);
  const [columns, setColumns] = useState(2);
  const [layoutRevision, setLayoutRevision] = useState(0);
  const [fontSize, setFontSize] = useState(() => Math.min(32, Math.max(14, Number(localStorage.getItem("libris.ice.fontSize")) || 18)));
  const [leading, setLeading] = useState(() => Math.min(1.8, Math.max(1.1, Number(localStorage.getItem("libris.ice.leading")) || 1.16)));
  const [textWidthFrac, setTextWidthFrac] = useState(() => loadReaderWidthFrac());
  const [panel, setPanel] = useState<"settings" | "contents" | null>(null);
  const [clock, setClock] = useState(() => new Date());
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [ctxMenu, setCtxMenu] = useState<CtxMenu | null>(null);
  const [ai, setAi] = useState<AiSeed | null>(null);
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [footnote, setFootnote] = useState<string | null>(null);
  const [ttsState, setTtsState] = useState<TtsPlaybackState>("idle");
  const [webTool, setWebTool] = useState<WebToolOverlayState | null>(null);
  const [localTranslate, setLocalTranslate] = useState<LocalTranslatePopoverState | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchHits, setSearchHits] = useState<BookSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [scrollTick, setScrollTick] = useState(0);
  const debouncedSearch = useDebouncedValue(searchQuery, 240);
  const viewport = useRef<HTMLDivElement>(null);
  const article = useRef<HTMLElement>(null);
  const root = useRef<HTMLElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const tail = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ id?: string; fraction: number }>({ fraction: 0 });
  const metrics = useRef({ stride: 1, count: 1, page: 0 });
  const moved = useRef(false);
  const navigationLock = useRef(false);
  const saveChain = useRef(Promise.resolve());
  const tts = useRef<ChapterTtsSession | null>(null);
  const turnRef = useRef<(direction: number) => void>(() => {});
  const chapter = chapters[chapterIndex];
  const ready = Boolean(chapter && loadedId === chapter.id);
  const percent = computeBookPercent(
    chapterIndex,
    chapters.length,
    readerFlow === "scroll" ? scrollFraction() : (pageCount > 1 ? page / (pageCount - 1) : 0),
  );
  void scrollTick; // keep percent fresh while scrolling in scroll mode
  const footnotes = buildFootnoteIndex(book.footnotes ?? []);

  function visibleParagraph(): string | undefined {
    const host = viewport.current;
    if (!host) return undefined;
    const bounds = host.getBoundingClientRect();
    if (readerFlow === "scroll") {
      return [...host.querySelectorAll<HTMLElement>("[data-paragraph-id]")].find((node) => {
        const rect = node.getBoundingClientRect();
        return rect.bottom > bounds.top + 8 && rect.top < bounds.top + bounds.height * 0.55;
      })?.dataset.paragraphId;
    }
    return [...host.querySelectorAll<HTMLElement>("[data-paragraph-id]")].find((node) =>
      [...node.getClientRects()].some((rect) => rect.right > bounds.left + 3 && rect.left < bounds.right - 3 && rect.bottom > bounds.top))?.dataset.paragraphId;
  }

  function scrollFraction(): number {
    const host = viewport.current;
    if (!host || readerFlow !== "scroll") {
      const current = metrics.current;
      return current.count > 1 ? current.page / (current.count - 1) : 0;
    }
    const max = Math.max(0, host.scrollHeight - host.clientHeight);
    return max > 0 ? Math.min(1, Math.max(0, host.scrollTop / max)) : 0;
  }

  async function saveProgress() {
    if (!ready || !moved.current) return;
    const progress = { bookId: book.id, chapterId: chapter.id, chapterIndex,
      paragraphId: visibleParagraph(), percent: computeBookPercent(chapterIndex, chapters.length, scrollFraction()), updatedAt: Date.now() };
    const pending = saveChain.current.catch(() => {}).then(() => db.upsertProgress(progress));
    saveChain.current = pending;
    await pending;
  }
  const saveRef = useRef(saveProgress);
  saveRef.current = saveProgress;

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const list = await db.getChapters(book.id);
        const progress = await db.getProgress(book.id);
        const savedMarks = await db.listBookmarks(book.id);
        const savedNotes = await db.listNotes(book.id);
        if (!active) return;
        const index = Math.min(Math.max(0, initialJump?.chapterIndex ?? progress?.chapterIndex ?? 0), Math.max(0, list.length - 1));
        anchor.current = { id: initialJump?.paragraphId ?? progress?.paragraphId, fraction: initialJump ? 0 : scrollFracFromBookPercent(progress?.percent ?? 0, index, list.length) };
        setChapterIndex(index); setChapters(list); setBookmarks(savedMarks); setNotes(savedNotes);
        if (!list.length) setError(tr("В книге нет доступного текста.", "This book has no readable text."));
        if (initialJump) onJumpConsumed?.();
      } catch (e) { if (active) setError(String(e)); }
    })();
    return () => { active = false; };
    // Initial navigation is consumed once per mounted book.
  }, [db, book.id]);

  useEffect(() => {
    if (!chapter) return;
    let active = true;
    setLoadedId(""); setSelection(null); setAi(null); setError(""); tts.current?.stop();
    void (async () => {
      try {
        const rows = await db.getParagraphs(chapter.id);
        const marks = await db.listHighlights(book.id, chapter.id);
        if (active) { setParagraphs(rows); setHighlights(marks); setLoadedId(chapter.id); }
      } catch (e) { if (active) setError(String(e)); }
    })();
    return () => { active = false; };
  }, [db, book.id, chapter?.id]);

  useLayoutEffect(() => {
    const host = viewport.current;
    const content = article.current;
    if (!host || !content || !ready) return;
    let active = true;
    const measure = () => {
      if (!active || !host.clientWidth) return;
      if (readerFlow === "scroll") {
        content.style.columnCount = "1";
        content.style.height = "auto";
        if (tail.current) tail.current.style.left = "0";
        metrics.current = { stride: 1, count: 1, page: 0 };
        setColumns(1);
        setPage(0);
        setPageCount(1);
        const max = Math.max(0, host.scrollHeight - host.clientHeight);
        const paragraph = [...content.querySelectorAll<HTMLElement>("[data-paragraph-id]")].find((node) => node.dataset.paragraphId === anchor.current.id);
        if (paragraph) {
          const top = paragraph.offsetTop - 12;
          host.scrollTop = Math.min(max, Math.max(0, top));
        } else {
          host.scrollTop = max * Math.min(1, Math.max(0, anchor.current.fraction));
        }
        return;
      }
      content.style.height = "100%";
      const columnCount = host.clientWidth >= 520 ? 2 : 1;
      content.style.columnCount = String(columnCount);
      const origin = content.getBoundingClientRect().left;
      const fragments = [...content.children].flatMap((node) => [...node.getClientRects()]);
      const contentEnd = fragments.reduce((end, rect) => Math.max(end, rect.right - origin), 0);
      const next = icePageMetrics(content.getBoundingClientRect().width, contentEnd, columnCount,
        parseFloat(getComputedStyle(content).columnGap) || 0);
      setChapterPages(next.pages);
      let index = Math.round(anchor.current.fraction * (next.count - 1));
      const paragraph = [...content.querySelectorAll<HTMLElement>("[data-paragraph-id]")].find((node) => node.dataset.paragraphId === anchor.current.id);
      if (paragraph) {
        const left = host.getBoundingClientRect().left;
        const candidates = [...paragraph.getClientRects()].map((rect) => iceSpreadForOffset(rect.left - left + host.scrollLeft, next.stride, next.count));
        index = candidates.reduce((best, value) => Math.abs(value - index) < Math.abs(best - index) ? value : best, candidates[0] ?? index);
      }
      if (tail.current) tail.current.style.left = `${next.tail}px`;
      metrics.current = { stride: next.stride, count: next.count, page: index };
      host.scrollLeft = index * next.stride;
      host.scrollTop = 0;
      setColumns(columnCount); setPage(index); setPageCount(next.count);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    void document.fonts.ready.then(measure);
    return () => { active = false; observer.disconnect(); };
  }, [ready, paragraphs, fontSize, leading, layoutRevision, readerFlow]);

  // Paginate chapters offscreen with the same geometry; never move the reading viewport.
  useEffect(() => {
    const host = viewport.current;
    const content = article.current;
    if (!host || !content || !chapters.length || readerFlow !== "paginated") return;
    let generation = 0;
    let timer = 0;
    let measuring: HTMLElement | null = null;
    const countBook = async (run: number) => {
      let probe: HTMLElement | null = null;
      try {
        await document.fonts.ready;
        if (run !== generation || !host.clientWidth || !host.clientHeight) return;
        const width = content.getBoundingClientRect().width;
        const columnCount = width >= 520 ? 2 : 1;
        probe = content.cloneNode(false) as HTMLElement;
        probe.removeAttribute("aria-busy");
        probe.setAttribute("aria-hidden", "true");
        probe.inert = true;
        Object.assign(probe.style, { position: "absolute", left: "0", top: "0",
          width: `${width}px`, height: `${host.getBoundingClientRect().height}px`, columnCount: String(columnCount),
          visibility: "hidden", pointerEvents: "none" });
        host.parentElement!.append(probe);
        measuring = probe;
        let total = 0;
        for (const [index, entry] of chapters.entries()) {
          const rows = await db.getParagraphs(entry.id);
          if (run !== generation) return;
          const heading = document.createElement("header");
          heading.className = "ice-chapter-heading";
          const title = document.createElement("h1");
          title.textContent = index === 0 ? book.title : entry.title;
          heading.append(title);
          if (index === 0 && book.authors.length) {
            const author = document.createElement("p");
            author.textContent = book.authors.join(", "); heading.append(author);
          }
          const fragment = document.createDocumentFragment();
          fragment.append(heading);
          for (const row of rows) {
            const p = document.createElement("p");
            const span = document.createElement("span");
            for (const part of splitFootnoteRefs(row.text)) {
              if (part.kind === "ref" && footnotes.has(part.key)) {
                const ref = document.createElement("button");
                ref.className = "ice-footnote-ref"; ref.textContent = part.marker; span.append(ref);
              } else span.append(document.createTextNode(part.kind === "ref" ? part.marker : part.text));
            }
            p.append(span); fragment.append(p);
          }
          probe.replaceChildren(fragment);
          const origin = probe.getBoundingClientRect().left;
          let end = 0;
          for (const node of probe.children) for (const rect of node.getClientRects()) end = Math.max(end, rect.right - origin);
          total += icePageMetrics(width, end, columnCount, parseFloat(getComputedStyle(probe).columnGap) || 0).pages;
          // Yield between chapters so navigation stays responsive during long books.
          await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
          if (run !== generation) return;
        }
        setBookPages(total);
      } catch {
        // A partial count must never be presented as the whole book.
        if (run === generation) setBookPages(null);
      } finally {
        probe?.remove();
        if (measuring === probe) measuring = null;
      }
    };
    const schedule = () => {
      const run = ++generation;
      clearTimeout(timer); measuring?.remove(); measuring = null; setBookPages(null);
      timer = window.setTimeout(() => void countBook(run), 150);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(host); schedule();
    return () => { generation++; clearTimeout(timer); observer.disconnect(); measuring?.remove(); };
  }, [db, book, chapters, fontSize, leading, layoutRevision, readerFlow]);

  useEffect(() => {
    if (!ready || !moved.current) return;
    const timer = window.setTimeout(() => { void saveRef.current().catch((e) => setError(String(e))); }, 200);
    return () => clearTimeout(timer);
  }, [ready, page, chapterIndex, readerFlow]);

  useEffect(() => {
    if (readerFlow !== "scroll") return;
    const host = viewport.current;
    if (!host) return;
    const onScroll = () => {
      moved.current = true;
      anchor.current = { id: visibleParagraph(), fraction: scrollFraction() };
      setScrollTick((n) => n + 1);
      void saveRef.current().catch(() => {});
    };
    host.addEventListener("scroll", onScroll, { passive: true });
    return () => host.removeEventListener("scroll", onScroll);
  }, [readerFlow, ready, chapter?.id]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    tts.current = new ChapterTtsSession({ onState: setTtsState, onChunk: () => {}, onError: () => setError(tr("Озвучивание недоступно.", "Read aloud is unavailable.")) });
    const onHide = () => { if (document.visibilityState === "hidden") void saveRef.current().catch(() => {}); };
    document.addEventListener("visibilitychange", onHide);
    return () => { clearInterval(timer); tts.current?.stop(); document.removeEventListener("visibilitychange", onHide); void saveRef.current().catch(() => {}); };
  }, []);

  async function navigateChapter(index: number, id?: string, atEnd = false) {
    if (navigationLock.current || index < 0 || index >= chapters.length) return;
    navigationLock.current = true;
    try {
      await saveProgress();
      moved.current = true; anchor.current = { id, fraction: atEnd ? 1 : 0 };
      setPanel(null); setCtxMenu(null); setChapterIndex(index); setLayoutRevision((value) => value + 1);
    } catch (e) { setError(String(e)); }
    finally { navigationLock.current = false; }
  }

  function turn(direction: number) {
    if (!ready || ai || noteDraft !== null || window.getSelection()?.toString()) return;
    const host = viewport.current;
    if (readerFlow === "scroll" && host) {
      const max = Math.max(0, host.scrollHeight - host.clientHeight);
      const atTop = host.scrollTop <= 2;
      const atBottom = host.scrollTop >= max - 2;
      if (direction < 0 && atTop) { void navigateChapter(chapterIndex - 1, undefined, true); return; }
      if (direction > 0 && atBottom) { void navigateChapter(chapterIndex + 1); return; }
      moved.current = true;
      tts.current?.stop();
      host.scrollBy({ top: direction * Math.max(120, host.clientHeight * 0.88), behavior: "auto" });
      anchor.current = { id: visibleParagraph(), fraction: scrollFraction() };
      setMessage("");
      return;
    }
    const current = metrics.current;
    const next = current.page + direction;
    if (next < 0 || next >= current.count) { void navigateChapter(chapterIndex + direction, undefined, direction < 0); return; }
    moved.current = true; tts.current?.stop();
    current.page = next;
    if (viewport.current) viewport.current.scrollLeft = next * current.stride;
    anchor.current = { id: visibleParagraph(), fraction: current.count > 1 ? next / (current.count - 1) : 0 };
    setPage(next); setMessage("");
  }
  turnRef.current = turn;

  const keyboardRef = useRef<(event: KeyboardEvent) => void>(() => {});
  keyboardRef.current = (event) => {
    if (event.defaultPrevented || event.isComposing) return;
    const target = event.target instanceof Element ? event.target : null;
    if (event.key === "Escape") {
      if (noteDraft !== null) return; // Keep unsaved note handling in its dialog.
      if (ctxMenu) setCtxMenu(null);
      else if (webTool) setWebTool(null);
      else if (localTranslate) setLocalTranslate(null);
      else if (searchOpen) setSearchOpen(false);
      else if (ai) setAi(null);
      else if (footnote) setFootnote(null);
      else if (panel) setPanel(null);
      else if (selection || window.getSelection()?.toString()) clearSelection();
      else return;
      event.preventDefault(); viewport.current?.focus({ preventScroll: true }); return;
    }
    if (target?.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="slider"],[role="radio"],[role="menu"]')) return;
    if (panel || ctxMenu || ai || noteDraft !== null || searchOpen || webTool || localTranslate || footnote) return;
    if (event.key === " " && target?.closest('button,a,[role="button"]')) return;
    const action = readerKeyAction(event, readerFlow === "scroll");
    if (!action || !ready) return;
    if (action === "search") { event.preventDefault(); setSearchOpen(true); return; }
    if (window.getSelection()?.toString()) return;
    event.preventDefault();
    if (action === "next" || action === "previous") { turn(action === "next" ? 1 : -1); return; }
    if (action === "down" || action === "up") {
      const host = viewport.current;
      if (!host) return;
      tts.current?.stop();
      host.scrollBy({ top: (action === "down" ? 1 : -1) * fontSize * leading * 3, behavior: "auto" });
      return;
    }
    if (event.repeat) return; // Holding a chapter shortcut must not skip several chapters.
    if (action === "chapterNext" || action === "chapterPrevious") {
      void navigateChapter(chapterIndex + (action === "chapterNext" ? 1 : -1)); return;
    }
    const atEnd = action === "end" || action === "bookEnd";
    tts.current?.stop();
    void navigateChapter(action === "bookStart" ? 0 : action === "bookEnd" ? chapters.length - 1 : chapterIndex, undefined, atEnd);
  };
  useEffect(() => {
    const handle = (event: KeyboardEvent) => keyboardRef.current(event);
    window.addEventListener("keydown", handle);
    viewport.current?.focus({ preventScroll: true });
    return () => window.removeEventListener("keydown", handle);
  }, []);

  useEffect(() => {
    const host = viewport.current;
    if (!host) return;
    if (readerFlow === "scroll") return;
    let last = 0;
    let delta = 0;
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey) return;
      event.preventDefault();
      delta += event.deltaY || event.deltaX;
      if (Math.abs(delta) < 45 || performance.now() - last < 240) return;
      turnRef.current(delta > 0 ? 1 : -1); last = performance.now(); delta = 0;
    };
    host.addEventListener("wheel", wheel, { passive: false });
    return () => host.removeEventListener("wheel", wheel);
  }, [readerFlow, ready]);

  useEffect(() => {
    if (readerFlow !== "scroll") return;
    const host = viewport.current;
    if (!host) return;
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || ai || noteDraft !== null) return;
      const max = Math.max(0, host.scrollHeight - host.clientHeight);
      if (event.deltaY > 0 && host.scrollTop >= max - 2) {
        event.preventDefault();
        void navigateChapter(chapterIndex + 1);
      } else if (event.deltaY < 0 && host.scrollTop <= 2) {
        event.preventDefault();
        void navigateChapter(chapterIndex - 1, undefined, true);
      }
    };
    host.addEventListener("wheel", wheel, { passive: false });
    return () => host.removeEventListener("wheel", wheel);
  }, [readerFlow, ready, chapterIndex, ai, noteDraft]);

  async function leave(standard = false) {
    try { await saveProgress(); tts.current?.stop(); await setAppFullscreen(false).catch(() => {}); if (standard) onStandardMode(); else await onBack(); }
    catch (e) { setError(String(e)); }
  }

  function captureSelection() {
    const selected = window.getSelection();
    const host = root.current;
    if (!selected?.rangeCount || selected.isCollapsed || !selected.toString().trim() || !host) {
      setSelection(null);
      return;
    }
    const range = selected.getRangeAt(0);
    const element = range.startContainer.nodeType === Node.ELEMENT_NODE
      ? range.startContainer as Element
      : range.startContainer.parentElement;
    const paragraph = element?.closest<HTMLElement>("[data-paragraph-id]");
    if (!paragraph || !article.current?.contains(paragraph)) return;
    const before = range.cloneRange();
    before.selectNodeContents(paragraph);
    before.setEnd(range.startContainer, range.startOffset);
    const start = before.toString().length;
    const rect = range.getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();
    const midX = rect.left + rect.width / 2 - hostRect.left;
    const spaceAbove = rect.top - hostRect.top;
    const place: "above" | "below" = spaceAbove < 56 ? "below" : "above";
    const y = place === "above"
      ? rect.top - hostRect.top - 8
      : rect.bottom - hostRect.top + 8;
    setSelection({
      text: selected.toString().trim(),
      paragraphId: paragraph.dataset.paragraphId!,
      start,
      end: start + range.toString().length,
      singleParagraph: paragraph.contains(range.endContainer),
      x: midX,
      y,
      place,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top,
    });
  }

  useLayoutEffect(() => {
    if (!selection || !toolbar.current || !root.current) return;
    const bar = toolbar.current;
    const host = root.current.getBoundingClientRect();
    const box = bar.getBoundingClientRect();
    const pad = 10;
    const book = root.current.querySelector(".ice-book")?.getBoundingClientRect();
    const leftBound = (book?.left ?? host.left) - host.left + pad;
    const rightBound = (book?.right ?? host.right) - host.left - pad;
    let left = selection.x - box.width / 2;
    left = Math.min(Math.max(left, leftBound), Math.max(leftBound, rightBound - box.width));
    bar.style.left = `${left + box.width / 2}px`;
    bar.dataset.ready = "1";
  }, [selection]);

  async function bookmark() {
    if (!ready) return;
    try {
      const id = visibleParagraph();
      const existing = bookmarks.find((entry) => entry.chapterId === chapter.id && entry.paragraphId === id);
      if (existing) { await db.deleteBookmark(existing.id); setBookmarks((rows) => rows.filter((entry) => entry.id !== existing.id)); }
      else { const entry = { id: createBookmarkId(), bookId: book.id, chapterId: chapter.id, paragraphId: id, label: `${chapter.title} · ${page + 1}`, createdAt: Date.now() }; await db.addBookmark(entry); setBookmarks((rows) => [...rows, entry]); }
      setMessage(existing ? tr("Закладка убрана", "Bookmark removed") : tr("Закладка сохранена", "Bookmark saved"));
    } catch (e) { setError(String(e)); }
  }

  function paragraphContent(paragraph: Paragraph) {
    const marks = highlights.filter((mark) => mark.paragraphId === paragraph.id);
    const boundaries = [...new Set([0, paragraph.text.length, ...marks.flatMap((mark) => [mark.startOffset, mark.endOffset])])]
      .filter((offset) => offset >= 0 && offset <= paragraph.text.length).sort((a, b) => a - b);
    return boundaries.slice(0, -1).map((start, index) => {
      const end = boundaries[index + 1];
      const marked = marks.some((mark) => mark.startOffset < end && mark.endOffset > start);
      return <span key={start} className={marked ? "ice-marked" : undefined}>{splitFootnoteRefs(paragraph.text.slice(start, end)).map((part, partIndex) => part.kind === "ref" && footnotes.has(part.key)
        ? <button className="ice-footnote-ref" key={partIndex} onClick={() => setFootnote(footnotes.get(part.key)!.body)}>{part.marker}</button>
        : part.kind === "ref" ? part.marker : part.text)}</span>;
    });
  }

  const spoilerMode = loadSpoilerMode();
  const searchMaxChapter = spoilerMode === "book" ? undefined : chapterIndex;

  useEffect(() => {
    if (!searchOpen) return;
    const q = debouncedSearch.trim();
    if (q.length < 2) { setSearchHits([]); setSearching(false); return; }
    let cancelled = false;
    setSearching(true);
    void (async () => {
      try {
        const hits = await db.searchBook(book.id, q, { maxChapterIndex: searchMaxChapter, limit: 40 });
        if (!cancelled) setSearchHits(hits);
      } catch {
        if (!cancelled) setSearchHits([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    })();
    return () => { cancelled = true; };
  }, [searchOpen, debouncedSearch, db, book.id, searchMaxChapter]);

  function clearSelection() {
    setSelection(null);
    window.getSelection()?.removeAllRanges();
  }

  function onContextMenu(event: ReactMouseEvent) {
    event.preventDefault();
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (target?.closest(".ice-selection, .ice-dialog, .reader-context-menu, .ai-popover, .web-tool-side, .local-translate-popover")) return;
    setPanel(null);
    setFootnote(null);

    const selected = window.getSelection();
    let captured: Selection | null = null;
    if (selected?.rangeCount && !selected.isCollapsed && selected.toString().trim()) {
      const range = selected.getRangeAt(0);
      const element = range.startContainer.nodeType === Node.ELEMENT_NODE
        ? range.startContainer as Element
        : range.startContainer.parentElement;
      const paragraph = element?.closest<HTMLElement>("[data-paragraph-id]");
      if (paragraph && article.current?.contains(paragraph)) {
        const before = range.cloneRange();
        before.selectNodeContents(paragraph);
        before.setEnd(range.startContainer, range.startOffset);
        const start = before.toString().length;
        const rect = range.getBoundingClientRect();
        const hostRect = root.current?.getBoundingClientRect();
        const midX = hostRect ? rect.left + rect.width / 2 - hostRect.left : event.clientX;
        const spaceAbove = hostRect ? rect.top - hostRect.top : 80;
        const place: "above" | "below" = spaceAbove < 56 ? "below" : "above";
        const y = hostRect
          ? (place === "above" ? rect.top - hostRect.top - 8 : rect.bottom - hostRect.top + 8)
          : event.clientY;
        captured = {
          text: selected.toString().trim(),
          paragraphId: paragraph.dataset.paragraphId!,
          start,
          end: start + range.toString().length,
          singleParagraph: paragraph.contains(range.endContainer),
          x: midX,
          y,
          place,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top,
        };
      }
    }
    if (!captured && selection?.text?.trim()) captured = selection;

    if (captured?.text?.trim()) {
      setSelection(captured);
      setCtxMenu({ x: event.clientX, y: event.clientY, mode: "selection", paragraphId: captured.paragraphId });
      return;
    }
    const paraEl = target?.closest("[data-paragraph-id]") as HTMLElement | null;
    setSelection(null);
    setCtxMenu({
      x: event.clientX,
      y: event.clientY,
      mode: "empty",
      paragraphId: paraEl?.dataset.paragraphId,
    });
  }

  const ctxMenuItems = useMemo((): ReaderContextMenuItem[] => {
    if (!ctxMenu) return [];
    const finish = (fn: () => void) => { fn(); setCtxMenu(null); };

    if (ctxMenu.mode === "selection") {
      return [
        {
          id: "copy",
          label: t(locale, "copy"),
          onSelect: () => finish(() => {
            const text = selection?.text?.trim();
            if (!text) return;
            void navigator.clipboard.writeText(text).catch(() => undefined);
          }),
        },
        {
          id: "explain",
          label: t(locale, "explain"),
          onSelect: () => finish(() => setAi({ kind: "explain" })),
        },
        {
          id: "web-translate",
          label: t(locale, "ctxWebTranslate"),
          onSelect: () => finish(() => {
            const text = selection?.text?.trim() ?? "";
            if (!text) return;
            void closeLibrisWebWindows();
            setWebTool({
              kind: "translate",
              url: buildWebTranslateUrl(text, locale),
              title: t(locale, "sideWebTranslateTitle"),
              query: sanitizeWebQuery(text),
              x: selection?.clientX ?? window.innerWidth / 2,
              y: selection?.clientY ?? window.innerHeight / 3,
            });
            clearSelection();
          }),
        },
        {
          id: "local-translate",
          label: t(locale, "ctxLocalTranslate"),
          onSelect: () => finish(() => {
            const text = selection?.text?.trim() ?? "";
            if (!text) return;
            setLocalTranslate({
              text,
              x: selection?.clientX ?? window.innerWidth / 2,
              y: selection?.clientY ?? window.innerHeight / 3,
            });
            clearSelection();
          }),
        },
        {
          id: "note",
          label: t(locale, "note"),
          onSelect: () => finish(() => setNoteDraft("")),
        },
        {
          id: "highlight",
          label: t(locale, "highlight"),
          disabled: !selection?.singleParagraph,
          onSelect: () => finish(() => {
            if (!ready || !selection?.singleParagraph || !chapter) return;
            const entry = {
              id: createHighlightId(),
              bookId: book.id,
              chapterId: chapter.id,
              paragraphId: selection.paragraphId,
              startOffset: selection.start,
              endOffset: selection.end,
              text: selection.text,
              color: "yellow",
              createdAt: Date.now(),
            };
            void db.addHighlight(entry).then(() => {
              setHighlights((rows) => [...rows, entry]);
              clearSelection();
            }).catch((e) => setError(String(e)));
          }),
        },
        {
          id: "listen",
          label: t(locale, "ttsListenSelection"),
          onSelect: () => finish(() => {
            if (!selection?.text.trim()) return;
            if (!isTtsSupported()) {
              setError(tr("Озвучивание недоступно.", "Read aloud is unavailable."));
              return;
            }
            const prefs = loadTtsPrefs();
            const text = selection.text;
            const paragraphId = selection.paragraphId;
            clearSelection();
            void tts.current?.start([{ id: paragraphId, text }], {
              fromIndex: 0,
              rate: prefs.rate,
              langHint: book.language ?? locale,
              voiceURI: prefs.voiceURI,
            });
          }),
        },
        {
          id: "search",
          label: t(locale, "ctxSearchInBook"),
          onSelect: () => finish(() => {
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
          onSelect: () => finish(() => {
            const q = selection?.text?.trim() ?? "";
            if (!q) return;
            const query = sanitizeWebQuery(q);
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
        onSelect: () => finish(() => {
          if (!ready || !isTtsSupported()) {
            setError(tr("Озвучивание недоступно.", "Read aloud is unavailable."));
            return;
          }
          const prefs = loadTtsPrefs();
          const from = Math.max(0, paragraphs.findIndex((p) => p.id === ctxMenu.paragraphId));
          void tts.current?.start(paragraphs.map((p) => ({ id: p.id, text: p.text })), {
            ...prefs,
            fromIndex: from >= 0 ? from : 0,
            langHint: book.language ?? locale,
          });
        }),
      },
      {
        id: "bookmark-here",
        label: t(locale, "ctxBookmarkHere"),
        onSelect: () => finish(() => {
          if (!ready || !chapter) return;
          const paragraphId = ctxMenu.paragraphId ?? visibleParagraph();
          const entry = {
            id: createBookmarkId(),
            bookId: book.id,
            chapterId: chapter.id,
            paragraphId,
            label: `${chapter.title} · ${page + 1}`,
            createdAt: Date.now(),
          };
          void db.addBookmark(entry).then(() => {
            setBookmarks((rows) => [...rows, entry]);
            setMessage(tr("Закладка сохранена", "Bookmark saved"));
          }).catch((e) => setError(String(e)));
        }),
      },
      {
        id: "prev-chapter",
        label: t(locale, "prevChapter"),
        disabled: chapterIndex <= 0,
        separatorBefore: true,
        onSelect: () => finish(() => void navigateChapter(chapterIndex - 1)),
      },
      {
        id: "next-chapter",
        label: t(locale, "nextChapter"),
        disabled: chapterIndex >= chapters.length - 1,
        onSelect: () => finish(() => void navigateChapter(chapterIndex + 1)),
      },
    ];
  }, [ctxMenu, locale, selection, ready, chapter, book.id, book.language, chapterIndex, chapters.length, paragraphs, page, db]);

  const iconButton = (label: string, symbol: string, action: () => void, disabled = false) => <button type="button" title={label} aria-label={label} disabled={disabled} onClick={action}><span aria-hidden="true">{symbol === "▰" ? "←" : symbol === "✱" ? "⚙" : symbol}</span><span className="ice-control-label" aria-hidden="true">{symbol === "▤" ? tr("Оглавление", "Contents") : symbol === "★" ? tr("Закладка", "Bookmark") : symbol === "✱" ? tr("Настройки", "Settings") : label}</span></button>;
  const widthFull = isReaderWidthFull(textWidthFrac);
  const widthFrac = clampReaderWidthFrac(textWidthFrac);
  useEffect(() => {
    saveReaderWidthFrac(textWidthFrac);
    setLayoutRevision((n) => n + 1);
  }, [textWidthFrac]);
  return <section ref={root} className="ice-reader" data-width-full={widthFull ? "1" : undefined} style={{
    "--ice-font-size": `${fontSize}px`,
    "--ice-leading": leading,
    "--ice-width-frac": String(widthFrac),
  } as CSSProperties}>
    <div className="ice-titlebar"><span className="ice-title-emblem">▥</span><span>Libris Book Reader · {book.title}</span></div>
    <header className="ice-toolbar">
      <div className="ice-tools">
        {iconButton(tr("В библиотеку", "Library"), "▰", () => void leave())}
        {iconButton(tr("Быстрое чтение", "Speed reading"), "»", () => { tts.current?.stop(); void saveProgress().then(onSpeedMode).catch(e => setError(String(e))); }, !ready)}
        <span className="ice-tool-divider" aria-hidden="true" />
        {iconButton(ttsState === "speaking" ? tr("Пауза озвучивания", "Pause reading") : tr("Читать вслух", "Read aloud"), ttsState === "speaking" ? "Ⅱ" : "▷", () => {
          if (ttsState === "speaking") tts.current?.pause();
          else if (ttsState === "paused") tts.current?.resume();
          else { const prefs = loadTtsPrefs(); void tts.current?.start(paragraphs.map((p) => ({ id: p.id, text: p.text })), { ...prefs, fromIndex: Math.max(0, paragraphs.findIndex((p) => p.id === visibleParagraph())), langHint: book.language ?? locale }); }
        }, !ready)}
        {iconButton(tr("Настройки чтения", "Reading settings"), "✱", () => setPanel(panel === "settings" ? null : "settings"))}
        {iconButton(tr("Оглавление и закладки", "Contents and bookmarks"), "▤", () => setPanel(panel === "contents" ? null : "contents"))}
        {iconButton(tr("Добавить или убрать закладку", "Toggle bookmark"), "★", () => void bookmark(), !ready)}
        {iconButton(tr("Спросить AI", "Ask AI"), "✦", () => setAi({ kind: "ask" }), !ready)}
      </div>
      <time className="ice-digits" aria-label={tr("Текущее время", "Current time")}>{clock.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", hour12: false })}</time>
      <span className="ice-digits ice-percent" aria-label={tr("Прочитано", "Read")}>{percent.toFixed(1)}%</span>
      <div className="ice-window-tools">
        {iconButton(tr("Полный экран", "Fullscreen"), "□", () => void getAppFullscreen().then((on) => setAppFullscreen(!on)).catch((e) => setError(String(e))))}
        {iconButton(tr("Закрыть книгу", "Close book"), "×", () => void leave())}
      </div>
    </header>
    {panel && <aside className="ice-panel" aria-label={panel === "settings" ? tr("Настройки чтения", "Reading settings") : tr("Оглавление", "Contents")}>
      <button className="ice-panel-close" aria-label={tr("Закрыть панель", "Close panel")} onClick={() => setPanel(null)}>×</button>
      {panel === "settings" ? <><h2>{tr("Классический вид", "Classic view")}</h2>
        <details><summary>{tr("Управление клавиатурой", "Keyboard controls")}</summary><p>{tr("←/→, Page Up/Down — листать; пробел — вперёд, Shift+пробел — назад. ↑/↓ — листать книгу или прокручивать свиток. Home/End — начало/конец главы; Ctrl+Home/End — книги. Ctrl+←/→ — предыдущая/следующая глава. Ctrl+F — поиск. Esc — закрыть панель.", "←/→, Page Up/Down: turn pages; Space: forward, Shift+Space: back. ↑/↓: turn pages or scroll. Home/End: chapter start/end; Ctrl+Home/End: book start/end. Ctrl+←/→: previous/next chapter. Ctrl+F: search. Esc: close panel.")}</p></details>
        <label>{tr("Размер текста", "Text size")} · {fontSize}<input type="range" min={14} max={32} value={fontSize} onChange={(e) => { anchor.current.id = visibleParagraph(); setFontSize(Number(e.target.value)); localStorage.setItem("libris.ice.fontSize", e.target.value); }} /></label>
        <label>{tr("Межстрочный интервал", "Line spacing")} · {leading.toFixed(2)}<input type="range" min="1.1" max="1.8" step="0.02" value={leading} onChange={(e) => { anchor.current.id = visibleParagraph(); setLeading(Number(e.target.value)); localStorage.setItem("libris.ice.leading", e.target.value); }} /></label>
        <label className="ice-width-field">
          <span className="ice-width-head">
            <span>{t(locale, "textWidth")}</span>
            <span aria-live="polite">{widthFull ? t(locale, "widthFull") : `${Math.round(widthFrac * 100)}%`}</span>
          </span>
          <span className="ice-width-slider">
            <span aria-hidden>{t(locale, "widthNarrower")}</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={widthFrac}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(widthFrac * 100)}
              aria-valuetext={widthFull ? t(locale, "widthFull") : t(locale, "widthSliderHint")}
              aria-label={t(locale, "textWidth")}
              onChange={(e) => {
                anchor.current.id = visibleParagraph();
                setTextWidthFrac(clampReaderWidthFrac(Number(e.target.value)));
              }}
            />
            <span aria-hidden>{t(locale, "widthWider")}</span>
          </span>
        </label>
        <div className="ice-flow" role="radiogroup" aria-label={t(locale, "readingFlow")}>
          <span className="ice-flow-label">{t(locale, "readingFlow")}</span>
          <div className="ice-flow-toggle">
            <button
              type="button"
              role="radio"
              aria-checked={readerFlow === "paginated"}
              className={readerFlow === "paginated" ? "active" : undefined}
              onClick={() => {
                anchor.current = { id: visibleParagraph(), fraction: scrollFraction() };
                onReaderFlowChange("paginated");
                setLayoutRevision((n) => n + 1);
              }}
            >{t(locale, "flowPaginated")}</button>
            <button
              type="button"
              role="radio"
              aria-checked={readerFlow === "scroll"}
              className={readerFlow === "scroll" ? "active" : undefined}
              onClick={() => {
                anchor.current = { id: visibleParagraph(), fraction: scrollFraction() };
                onReaderFlowChange("scroll");
                setLayoutRevision((n) => n + 1);
              }}
            >{t(locale, "flowScroll")}</button>
          </div>
          <small>{readerFlow === "scroll"
            ? tr("Свободная прокрутка главы колёсиком. В конце — следующая глава.", "Free scroll within the chapter. At the end — next chapter.")
            : tr("Листайте стрелками, Page Up / Down или колёсиком мыши.", "Turn pages with arrows, Page Up / Down or the mouse wheel.")}</small>
        </div>
        <button onClick={() => void leave(true)}>{tr("Современный вид и все инструменты", "Modern view and all tools")}</button>
      </> : <><h2>{tr("Оглавление", "Contents")}</h2>{chapters.map((entry, index) => <button key={entry.id} aria-current={chapterIndex === index ? "location" : undefined} onClick={() => void navigateChapter(index)}>{entry.title || `${index + 1}`}</button>)}
        <h2>{tr("Закладки", "Bookmarks")}</h2>{bookmarks.map((entry) => <button key={entry.id} onClick={() => void navigateChapter(chapters.findIndex((c) => c.id === entry.chapterId), entry.paragraphId)}>{entry.label ?? entry.chapterId}</button>)}</>}
    </aside>}
    <div className="ice-book" data-columns={columns} data-flow={readerFlow}>
      <div className="ice-viewport" ref={viewport} tabIndex={0} aria-label={tr("Текст книги", "Book text")} onMouseUp={captureSelection} onKeyUp={captureSelection} onContextMenu={onContextMenu}>
        <article className="ice-columns" ref={article} lang={book.language ?? locale} aria-busy={!ready}>
          {ready && <><header className="ice-chapter-heading"><h1>{chapterIndex === 0 ? book.title : chapter.title}</h1>{chapterIndex === 0 && book.authors.length > 0 && <p>{book.authors.join(", ")}</p>}</header>
            {paragraphs.map((paragraph) => <p key={paragraph.id} data-paragraph-id={paragraph.id}>{paragraphContent(paragraph)}</p>)}
          </>}
        </article><div className="ice-tail" ref={tail} aria-hidden="true" />
      </div>
      {!ready && !error && <div className="ice-loading" role="status">{tr("Открываем книгу…", "Opening book…")}</div>}
    </div>
    <footer className="ice-footer">
      <span title={chapter?.title}>{chapter?.title}</span>
      <div>{iconButton(tr("Назад", "Back"), "◀", () => turn(-1), !ready || (readerFlow === "paginated" && page === 0 && chapterIndex === 0))}
        <span className="ice-page-counter" aria-live="polite">{!ready ? "…" : readerFlow === "scroll"
          ? `${tr("Глава", "Chapter")} ${chapterIndex + 1}/${chapters.length} · ${Math.round(scrollFraction() * 100)}%`
          : `${tr("Глава", "Chapter")} ${chapterIndex + 1}/${chapters.length} · ${tr("стр.", "p.")} ${icePageRange(page, columns, chapterPages)} (${tr("всего", "total")} ${bookPages ?? "…"} ${tr("стр.", "p.")})`}</span>
        {iconButton(tr("Вперёд", "Forward"), "▶", () => turn(1), !ready || (readerFlow === "paginated" && page === pageCount - 1 && chapterIndex === chapters.length - 1))}</div>
      <span role="status">{message || (readerFlow === "scroll" ? tr("Свиток", "Scroll") : tr("Классический", "Classic"))}</span>
    </footer>
    {error && <div className="ice-alert" role="alert">{error}<button onClick={() => setError("")}>×</button></div>}
    {selection && !ai && noteDraft === null && !ctxMenu && (
      <div
        ref={toolbar}
        className="ice-selection"
        role="toolbar"
        aria-label={tr("Выделенный текст", "Selected text")}
        data-place={selection.place}
        style={{ left: selection.x, top: selection.y }}
        onMouseDown={(event) => event.preventDefault()}
      >
        <button
          type="button"
          onClick={() => {
            if (!selection.text.trim()) return;
            if (!isTtsSupported()) {
              setError(tr("Озвучивание недоступно.", "Read aloud is unavailable."));
              return;
            }
            const prefs = loadTtsPrefs();
            const text = selection.text;
            const paragraphId = selection.paragraphId;
            setSelection(null);
            window.getSelection()?.removeAllRanges();
            void tts.current?.start([{ id: paragraphId, text }], {
              fromIndex: 0,
              rate: prefs.rate,
              langHint: book.language ?? locale,
              voiceURI: prefs.voiceURI,
            });
          }}
        >{t(locale, "ttsListenSelection")}</button>
        <button type="button" onClick={() => setAi({ kind: "explain" })}>{t(locale, "explain")}</button>
        <button type="button" onClick={() => setAi({ kind: "translate" })}>{t(locale, "aiTranslate")}</button>
        <button type="button" onClick={() => setAi({ kind: "summarize" })}>{t(locale, "summarize")}</button>
        <button type="button" onClick={() => setAi({ kind: "ask" })}>{t(locale, "ask")}</button>
        <button type="button" onClick={() => setNoteDraft("")}>{t(locale, "note")}</button>
        <button
          type="button"
          disabled={!selection.singleParagraph}
          onClick={() => {
            if (!ready || !selection.singleParagraph) return;
            const entry = {
              id: createHighlightId(),
              bookId: book.id,
              chapterId: chapter.id,
              paragraphId: selection.paragraphId,
              startOffset: selection.start,
              endOffset: selection.end,
              text: selection.text,
              color: "yellow",
              createdAt: Date.now(),
            };
            void db.addHighlight(entry).then(() => {
              setHighlights((rows) => [...rows, entry]);
              setSelection(null);
              window.getSelection()?.removeAllRanges();
            }).catch((e) => setError(String(e)));
          }}
        >{t(locale, "highlight")}</button>
        <button
          type="button"
          className="ice-selection-close"
          aria-label={t(locale, "selectionToolbarCloseAria")}
          onClick={() => { setSelection(null); window.getSelection()?.removeAllRanges(); }}
        >×</button>
      </div>
    )}
    {ai && ready && (
      <AiPopover
        db={db}
        book={book}
        chapter={chapter}
        chapterCount={chapters.length}
        chapters={chapters}
        percent={percent}
        paragraphs={paragraphs}
        notes={notes}
        selection={selection?.text ?? ""}
        focusParagraphId={selection?.paragraphId ?? visibleParagraph()}
        seed={ai}
        chrome="classic"
        onClose={() => { setAi(null); clearSelection(); }}
        onOpenFullPanel={() => void leave(true)}
      />
    )}
    {ctxMenu && ctxMenuItems.length > 0 && (
      <ReaderContextMenu
        className="reader-context-menu--classic"
        x={ctxMenu.x}
        y={ctxMenu.y}
        items={ctxMenuItems}
        ariaLabel={t(locale, "ctxMenuAria")}
        onClose={() => setCtxMenu(null)}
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
      onPick={(hit) => {
        setSearchOpen(false);
        setSearchQuery("");
        setSearchHits([]);
        void navigateChapter(hit.chapterIndex, hit.paragraphId ?? undefined);
      }}
    />
    {webTool && <WebToolOverlay tool={webTool} chrome="classic" onClose={() => setWebTool(null)} />}
    {localTranslate && (
      <LocalTranslatePopover
        state={localTranslate}
        locale={locale}
        chrome="classic"
        onClose={() => setLocalTranslate(null)}
        onOpenSettings={() => void leave(true)}
      />
    )}
    {(footnote !== null || noteDraft !== null) && <div className="ice-dialog" role="dialog" aria-modal="true" aria-label={footnote !== null ? tr("Сноска", "Footnote") : tr("Заметка", "Note")}>
      {footnote !== null ? <p>{footnote}</p> : <><textarea aria-label={tr("Текст заметки", "Note text")} autoFocus value={noteDraft ?? ""} onChange={(e) => setNoteDraft(e.target.value)} /><button disabled={!noteDraft?.trim()} onClick={() => { if (!chapter || !selection || !noteDraft) return; const now = Date.now(); const entry: Note = { id: createNoteId(), bookId: book.id, chapterId: chapter.id, paragraphId: selection.paragraphId, quote: selection.text, body: noteDraft, createdAt: now, updatedAt: now }; void db.addNote(entry).then(() => { setNotes((rows) => [...rows, entry]); setNoteDraft(null); setMessage(tr("Заметка сохранена", "Note saved")); }).catch((e) => setError(String(e))); }}>{tr("Сохранить", "Save")}</button></>}
      <button onClick={() => { setFootnote(null); setNoteDraft(null); }}>{tr("Закрыть", "Close")}</button>
    </div>}
  </section>;
}
