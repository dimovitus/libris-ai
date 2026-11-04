import type { Book, CanonFact, Chapter, SpoilerMode, TimelineEvent } from "@libris/core";
import { createCanonFactId, createTimelineEventId } from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import {
  canonListOptionsFromBound,
  timelineListOptionsFromBound,
} from "@libris/db";
import {
  createProviderFromSettings,
  extractCanonAndTimeline,
  loadAiSettings,
  type CanonFactProposal,
  type TimelineEventProposal,
} from "@libris/ai";
import { immersionAuthors } from "./bookImmersion";
import { loadBookCorpusForCast } from "./characters";
import type { AppLocale } from "./locale";

/** Inclusive max chapter for spoiler-aware Canon/Timeline lists. */
export function canonSpoilerBound(
  spoilerMode: SpoilerMode,
  chapterIndex: number,
  chapterCount: number,
): number | undefined {
  if (spoilerMode === "book") return undefined;
  return Math.min(chapterIndex, Math.max(0, chapterCount - 1));
}

export async function proposeCanonFromBook(
  db: LibrisDatabase,
  book: Book,
  chapters: Chapter[],
  spoilerMode: SpoilerMode,
  chapterIndex: number,
  locale: AppLocale,
): Promise<{ facts: CanonFactProposal[]; events: TimelineEventProposal[] }> {
  const { outline, corpus, bound } = await loadBookCorpusForCast(
    db,
    chapters,
    spoilerMode,
    chapterIndex,
  );
  const cast = await db.listCharacters(book.id, {
    maxFirstSeenChapter: bound,
    confirmedOnly: true,
  });
  const provider = createProviderFromSettings(loadAiSettings());
  return extractCanonAndTimeline(provider, {
    bookId: book.id,
    bookTitle: book.title,
    authors: immersionAuthors(book),
    chapterOutline: outline,
    corpus,
    spoilerMode,
    chapterIndex: bound,
    chapterCount: Math.max(1, chapters.length),
    preferredLanguage: locale,
    knownCastNames: cast.map((c) => c.name),
  });
}

/** Merge AI fact proposals as unconfirmed (skip near-duplicate text). */
export async function mergeCanonFactProposals(
  db: LibrisDatabase,
  bookId: string,
  proposals: CanonFactProposal[],
): Promise<CanonFact[]> {
  const existing = await db.listCanonFacts(bookId);
  const byText = new Map(existing.map((f) => [f.text.toLowerCase(), f]));
  const now = Date.now();
  const created: CanonFact[] = [];

  for (const p of proposals) {
    const key = p.text.toLowerCase();
    const prev = byText.get(key);
    if (prev) {
      const updated: CanonFact = {
        ...prev,
        chapterIndex: Math.min(prev.chapterIndex, p.chapterIndex),
        spoiler: prev.spoiler || p.spoiler,
        updatedAt: now,
      };
      await db.upsertCanonFact(updated);
      created.push(updated);
      continue;
    }
    const row: CanonFact = {
      id: createCanonFactId(),
      bookId,
      chapterIndex: p.chapterIndex,
      text: p.text,
      spoiler: p.spoiler,
      confirmed: false,
      createdAt: now,
      updatedAt: now,
    };
    await db.upsertCanonFact(row);
    byText.set(key, row);
    created.push(row);
  }
  return created;
}

/** Merge AI timeline proposals as unconfirmed. */
export async function mergeTimelineProposals(
  db: LibrisDatabase,
  bookId: string,
  proposals: TimelineEventProposal[],
): Promise<TimelineEvent[]> {
  const existing = await db.listTimelineEvents(bookId);
  const byKey = new Map(
    existing.map((e) => [`${e.chapterIndex}:${e.summary.toLowerCase()}`, e]),
  );
  const now = Date.now();
  const created: TimelineEvent[] = [];
  let sortCursor = existing.reduce((m, e) => Math.max(m, e.sortOrder), -1) + 1;

  for (const p of proposals) {
    const key = `${p.chapterIndex}:${p.summary.toLowerCase()}`;
    if (byKey.has(key)) continue;
    const row: TimelineEvent = {
      id: createTimelineEventId(),
      bookId,
      chapterIndex: p.chapterIndex,
      summary: p.summary,
      sortOrder: sortCursor++,
      confirmed: false,
      createdAt: now,
      updatedAt: now,
    };
    await db.upsertTimelineEvent(row);
    byKey.set(key, row);
    created.push(row);
  }
  return created;
}

export async function loadCanonLists(
  db: LibrisDatabase,
  bookId: string,
  spoilerMode: SpoilerMode,
  chapterIndex: number,
  chapterCount: number,
): Promise<{ facts: CanonFact[]; events: TimelineEvent[] }> {
  const factOpts = canonListOptionsFromBound(
    spoilerMode,
    chapterIndex,
    chapterCount,
    false,
  );
  const eventOpts = timelineListOptionsFromBound(
    spoilerMode,
    chapterIndex,
    chapterCount,
    false,
  );
  const [facts, events] = await Promise.all([
    db.listCanonFacts(bookId, factOpts),
    db.listTimelineEvents(bookId, eventOpts),
  ]);
  return { facts, events };
}
