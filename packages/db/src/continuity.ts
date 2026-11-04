import type { CanonFact, SpoilerMode, TimelineEvent } from "@libris/core";
import type {
  LibrisDatabase,
  ListCanonFactsOptions,
  ListTimelineEventsOptions,
} from "./types.js";

/**
 * Wave 3c continuity hooks for Studio (Phase 4).
 * Read Canon / Timeline filtered by the reader's spoiler chapter bound.
 */

export interface ContinuityBoundInput {
  bookId: string;
  spoilerMode: SpoilerMode;
  /** Current reader chapter (0-based). */
  chapterIndex: number;
  chapterCount: number;
  /** Default true — Studio continuity usually wants confirmed only. */
  confirmedOnly?: boolean;
}

export interface ContinuityBoundResult {
  facts: CanonFact[];
  events: TimelineEvent[];
  /** Inclusive max chapter included; undefined = unbound (Full). */
  maxChapterIndex: number | undefined;
  /** Whether spoiler-flagged facts were included. */
  includeSpoilerFacts: boolean;
}

function absorbChapterIndex(
  spoilerMode: SpoilerMode,
  chapterIndex: number,
  chapterCount: number,
): number {
  if (spoilerMode === "book") return Math.max(0, chapterCount - 1);
  return chapterIndex;
}

/** Map spoiler mode → list options for Canon facts. */
export function canonListOptionsFromBound(
  spoilerMode: SpoilerMode,
  chapterIndex: number,
  chapterCount: number,
  confirmedOnly = true,
): ListCanonFactsOptions {
  const opts: ListCanonFactsOptions = { confirmedOnly };
  if (spoilerMode !== "book") {
    opts.maxChapterIndex = absorbChapterIndex(spoilerMode, chapterIndex, chapterCount);
  }
  // Safe: hide secret/spoiler-flagged facts; Current/Full may include them within bound.
  opts.includeSpoilerFacts = spoilerMode !== "safe";
  return opts;
}

/** Map spoiler mode → list options for Timeline events. */
export function timelineListOptionsFromBound(
  spoilerMode: SpoilerMode,
  chapterIndex: number,
  chapterCount: number,
  confirmedOnly = true,
): ListTimelineEventsOptions {
  const opts: ListTimelineEventsOptions = { confirmedOnly };
  if (spoilerMode !== "book") {
    opts.maxChapterIndex = absorbChapterIndex(spoilerMode, chapterIndex, chapterCount);
  }
  return opts;
}

/**
 * Studio / AI continuity: read chapter-scoped Canon + Timeline for a spoiler bound.
 */
export async function readCanonByBound(
  db: LibrisDatabase,
  input: ContinuityBoundInput,
): Promise<ContinuityBoundResult> {
  const confirmedOnly = input.confirmedOnly !== false;
  const factOpts = canonListOptionsFromBound(
    input.spoilerMode,
    input.chapterIndex,
    input.chapterCount,
    confirmedOnly,
  );
  const eventOpts = timelineListOptionsFromBound(
    input.spoilerMode,
    input.chapterIndex,
    input.chapterCount,
    confirmedOnly,
  );
  const [facts, events] = await Promise.all([
    db.listCanonFacts(input.bookId, factOpts),
    db.listTimelineEvents(input.bookId, eventOpts),
  ]);
  return {
    facts,
    events,
    maxChapterIndex: factOpts.maxChapterIndex,
    includeSpoilerFacts: factOpts.includeSpoilerFacts !== false,
  };
}
