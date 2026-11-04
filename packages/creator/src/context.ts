import type { ReadingContext } from "@libris/core";

/** Minimal ReadingContext so Studio can reuse AiProvider.chat. */
export function studioReadingContext(
  title: string,
  preferredLanguage?: string,
): ReadingContext {
  return {
    bookId: "studio-draft",
    bookTitle: title || "Untitled",
    chapterId: "studio",
    chapterIndex: 0,
    chapterTitle: "Studio",
    chapterCount: 1,
    percent: 0,
    surroundingParagraphs: [],
    recentNotes: [],
    preferredLanguage,
  };
}
