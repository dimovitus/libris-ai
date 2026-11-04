import { useEffect, useMemo, useRef, useState } from "react";
import type { Chapter } from "@libris/core";
import type { ReaderViewProps } from "./ReaderView";
import { loadLocale } from "../lib/locale";
import { exposureMs, focusParts, groupEnd, previousGroup, parseSpeedPosition, speedPosition, restoreSpeedPosition, speedTokens, type SpeedPosition, type SpeedMode, type SpeedToken } from "../lib/speedReading";
import "./speed-reader.css";

const modes: [SpeedMode, string, string][] = [["rsvp", "RSVP · одно слово", "RSVP · one word"], ["chunk", "Группы слов", "Word groups"], ["guide", "Ведение по строкам", "Guided lines"], ["mask", "Строка с маской", "Masked line"], ["bionic", "Выделение начала слов", "Word beginnings"], ["flash", "Краткий показ", "Brief exposure"]];
const key = "libris.speedReading.v1";
function prefs() {
  try { const p = JSON.parse(localStorage.getItem(key) ?? "{}"); return { mode: modes.some(m => m[0] === p.mode) ? p.mode as SpeedMode : "rsvp" as SpeedMode, wpm: Number.isFinite(p.wpm) ? Math.max(60, Math.min(1200, p.wpm)) : 250, size: Number.isFinite(p.size) ? Math.max(2, Math.min(12, Math.round(p.size))) : 4, punctuation: p.punctuation !== false }; } catch { return { mode: "rsvp" as SpeedMode, wpm: 250, size: 4, punctuation: true }; }
}
export function SpeedReader({ db, book, onClose }: Pick<ReaderViewProps, "db" | "book"> & { onClose: () => void }) {
  const ru = loadLocale() === "ru";
  const tr = (a: string, b: string) => ru ? a : b;
  const [settings, setSettings] = useState(prefs);
  const { mode, wpm, size, punctuation } = settings;
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [chapterIndex, setChapterIndex] = useState(0);
  const [tokens, setTokens] = useState<SpeedToken[]>([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const initialParagraph = useRef<string | undefined>(undefined);
  const initialPosition = useRef<SpeedPosition | null>(null);
  const closing = useRef(false);
  const positionKey = `libris.speedPosition.v1.${book.id}`;
  const [positionWarning, setPositionWarning] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const chapter = chapters[chapterIndex];
  const count = mode === "rsvp" ? 1 : mode === "guide" || mode === "mask" || mode === "bionic" ? 10 : size;
  const done = index >= tokens.length;
  const parts = focusParts(tokens[index]?.text ?? "");
  const lines = useMemo(() => {
    const rows: { start: number; end: number }[] = [];
    for (let i = 0; i < tokens.length;) { const end = groupEnd(tokens, i, 10); rows.push({ start: i, end }); i = end; }
    return rows;
  }, [tokens]);
  const currentLine = lines.findIndex(row => index >= row.start && index < row.end);
  const lineMode = mode === "guide" || mode === "mask" || mode === "bionic";
  const end = lineMode && currentLine >= 0 ? lines[currentLine].end : groupEnd(tokens, index, count);
  const previous = lineMode ? lines[Math.max(0, currentLine < 0 ? lines.length - 1 : currentLine - 1)]?.start ?? 0 : previousGroup(tokens, index, count);
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(settings)); } catch { /* Reading remains available without preferences storage. */ } }, [settings]);
  useEffect(() => {
    let active = true;
    void Promise.all([db.getChapters(book.id), db.getProgress(book.id)]).then(([list, progress]) => {
      if (!active) return;
      initialParagraph.current = progress?.paragraphId ?? undefined;
      let saved: SpeedPosition | null = null;
      try { saved = parseSpeedPosition(localStorage.getItem(positionKey)); } catch { /* Storage may be unavailable. */ }
      const savedChapter = saved ? list.findIndex(c => c.id === saved.chapterId) : -1;
      initialPosition.current = saved && savedChapter >= 0 && saved.updatedAt >= (progress?.updatedAt ?? 0) ? saved : null;
      setChapterIndex(initialPosition.current ? savedChapter : Math.max(0, Math.min(list.length - 1, progress?.chapterIndex ?? 0)));
      setChapters(list); if (!list.length) setLoading(false);
    }).catch(e => { if (active) { setError(String(e)); setLoading(false); } });
    return () => { active = false; };
  }, [db, book.id]);
  useEffect(() => {
    if (!chapter) return;
    let active = true; setLoading(true); setPlaying(false); setTokens([]); setError("");
    void (async () => {
      const rows = [];
      for (let offset = 0; active; offset += 500) {
        const batch = await db.getParagraphs(chapter.id, { offset, limit: 500 }); rows.push(...batch);
        if (batch.length < 500) break;
      }
      if (!active) return;
      const words = speedTokens(rows);
      setTokens(words); setIndex(initialPosition.current?.chapterId === chapter.id ? restoreSpeedPosition(words, initialPosition.current) : Math.max(0, words.findIndex(w => w.paragraphId === initialParagraph.current)));
      initialPosition.current = null;
      initialParagraph.current = undefined; setLoading(false);
    })().catch(e => { if (active) { setError(String(e)); setLoading(false); } });
    return () => { active = false; };
  }, [db, chapter]);
  useEffect(() => {
    if (loading || !chapter || !tokens.length || saving) return;
    try {
      localStorage.setItem(positionKey, JSON.stringify(speedPosition(tokens, index, chapter.id, Date.now())));
      setPositionWarning(false);
    } catch { setPositionWarning(true); }
  }, [index, tokens, chapter, loading, saving, positionKey]);
  useEffect(() => {
    setHidden(false);
    if (!playing || loading || done || mode === "bionic") return;
    const ms = exposureMs(tokens, index, end, wpm, punctuation);
    const hide = mode === "flash" ? window.setTimeout(() => setHidden(true), ms * 0.65) : undefined;
    const advance = window.setTimeout(() => { setIndex(end); if (end >= tokens.length) setPlaying(false); }, ms);
    return () => { clearTimeout(advance); clearTimeout(hide); };
  }, [playing, loading, done, mode, tokens, index, end, wpm, punctuation]);
  useEffect(() => {
    const pause = () => setPlaying(false);
    window.addEventListener("blur", pause); document.addEventListener("visibilitychange", pause);
    return () => { window.removeEventListener("blur", pause); document.removeEventListener("visibilitychange", pause); };
  }, []);
  useEffect(() => { stage.current?.querySelector("[data-current='true']")?.scrollIntoView({ block: "center", behavior: "instant" }); }, [index, mode]);
  function move(next: number) { setPlaying(false); setHidden(false); setIndex(Math.max(0, Math.min(tokens.length, next))); }
  async function close() {
    if (closing.current) return;
    closing.current = true;
    setPlaying(false); setSaving(true);
    try {
      if (chapter && tokens.length && !loading) {
        const updatedAt = Date.now();
        await db.upsertProgress({ bookId: book.id, chapterId: chapter.id, chapterIndex, paragraphId: tokens[Math.min(index, tokens.length - 1)].paragraphId, percent: Math.min(100, (chapterIndex + index / tokens.length) / chapters.length * 100), updatedAt });
        try { localStorage.setItem(positionKey, JSON.stringify(speedPosition(tokens, index, chapter.id, updatedAt))); } catch { /* Database paragraph progress is saved. */ }
      }
      onClose();
    } catch (e) { closing.current = false; setError(String(e)); setSaving(false); }
  }
  return <section className="speed-reader" onKeyDown={event => {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (saving || event.repeat) return;
    if (event.key === "Escape") { event.preventDefault(); void close(); return; }
    if ((event.target as HTMLElement).closest("input,select,textarea,button")) return;
    if (loading) return;
    if (event.key === " ") { event.preventDefault(); if (!done && !loading && mode !== "bionic") setPlaying(p => !p); }
    if (event.key === "ArrowRight") { event.preventDefault(); move(end); }
    if (event.key === "ArrowLeft") { event.preventDefault(); move(previous); }
    if (event.key === "Home") { event.preventDefault(); move(0); }
    if (event.key === "End") { event.preventDefault(); move(tokens.length); }
  }}>
    <header><div><small>{book.title}</small><h1 ref={heading} tabIndex={-1}>{tr("Быстрое чтение", "Speed reading")}</h1></div><button disabled={saving} onClick={() => void close()}>{tr("Вернуться к книге", "Return to book")}</button></header>
    <div className="speed-controls">
      <label>{tr("Режим", "Mode")}<select aria-label={tr("Режим", "Mode")} value={mode} onChange={e => { setPlaying(false); setSettings(s => ({ ...s, mode: e.target.value as SpeedMode })); }}>{modes.map(([id, a, b]) => <option key={id} value={id}>{tr(a, b)}</option>)}</select></label>
      <label>{tr("Глава", "Chapter")}<select aria-label={tr("Глава", "Chapter")} disabled={loading || saving} value={chapterIndex} onChange={e => { setPlaying(false); setLoading(true); setChapterIndex(Number(e.target.value)); }}>{chapters.map((c, i) => <option key={c.id} value={i}>{i + 1}. {c.title}</option>)}</select></label>
      <label>{tr("Слов в минуту", "Words per minute")}<input disabled={mode === "bionic"} type="range" min="60" max="1200" step="10" value={wpm} onChange={e => setSettings(s => ({ ...s, wpm: Number(e.target.value) }))} /><output>{wpm}</output></label>
      {(mode === "chunk" || mode === "flash") && <label>{tr("Слов в группе", "Words per group")}<select aria-label={tr("Слов в группе", "Words per group")} value={size} onChange={e => setSettings(s => ({ ...s, size: Number(e.target.value) }))}>{Array.from({ length: 11 }, (_, i) => i + 2).map(n => <option key={n}>{n}</option>)}</select></label>}
      <label className="speed-check"><input type="checkbox" checked={punctuation} disabled={mode === "bionic"} onChange={e => setSettings(s => ({ ...s, punctuation: e.target.checked }))} />{tr("Паузы на пунктуации", "Punctuation pauses")}</label>
    </div>
    {error && <p role="alert">{error}</p>}
    {positionWarning && <p role="status">{tr("Точную позицию не удалось сохранить. При возврате к книге сохранится позиция абзаца.", "Exact position could not be saved. Returning to the book will save the paragraph position.")}</p>}
    <div ref={stage} className={`speed-stage speed-stage--${mode}`} tabIndex={0} aria-label={tr("Текст для чтения", "Reading text")}>
      {loading ? <p role="status">{tr("Загрузка главы…", "Loading chapter…")}</p> : !tokens.length ? <p>{tr("В главе нет доступного текста.", "No readable text in this chapter.")}</p> : mode === "bionic" || mode === "guide" || mode === "mask" ? lines.map(row => <p key={row.start} data-current={index >= row.start && index < row.end} className="speed-line" onClick={() => move(row.start)}>{tokens.slice(row.start, row.end).map((token, i) => <span key={i}>{mode === "bionic" ? <><strong>{Array.from(token.text).slice(0, Math.ceil(Array.from(token.text).length / 2)).join("")}</strong>{Array.from(token.text).slice(Math.ceil(Array.from(token.text).length / 2)).join("")}</> : token.text}{" "}</span>)}</p>) : done ? <p>{tr("Глава завершена", "Chapter complete")}</p> : <div className="speed-flash" style={{ visibility: hidden ? "hidden" : "visible" }}>{mode === "rsvp" ? <span className="speed-orp"><span>{parts[0]}</span><strong>{parts[1]}</strong><span>{parts[2]}</span></span> : tokens.slice(index, end).map(t => t.text).join(" ")}</div>}
    </div>
    <footer>
      <div className="speed-transport"><button disabled={loading || index === 0 || saving} onClick={() => move(previous)}>{tr("Назад", "Back")}</button><button disabled={loading || !tokens.length || done || mode === "bionic" || saving} onClick={() => { setPlaying(p => !p); stage.current?.focus(); }}>{playing ? tr("Пауза", "Pause") : tr("Старт", "Start")}</button><button disabled={loading || done || saving} onClick={() => move(end)}>{tr("Вперёд", "Forward")}</button><button disabled={loading || saving || !tokens.length} onClick={() => move(0)}>{tr("С начала", "Restart")}</button></div>
      <label>{tr("Позиция в главе", "Chapter position")}<input aria-label={tr("Позиция в главе", "Chapter position")} type="range" min="0" max={tokens.length || 1} value={index} disabled={loading || !tokens.length || saving} onChange={e => move(Number(e.target.value))} /></label>
      <p>{Math.min(index + 1, tokens.length)} / {tokens.length} {tr("слов", "words")}{done && tokens.length > 0 ? tr(" · Глава завершена", " · Chapter complete") : ""}</p>
      <small>{tr("Пробел — старт/пауза · ←/→ — шаг · Home/End — начало/конец · Esc — к книге. Автоперехода между главами нет. Выберите комфортный темп; эти режимы не гарантируют лучшего понимания.", "Space: play/pause · ←/→: step · Home/End: start/end · Esc: book. Chapters do not advance automatically. Choose a comfortable pace; these modes do not guarantee better comprehension.")}</small>
    </footer>
  </section>;
}
