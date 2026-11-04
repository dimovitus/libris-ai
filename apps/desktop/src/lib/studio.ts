import type { Book } from "@libris/core";
import {
  createCanonFactId,
  createTimelineEventId,
} from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import { readCanonByBound } from "@libris/db";
import type {
  ContinuityEventSeed,
  ContinuityFactSeed,
} from "@libris/creator";
import { formatContinuityForPrompt } from "@libris/creator";
import {
  createProviderFromSettings,
  loadAiSettings,
} from "@libris/ai";
import { localePromptName, type AppLocale } from "./locale";

export async function studioAiProvider() {
  return createProviderFromSettings(loadAiSettings());
}

export function studioPreferredLanguage(locale: AppLocale): string {
  return localePromptName(locale) === "Russian" ? "ru" : "en";
}

/** Pull confirmed cast + Canon/Timeline from an optional source book (continuity seed). */
export async function loadSourceContinuity(
  db: LibrisDatabase,
  sourceBook: Book | null,
): Promise<{
  castNames: string[];
  facts: ContinuityFactSeed[];
  events: ContinuityEventSeed[];
  notes: string;
}> {
  if (!sourceBook) {
    return { castNames: [], facts: [], events: [], notes: "" };
  }
  const chapterCount = Math.max(1, await db.countChapters(sourceBook.id));
  const [cast, bound] = await Promise.all([
    db.listCharacters(sourceBook.id, { confirmedOnly: true }),
    readCanonByBound(db, {
      bookId: sourceBook.id,
      spoilerMode: "book",
      chapterIndex: chapterCount - 1,
      chapterCount,
      confirmedOnly: true,
    }),
  ]);
  const castNames = cast.map((c) => c.name);
  const facts: ContinuityFactSeed[] = bound.facts.map((f) => ({
    text: f.text,
    chapterIndex: f.chapterIndex,
  }));
  const events: ContinuityEventSeed[] = bound.events.map((e) => ({
    summary: e.summary,
    chapterIndex: e.chapterIndex,
  }));
  const notes = [
    `Source book: ${sourceBook.title}`,
    formatContinuityForPrompt(facts, events, castNames),
  ]
    .filter(Boolean)
    .join("\n\n");
  return { castNames, facts, events, notes };
}

export async function persistStudioCanon(
  db: LibrisDatabase,
  bookId: string,
  facts: ContinuityFactSeed[],
  events: ContinuityEventSeed[],
): Promise<void> {
  const now = Date.now();
  for (const f of facts) {
    await db.upsertCanonFact({
      id: createCanonFactId(),
      bookId,
      chapterIndex: f.chapterIndex,
      text: f.text,
      spoiler: false,
      confirmed: true,
      createdAt: now,
      updatedAt: now,
    });
  }
  for (let i = 0; i < events.length; i++) {
    const e = events[i]!;
    await db.upsertTimelineEvent({
      id: createTimelineEventId(),
      bookId,
      chapterIndex: e.chapterIndex,
      summary: e.summary,
      sortOrder: i,
      confirmed: true,
      createdAt: now,
      updatedAt: now,
    });
  }
}
