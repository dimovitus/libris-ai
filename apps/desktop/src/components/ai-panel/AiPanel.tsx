import { useEffect, useMemo, useRef, useState } from "react";
import { createNoteId } from "@libris/core";
import type { Book, Chapter, Note, Paragraph, SpoilerMode } from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import {
  readCanonByBound,
} from "@libris/db";
import {
  AI_PROVIDER_PRESETS,
  CREDITS_CHANGED_EVENT,
  applyProviderPreset,
  buildReadingContext,
  checkCloudRateLimit,
  createProviderFromSettings,
  loadAiSettings,
  saveAiSettings,
  settingsAreLocal,
  type AiAction,
  type AiActionKind,
  type AiMessage,
  type AiSettings,
  type SummarizeLevel,
  type SummarizeStyle,
  type TranslateMode,
} from "@libris/ai";
import { Button, Panel } from "@libris/ui";
import {
  ensureChapterParagraphs,
  immersionAuthors,
  loadPriorDigest,
} from "../../lib/bookImmersion";
import { loadSpoilerMode, saveSpoilerMode } from "../../lib/spoilerPrefs";
import { busyLabel, loadLocale, t, tf } from "../../lib/locale";
import { formatAiNoteBody } from "../../lib/aiNotes";
import { isClassicUiChrome } from "../../lib/uiChrome";
import { absorbChapterIndex } from "./constants";
import { AiComposer } from "./AiComposer";
import { AiHeader } from "./AiHeader";
import { ContextSummary } from "./ContextSummary";
import { Conversation } from "./Conversation";
import { ModeTabs } from "./ModeTabs";

export type AiSeed =
  | { kind: "ask"; prompt?: string }
  | { kind: "explain" }
  | { kind: "translate" }
  | { kind: "summarize" };

interface AiPanelProps {
  db: LibrisDatabase;
  book: Book;
  chapter: Chapter;
  chapters: Chapter[];
  chapterCount: number;
  percent: number;
  paragraphs: Paragraph[];
  notes: Note[];
  selection?: string;
  focusParagraphId?: string;
  seed?: AiSeed;
  onClose: () => void;
  onMinimize?: () => void;
  onNotesChanged?: () => void;
}

function busyFor(
  locale: ReturnType<typeof loadLocale>,
  kind: AiActionKind,
): string {
  return busyLabel(locale, kind);
}

export function AiPanel({
  db,
  book,
  chapter,
  chapters,
  chapterCount,
  percent,
  paragraphs,
  notes,
  selection,
  focusParagraphId,
  seed,
  onClose,
  onMinimize,
  onNotesChanged,
}: AiPanelProps) {
  const locale = loadLocale();
  const [tab, setTab] = useState<AiActionKind>(seed?.kind ?? "ask");
  const [question, setQuestion] = useState(
    seed?.kind === "ask" ? (seed.prompt ?? "") : "",
  );
  const [translateMode, setTranslateMode] = useState<TranslateMode>("natural");
  const [explainTranslation, setExplainTranslation] = useState(false);
  const [targetLanguage, setTargetLanguage] = useState("");
  const [sumLevel, setSumLevel] = useState<SummarizeLevel>("chapter");
  const [sumStyle, setSumStyle] = useState<SummarizeStyle>("tldr");
  const [sumNoSpoilers, setSumNoSpoilers] = useState(true);
  const [spoilerMode, setSpoilerMode] = useState<SpoilerMode>(() => loadSpoilerMode());
  const [oneShotAnswer, setOneShotAnswer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyText, setBusyText] = useState(() => t(loadLocale(), "absorbing"));
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AiSettings>(() => loadAiSettings());
  const [showSettings, setShowSettings] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [chatHistory, setChatHistory] = useState<AiMessage[]>([]);
  const [chapterParas, setChapterParas] = useState(paragraphs);
  const [outline, setOutline] = useState<string[]>([]);
  const [priorDigest, setPriorDigest] = useState("");
  const [ready, setReady] = useState(false);
  const [savedNoteKeys, setSavedNoteKeys] = useState(() => new Set<string>());
  const [pendingNoteKeys, setPendingNoteKeys] = useState(() => new Set<string>());
  const [savedNotePreviews, setSavedNotePreviews] = useState<Record<string, string>>({});
  const [focusToken, setFocusToken] = useState(0);
  const [knownCast, setKnownCast] = useState<Array<{ name: string; aliases: string[] }>>([]);
  const [knownCanon, setKnownCanon] = useState<
    Array<{ text: string; chapterIndex: number; spoiler: boolean }>
  >([]);
  const [knownTimeline, setKnownTimeline] = useState<
    Array<{ summary: string; chapterIndex: number }>
  >([]);
  const seededRef = useRef(false);
  const lastActionRef = useRef<AiAction | null>(null);

  const provider = useMemo(() => createProviderFromSettings(settings), [settings]);
  const [rateTick, setRateTick] = useState(0);
  const rate = useMemo(() => checkCloudRateLimit(settings), [settings, rateTick]);

  useEffect(() => {
    const refresh = () => setRateTick((n) => n + 1);
    window.addEventListener(CREDITS_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(CREDITS_CHANGED_EVENT, refresh);
  }, []);

  useEffect(() => {
    if (rate.isLocal) {
      setRemaining(null);
      return;
    }
    setRemaining(Number.isFinite(rate.remaining) ? rate.remaining : null);
  }, [rate.isLocal, rate.remaining, rateTick]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setReady(false);
      try {
        const absorbThrough = absorbChapterIndex(spoilerMode, chapter.index, chapters.length);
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
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [db, book.id, chapter.id, chapter.index, chapters, paragraphs, spoilerMode]);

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

  const runAction = async (action: AiAction, historyOverride?: AiMessage[]) => {
    lastActionRef.current = action;
    setBusy(true);
    setBusyText(busyFor(locale, action.kind));
    setError(null);
    try {
      const fresh = loadAiSettings();
      setSettings(fresh);
      const gate = checkCloudRateLimit(fresh);
      if (!gate.allowed) {
        throw new Error(t(locale, "softLimitReached"));
      }
      const live = createProviderFromSettings(fresh);
      const prior = action.kind === "ask" ? (historyOverride ?? chatHistory) : [];
      const res = await live.chat({ action, context, history: prior });
      if (action.kind === "ask") {
        setChatHistory([
          ...prior,
          { role: "user", content: action.question },
          { role: "assistant", content: res.content },
        ]);
        setOneShotAnswer(null);
        setQuestion("");
      } else {
        setOneShotAnswer(res.content);
        const oneshotKey = `oneshot:${action.kind}`;
        setSavedNoteKeys((prev) => {
          if (!prev.has(oneshotKey)) return prev;
          const next = new Set(prev);
          next.delete(oneshotKey);
          return next;
        });
        setSavedNotePreviews((prev) => {
          if (!(oneshotKey in prev)) return prev;
          const next = { ...prev };
          delete next[oneshotKey];
          return next;
        });
      }
      if (typeof res.remainingToday === "number") setRemaining(res.remainingToday);
      else if (!settingsAreLocal(fresh) && Number.isFinite(gate.remaining)) {
        setRemaining(gate.remaining - 1);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const buildCurrentAction = (): AiAction | null => {
    if (tab === "ask") {
      const q = question.trim();
      if (!q) return null;
      return { kind: "ask", question: q };
    }
    if (tab === "explain") return { kind: "explain" };
    if (tab === "translate") {
      return {
        kind: "translate",
        mode: translateMode,
        explain: explainTranslation,
        targetLanguage: targetLanguage.trim() || undefined,
      };
    }
    return {
      kind: "summarize",
      level: sumLevel,
      style: sumStyle,
      noSpoilers: spoilerMode !== "book" || sumNoSpoilers,
    };
  };

  const runCurrent = () => {
    const action = buildCurrentAction();
    if (action) void runAction(action);
  };

  useEffect(() => {
    saveSpoilerMode(spoilerMode);
  }, [spoilerMode]);

  useEffect(() => {
    if (spoilerMode !== "book") setSumNoSpoilers(true);
  }, [spoilerMode]);

  useEffect(() => {
    if (!seed || seededRef.current || !ready) return;
    seededRef.current = true;
    setTab(seed.kind);
    if (seed.kind === "ask" && seed.prompt) {
      setQuestion(seed.prompt);
      void runAction({ kind: "ask", question: seed.prompt });
    } else if (seed.kind === "explain") {
      void runAction({ kind: "explain" });
    } else if (seed.kind === "translate") {
      void runAction({ kind: "translate", mode: "natural", explain: false });
    } else if (seed.kind === "summarize") {
      void runAction({
        kind: "summarize",
        level: "chapter",
        style: "tldr",
        noSpoilers: true,
      });
    }
    // bare ask without prompt → empty welcome
  }, [seed, ready]);

  const saveSettings = () => {
    saveAiSettings(settings);
    setShowSettings(false);
  };

  const passagePreview = selection
    ? selection.length > 140
      ? `${selection.slice(0, 140)}…`
      : selection
    : context.surroundingParagraphs[0]?.text.slice(0, 120);

  const canSend =
    !busy &&
    ready &&
    (tab !== "ask" || question.trim().length > 0) &&
    (tab !== "translate" || Boolean(selection || context.surroundingParagraphs.length));

  const providerLabel = (() => {
    const base = provider.label;
    if (!rate.isLocal && remaining != null && Number.isFinite(remaining)) {
      return `${base} · ${remaining} ${t(locale, "cloudLeft")}`;
    }
    if (rate.isLocal && settings.provider !== "mock") return `${base} · ${t(locale, "local")}`;
    return base;
  })();

  const handleTabChange = (next: AiActionKind) => {
    setTab(next);
    setError(null);
    if (next === "ask") setOneShotAnswer(null);
  };

  const handleFollowUp = () => {
    setTab("ask");
    setFocusToken((n) => n + 1);
  };

  const handleSaveNote = async (body: string, noteKey: string) => {
    if (savedNoteKeys.has(noteKey) || pendingNoteKeys.has(noteKey)) return;
    const kind: AiActionKind =
      noteKey.startsWith("oneshot:")
        ? (noteKey.slice("oneshot:".length) as AiActionKind)
        : "ask";
    let questionText: string | undefined;
    if (kind === "ask") {
      const idx = Number(noteKey.slice("ask:".length));
      if (Number.isFinite(idx) && idx > 0) {
        const prev = chatHistory[idx - 1];
        if (prev?.role === "user") questionText = prev.content;
      }
    }
    const formatted = formatAiNoteBody(locale, kind, body, questionText);
    setPendingNoteKeys((prev) => new Set(prev).add(noteKey));
    try {
      const now = Date.now();
      await db.addNote({
        id: createNoteId(),
        bookId: book.id,
        chapterId: chapter.id,
        paragraphId: focusParagraphId,
        quote: selection?.slice(0, 280),
        body: formatted,
        createdAt: now,
        updatedAt: now,
      });
      setSavedNoteKeys((prev) => new Set(prev).add(noteKey));
      setSavedNotePreviews((prev) => ({ ...prev, [noteKey]: formatted }));
      onNotesChanged?.();
    } finally {
      setPendingNoteKeys((prev) => {
        const next = new Set(prev);
        next.delete(noteKey);
        return next;
      });
    }
  };

  const softLimitCopy = (() => {
    if (rate.isLocal) return null;
    if (!rate.allowed || remaining === 0) {
      return t(locale, "softLimitReached");
    }
    if (rate.usingPack) {
      const left = remaining ?? rate.packRemaining;
      return tf(locale, "softLimitPack", { n: left });
    }
    const left = remaining ?? rate.remaining;
    if (Number.isFinite(left) && left <= 8) {
      return tf(locale, "softLimitNear", { n: left });
    }
    return tf(locale, "softLimitBanner", {
      limit: rate.limit,
    });
  })();

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* ignore */
    }
  };

  const classicChrome = isClassicUiChrome();

  return (
    <Panel
      className={`ai-panel aip${classicChrome ? " aip--classic" : ""}`}
      aria-label={t(locale, "bookAi")}
    >
      <AiHeader
        locale={locale}
        bookTitle={book.title}
        chapterIndex={chapter.index}
        percent={percent}
        spoilerMode={spoilerMode}
        onSpoilerChange={setSpoilerMode}
        onMinimize={onMinimize}
        onClose={onClose}
      />

      <ContextSummary
        locale={locale}
        chapterIndex={chapter.index}
        chapterCount={chapterCount}
        chapterTitle={chapter.title}
        percent={percent}
        selection={selection}
        nearbyPreview={passagePreview}
        castPreview={knownCast.map((c) => c.name)}
        canonPreview={knownCanon.map((f) => f.text)}
        timelinePreview={knownTimeline.map((e) => e.summary)}
      />

      <ModeTabs locale={locale} value={tab} onChange={handleTabChange} />

      {softLimitCopy && (
        <p className="aip-limit-banner" role="status">
          {softLimitCopy}
        </p>
      )}

      <Conversation
        locale={locale}
        bookTitle={book.title}
        selection={selection}
        tab={tab}
        ready={ready}
        busy={busy}
        busyText={busyText}
        error={error}
        chatHistory={chatHistory}
        oneShotAnswer={oneShotAnswer}
        spoilerMode={spoilerMode}
        translateMode={translateMode}
        explainTranslation={explainTranslation}
        targetLanguage={targetLanguage}
        sumLevel={sumLevel}
        sumStyle={sumStyle}
        sumNoSpoilers={sumNoSpoilers}
        onTranslateMode={setTranslateMode}
        onExplainTranslation={setExplainTranslation}
        onTargetLanguage={setTargetLanguage}
        onSumLevel={setSumLevel}
        onSumStyle={setSumStyle}
        onSumNoSpoilers={setSumNoSpoilers}
        onSuggestion={(prompt) => {
          setTab("ask");
          setQuestion(prompt);
          void runAction({ kind: "ask", question: prompt });
        }}
        onQuickAction={(kind) => {
          setTab(kind);
          if (kind === "explain") void runAction({ kind: "explain" });
          else if (kind === "translate") {
            void runAction({ kind: "translate", mode: translateMode, explain: false });
          } else {
            void runAction({
              kind: "summarize",
              level: sumLevel,
              style: sumStyle,
              noSpoilers: spoilerMode !== "book" || sumNoSpoilers,
            });
          }
        }}
        onRetry={() => {
          if (lastActionRef.current) void runAction(lastActionRef.current);
          else runCurrent();
        }}
        onOpenProviderSettings={() => setShowSettings(true)}
        onUseOllama={() => {
          const next = applyProviderPreset("ollama");
          setSettings(next);
          saveAiSettings(next);
          setShowSettings(true);
          if (lastActionRef.current) void runAction(lastActionRef.current);
          else runCurrent();
        }}
        onCopy={handleCopy}
        onRegenerate={() => {
          const last = lastActionRef.current;
          if (!last) return;
          if (last.kind === "ask") {
            const trimmed = chatHistory.slice(0, -2);
            setChatHistory(trimmed);
            setSavedNoteKeys((prev) => {
              let changed = false;
              const next = new Set<string>();
              for (const k of prev) {
                if (k.startsWith("ask:")) {
                  const idx = Number(k.slice(4));
                  if (Number.isFinite(idx) && idx >= trimmed.length) {
                    changed = true;
                    continue;
                  }
                }
                next.add(k);
              }
              return changed ? next : prev;
            });
            setSavedNotePreviews((prev) => {
              const next = { ...prev };
              let changed = false;
              for (const k of Object.keys(next)) {
                if (k.startsWith("ask:")) {
                  const idx = Number(k.slice(4));
                  if (Number.isFinite(idx) && idx >= trimmed.length) {
                    delete next[k];
                    changed = true;
                  }
                }
              }
              return changed ? next : prev;
            });
            void runAction(last, trimmed);
          } else {
            void runAction(last);
          }
        }}
        onFollowUp={handleFollowUp}
        onSaveNote={(text, key) => void handleSaveNote(text, key)}
        savedNoteKeys={savedNoteKeys}
        pendingNoteKeys={pendingNoteKeys}
        savedNotePreviews={savedNotePreviews}
      />

      <AiComposer
        locale={locale}
        tab={tab}
        value={question}
        busy={busy}
        ready={ready}
        canSend={canSend}
        providerLabel={providerLabel}
        showSettings={showSettings}
        focusToken={focusToken}
        onChange={setQuestion}
        onSend={runCurrent}
        onToggleSettings={() => setShowSettings((v) => !v)}
        settingsSlot={
          <section className="aip-config">
            <div className="aip-chip-row">
              {AI_PROVIDER_PRESETS.filter((p) =>
                ["lmstudio", "ollama", "gemini", "anthropic", "openai", "mock"].includes(p.id),
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`aip-chip${settings.provider === p.id ? " active" : ""}`}
                  onClick={() => {
                    const next = applyProviderPreset(p.id);
                    if (settings.apiKey && !next.apiKey) next.apiKey = settings.apiKey;
                    setSettings(next);
                    saveAiSettings(next);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
            {settings.provider !== "mock" &&
              settings.provider !== "gemini" &&
              settings.provider !== "anthropic" && (
                <input
                  placeholder={t(locale, "providerBaseUrl")}
                  value={settings.baseUrl ?? ""}
                  onChange={(e) => setSettings((s) => ({ ...s, baseUrl: e.target.value }))}
                />
              )}
            {settings.provider !== "mock" && (
              <input
                placeholder={t(locale, "providerApiKey")}
                type="password"
                value={settings.apiKey ?? ""}
                onChange={(e) => setSettings((s) => ({ ...s, apiKey: e.target.value }))}
              />
            )}
            {settings.provider !== "mock" && (
              <input
                placeholder={t(locale, "providerModel")}
                value={settings.model ?? ""}
                onChange={(e) => setSettings((s) => ({ ...s, model: e.target.value }))}
              />
            )}
            <Button variant="secondary" onClick={saveSettings}>
              {t(locale, "saveProvider")}
            </Button>
          </section>
        }
      />
    </Panel>
  );
}
