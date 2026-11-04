import type { Book, Chapter, Paragraph } from "@libris/core";
import type { LibrisDatabase } from "@libris/db";

const PRIOR_CHAPTERS = 6;
const PARAS_PER_PRIOR = 8;
const MAX_DIGEST = 10_000;

/**
 * Pull chapter snippets so Book AI can talk as if it has read the book.
 * `upToChapterIndex` is inclusive (spoiler-safe: current chapter; off: last).
 */
export async function loadPriorDigest(
  db: LibrisDatabase,
  chapters: Chapter[],
  upToChapterIndex: number,
): Promise<{ outline: string[]; priorDigest: string }> {
  if (chapters.length === 0) return { outline: [], priorDigest: "" };
  const bound = Math.max(0, Math.min(upToChapterIndex, chapters.length - 1));
  const outline = chapters.slice(0, bound + 1).map((c, i) => c.title || `Chapter ${i + 1}`);

  const window = bound >= chapters.length - 1 ? Math.min(chapters.length - 1, PRIOR_CHAPTERS + 4) : PRIOR_CHAPTERS;
  const start = Math.max(0, bound - window);
  const prior = chapters.slice(start, bound);
  const chunks: string[] = [];
  let used = 0;

  for (const ch of prior) {
    if (used >= MAX_DIGEST) break;
    const paras = await db.getParagraphs(ch.id, { limit: PARAS_PER_PRIOR, offset: 0 });
    const body = paras
      .map((p) => p.text.trim())
      .filter(Boolean)
      .join(" ");
    if (!body) continue;
    const block = `## ${ch.title}\n${body.length > 1600 ? `${body.slice(0, 1599)}…` : body}`;
    if (used + block.length > MAX_DIGEST) {
      chunks.push(block.slice(0, MAX_DIGEST - used));
      break;
    }
    chunks.push(block);
    used += block.length + 2;
  }

  return { outline, priorDigest: chunks.join("\n\n") };
}

export function immersionAuthors(book: Book): string[] {
  return book.authors?.length ? book.authors : [];
}

/** Ensure we have enough current-chapter text for immersion. */
export async function ensureChapterParagraphs(
  db: LibrisDatabase,
  chapterId: string,
  already: Paragraph[],
): Promise<Paragraph[]> {
  if (already.length >= 40) return already;
  const more = await db.getParagraphs(chapterId, { limit: 120, offset: 0 });
  return more.length > already.length ? more : already;
}
