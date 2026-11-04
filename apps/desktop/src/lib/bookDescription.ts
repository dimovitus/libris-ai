import type { Book } from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import {
  createProviderFromSettings,
  generateBookDescription,
  loadAiSettings,
} from "@libris/ai";
import type { AppLocale } from "./locale";
import { immersionAuthors } from "./bookImmersion";

const OPENING_PARAS = 14;
const OUTLINE_CHAPTERS = 16;

export function hasUsableDescription(description?: string | null): boolean {
  return Boolean(description && description.trim().length >= 24);
}

/** Load light context + call Book AI for a spoiler-light library blurb. */
export async function fetchBookDescriptionText(
  db: LibrisDatabase,
  book: Book,
  locale: AppLocale,
): Promise<string> {
  const chapters = await db.getChapters(book.id, { limit: OUTLINE_CHAPTERS });
  const outline = chapters.map((c, i) => c.title?.trim() || `Chapter ${i + 1}`);
  let openingSnippet = "";
  const first = chapters[0];
  if (first) {
    const paras = await db.getParagraphs(first.id, { limit: OPENING_PARAS, offset: 0 });
    openingSnippet = paras
      .map((p) => p.text.trim())
      .filter(Boolean)
      .join("\n\n");
  }

  const provider = createProviderFromSettings(loadAiSettings());
  return generateBookDescription(provider, {
    title: book.title,
    authors: immersionAuthors(book),
    chapterOutline: outline,
    openingSnippet,
    preferredLanguage: locale,
  });
}

export async function generateAndPersistBookDescription(
  db: LibrisDatabase,
  book: Book,
  locale: AppLocale,
): Promise<string> {
  const text = (await fetchBookDescriptionText(db, book, locale)).trim();
  if (!text) throw new Error("Empty description from AI");
  await db.updateBookDescription(book.id, text);
  return text;
}
