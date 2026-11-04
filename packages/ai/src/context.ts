import type { Note, Paragraph, ReadingContext, SpoilerMode } from "@libris/core";

const MAX_CHAPTER_CORPUS_CHARS = 14_000;
const MAX_PRIOR_DIGEST_CHARS = 10_000;
const MAX_SURROUNDING = 8;

export interface BuildReadingContextInput {
  bookId: string;
  bookTitle: string;
  authors?: string[];
  description?: string;
  chapterId: string;
  chapterIndex: number;
  chapterTitle: string;
  chapterCount: number;
  percent: number;
  selection?: string;
  paragraphs: Paragraph[];
  focusParagraphId?: string;
  notes?: Note[];
  surroundingCount?: number;
  spoilerMode?: SpoilerMode;
  /** Pre-built outline titles (1-based labels ok). */
  chapterOutline?: string[];
  /** Pre-built digest of earlier chapters. */
  priorDigest?: string;
  preferredLanguage?: string;
  /** Confirmed cast within spoiler bound (Context Engine lite). */
  knownCast?: Array<{ name: string; aliases: string[] }>;
  /** Confirmed Canon facts within spoiler bound (Wave 3c). */
  knownCanon?: Array<{ text: string; chapterIndex: number; spoiler: boolean }>;
  /** Confirmed timeline beats within spoiler bound (Wave 3c). */
  knownTimeline?: Array<{ summary: string; chapterIndex: number }>;
}

function clip(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1).trim()}…`;
}

function packParagraphs(paragraphs: Paragraph[], maxChars: number): string {
  const parts: string[] = [];
  let used = 0;
  for (const p of paragraphs) {
    const chunk = p.text.trim();
    if (!chunk) continue;
    if (used + chunk.length + 2 > maxChars) {
      const room = maxChars - used - 1;
      if (room > 80) parts.push(clip(chunk, room));
      break;
    }
    parts.push(chunk);
    used += chunk.length + 2;
  }
  return parts.join("\n\n");
}

export function buildReadingContext(input: BuildReadingContextInput): ReadingContext {
  const surroundingCount = input.surroundingCount ?? MAX_SURROUNDING;
  let surrounding = input.paragraphs;

  if (input.focusParagraphId) {
    const idx = input.paragraphs.findIndex((p) => p.id === input.focusParagraphId);
    if (idx >= 0) {
      const start = Math.max(0, idx - surroundingCount);
      const end = Math.min(input.paragraphs.length, idx + surroundingCount + 1);
      surrounding = input.paragraphs.slice(start, end);
    }
  } else if (input.selection) {
    const idx = input.paragraphs.findIndex((p) => p.text.includes(input.selection!));
    if (idx >= 0) {
      const start = Math.max(0, idx - surroundingCount);
      const end = Math.min(input.paragraphs.length, idx + surroundingCount + 1);
      surrounding = input.paragraphs.slice(start, end);
    } else {
      surrounding = input.paragraphs.slice(0, surroundingCount * 2);
    }
  } else {
    // Prefer a wide window of the chapter when chatting about the book.
    surrounding = input.paragraphs.slice(0, Math.min(input.paragraphs.length, surroundingCount * 4));
  }

  const chapterCorpus = packParagraphs(input.paragraphs, MAX_CHAPTER_CORPUS_CHARS);

  return {
    bookId: input.bookId,
    bookTitle: input.bookTitle,
    authors: input.authors,
    description: input.description ? clip(input.description, 1200) : undefined,
    chapterId: input.chapterId,
    chapterIndex: input.chapterIndex,
    chapterTitle: input.chapterTitle,
    chapterCount: input.chapterCount,
    percent: input.percent,
    selection: input.selection,
    surroundingParagraphs: surrounding.map((p) => ({ id: p.id, text: p.text })),
    chapterCorpus: chapterCorpus || undefined,
    chapterOutline: input.chapterOutline,
    priorDigest: input.priorDigest ? clip(input.priorDigest, MAX_PRIOR_DIGEST_CHARS) : undefined,
    recentNotes: (input.notes ?? []).slice(0, 8).map((n) => ({
      body: n.body,
      quote: n.quote,
    })),
    knownCast: input.knownCast?.length ? input.knownCast : undefined,
    knownCanon: input.knownCanon?.length ? input.knownCanon : undefined,
    knownTimeline: input.knownTimeline?.length ? input.knownTimeline : undefined,
    spoilerMode: input.spoilerMode ?? "safe",
    preferredLanguage: input.preferredLanguage,
  };
}

/** Inclusive 0-based chapter index the model may discuss freely. */
export function spoilerBoundChapterIndex(ctx: ReadingContext): number {
  const mode = ctx.spoilerMode ?? "safe";
  if (mode === "book") return Math.max(0, ctx.chapterCount - 1);
  return ctx.chapterIndex;
}

export { MAX_CHAPTER_CORPUS_CHARS, MAX_PRIOR_DIGEST_CHARS };
