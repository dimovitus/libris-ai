/**
 * Desktop wiring for Libris Condense — load source chapters, run pipeline,
 * durable DB checkpoints (+ localStorage cache), save derived book with source map.
 */

import type { Book } from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import {
  condenseCheckpointMatches,
  countWords,
  createCondensePauseHandle,
  createProviderFromSettings,
  loadAiSettings,
  resolveContentKind,
  runCondensePipeline,
  CondensePausedError,
  type CondenseCheckpoint,
  type CondenseContentKind,
  type CondenseJobProgress,
  type CondenseMode,
  type CondensePauseHandle,
  type CondenseTarget,
} from "@libris/ai";
import type { AppLocale } from "./locale";
import { t } from "./locale";

export type { CondensePauseHandle, CondenseCheckpoint, CondenseContentKind };

const CHECKPOINT_KEY_PREFIX = "libris.condense.checkpoint.";

export function condenseCheckpointKey(sourceBookId: string): string {
  return `${CHECKPOINT_KEY_PREFIX}${sourceBookId}`;
}

function parseCheckpointJson(
  raw: string | null | undefined,
  sourceBookId: string,
): CondenseCheckpoint | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as CondenseCheckpoint;
    if (parsed?.version !== 1 || parsed.sourceBookId !== sourceBookId) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** localStorage mirror — fast UI check; DB is source of truth. */
export function loadCondenseCheckpointLocal(
  sourceBookId: string,
): CondenseCheckpoint | null {
  if (typeof localStorage === "undefined") return null;
  try {
    return parseCheckpointJson(
      localStorage.getItem(condenseCheckpointKey(sourceBookId)),
      sourceBookId,
    );
  } catch {
    return null;
  }
}

/** @deprecated Prefer loadCondenseCheckpoint(db, id) — kept for sync UI sniff. */
export function loadCondenseCheckpoint(
  sourceBookId: string,
): CondenseCheckpoint | null {
  return loadCondenseCheckpointLocal(sourceBookId);
}

function saveCondenseCheckpointLocal(cp: CondenseCheckpoint): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(condenseCheckpointKey(cp.sourceBookId), JSON.stringify(cp));
  } catch {
    // Quota / private mode — best-effort.
  }
}

function clearCondenseCheckpointLocal(sourceBookId: string): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(condenseCheckpointKey(sourceBookId));
  } catch {
    // ignore
  }
}

/** Load checkpoint: DB first, then localStorage (migrate into DB when found). */
export async function loadCondenseCheckpointDurable(
  db: LibrisDatabase,
  sourceBookId: string,
): Promise<CondenseCheckpoint | null> {
  try {
    const fromDb = parseCheckpointJson(
      await db.getCondenseCheckpointJson(sourceBookId),
      sourceBookId,
    );
    if (fromDb) {
      saveCondenseCheckpointLocal(fromDb);
      return fromDb;
    }
  } catch {
    // Older DB without table — fall through to localStorage.
  }

  const fromLocal = loadCondenseCheckpointLocal(sourceBookId);
  if (fromLocal) {
    try {
      await db.upsertCondenseCheckpointJson(
        sourceBookId,
        JSON.stringify(fromLocal),
        fromLocal.updatedAt ?? Date.now(),
      );
    } catch {
      // ignore migrate failure
    }
  }
  return fromLocal;
}

export async function saveCondenseCheckpointDurable(
  db: LibrisDatabase,
  cp: CondenseCheckpoint,
): Promise<void> {
  saveCondenseCheckpointLocal(cp);
  try {
    await db.upsertCondenseCheckpointJson(
      cp.sourceBookId,
      JSON.stringify(cp),
      cp.updatedAt ?? Date.now(),
    );
  } catch {
    // DB write failed — localStorage still holds progress.
  }
}

export async function clearCondenseCheckpoint(
  sourceBookId: string,
  db?: LibrisDatabase,
): Promise<void> {
  clearCondenseCheckpointLocal(sourceBookId);
  if (!db) return;
  try {
    await db.deleteCondenseCheckpoint(sourceBookId);
  } catch {
    // ignore
  }
}

/**
 * Map thrown Condense errors to actionable Eng/Ru copy (never swallow the cause).
 */
export function formatCondenseError(err: unknown, locale: AppLocale): string {
  const msg = err instanceof Error ? err.message : String(err);
  const code = msg.trim();

  if (code === "condense_already_abridged") {
    return t(locale, "condenseAlreadyAbridged");
  }
  if (code === "condense_no_chapters" || code === "condense_no_text") {
    return t(locale, "condenseNoChapters");
  }
  if (code === "unexpected_stop") {
    return t(locale, "condenseFailedInterrupted");
  }
  if (code.startsWith("condense_save_failed")) {
    const detail = code.replace(/^condense_save_failed:\s*/i, "").trim();
    return detail
      ? `${t(locale, "condenseFailedSave")} (${truncateDetail(detail)})`
      : t(locale, "condenseFailedSave");
  }

  const lower = code.toLowerCase();
  if (
    /quota|storage|localstorage|sqlite|database|save|persist|disk/i.test(lower)
  ) {
    return `${t(locale, "condenseFailedSave")} (${truncateDetail(code)})`;
  }
  if (
    /rate limit|api key|base url|network|fetch|503|502|429|econnrefused|failed to fetch|empty response|model/i.test(
      lower,
    )
  ) {
    return `${t(locale, "condenseFailedProvider")} (${truncateDetail(code)})`;
  }

  if (code && code !== "Error") {
    return `${t(locale, "condenseFailedGeneric")} (${truncateDetail(code)})`;
  }
  return t(locale, "condenseFailedGeneric");
}

function truncateDetail(s: string, max = 160): string {
  const oneLine = s.replace(/\s+/g, " ").trim();
  return oneLine.length > max ? `${oneLine.slice(0, max - 1)}…` : oneLine;
}

export interface RunCondenseJobInput {
  db: LibrisDatabase;
  sourceBook: Book;
  target: CondenseTarget;
  mode: CondenseMode;
  contentKind?: CondenseContentKind;
  preferredLanguage?: string;
  signal?: AbortSignal;
  pause?: CondensePauseHandle;
  /** When true, resume from durable checkpoint if it matches target/mode/kind. */
  resume?: boolean;
  onProgress?: (p: CondenseJobProgress) => void;
}

export interface RunCondenseJobResult {
  book: Book;
  targetWords: number;
  resultWords: number;
  continuityNotes: string[];
  contentKindUsed: string;
}

export type RunCondenseJobOutcome =
  | { status: "completed"; result: RunCondenseJobResult }
  | { status: "paused"; checkpoint: CondenseCheckpoint };

export { createCondensePauseHandle, CondensePausedError };

/** Load chapter texts from DB and run Condense → saveNormalizedBook (origin: abridged). */
export async function runCondenseJob(
  input: RunCondenseJobInput,
): Promise<RunCondenseJobOutcome> {
  if (input.sourceBook.origin === "abridged") {
    throw new Error("condense_already_abridged");
  }

  const chapters = await input.db.getChapters(input.sourceBook.id);
  if (!chapters.length) {
    throw new Error("condense_no_chapters");
  }

  input.onProgress?.({
    phase: "ANALYZING",
    percent: 1,
    message: "Loading chapters",
  });

  const chapterInputs = [];
  for (const ch of chapters) {
    if (input.signal?.aborted) {
      const err = new Error("cancelled");
      err.name = "AbortError";
      throw err;
    }
    if (input.pause?.isPauseRequested()) {
      const existing = await loadCondenseCheckpointDurable(
        input.db,
        input.sourceBook.id,
      );
      if (existing) {
        return { status: "paused", checkpoint: existing };
      }
      const err = new Error("cancelled");
      err.name = "AbortError";
      throw err;
    }
    const paras = await input.db.getParagraphs(ch.id);
    const text = paras
      .slice()
      .sort((a, b) => a.index - b.index)
      .map((p) => p.text.trim())
      .filter(Boolean)
      .join("\n\n");
    chapterInputs.push({
      index: ch.index,
      title: ch.title?.trim() || `Chapter ${ch.index + 1}`,
      text,
      wordCount: countWords(text),
    });
  }

  const contentKind = input.contentKind ?? "auto";
  const resolvedKind = resolveContentKind(
    contentKind,
    input.sourceBook,
    input.mode,
  );

  let resumeFrom: CondenseCheckpoint | null = null;
  if (input.resume) {
    const cp = await loadCondenseCheckpointDurable(
      input.db,
      input.sourceBook.id,
    );
    if (
      cp &&
      condenseCheckpointMatches(
        cp,
        input.sourceBook.id,
        input.target,
        input.mode,
        resolvedKind,
      )
    ) {
      resumeFrom = cp;
    }
  }

  const provider = createProviderFromSettings(loadAiSettings());
  try {
    const result = await runCondensePipeline(provider, {
      sourceBook: input.sourceBook,
      chapters: chapterInputs,
      target: input.target,
      mode: input.mode,
      contentKind,
      preferredLanguage: input.preferredLanguage,
      signal: input.signal,
      pause: input.pause,
      resumeFrom,
      onProgress: input.onProgress,
      onCheckpoint: (cp) => {
        void saveCondenseCheckpointDurable(input.db, cp);
      },
    });

    try {
      await input.db.saveNormalizedBook(result.normalized);
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      throw new Error(`condense_save_failed: ${detail}`);
    }
    await clearCondenseCheckpoint(input.sourceBook.id, input.db);

    return {
      status: "completed",
      result: {
        book: result.normalized.book,
        targetWords: result.targetWords,
        resultWords: result.resultWords,
        continuityNotes: result.continuityNotes,
        contentKindUsed: result.contentKindUsed,
      },
    };
  } catch (e) {
    if (e instanceof CondensePausedError) {
      await saveCondenseCheckpointDurable(input.db, e.checkpoint);
      return { status: "paused", checkpoint: e.checkpoint };
    }
    throw e;
  }
}
