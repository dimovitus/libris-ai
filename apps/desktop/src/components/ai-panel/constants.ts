import type { SpoilerMode } from "@libris/core";

export function absorbChapterIndex(
  spoilerMode: SpoilerMode,
  chapterIndex: number,
  chapterCount: number,
): number {
  if (spoilerMode === "book") return Math.max(0, chapterCount - 1);
  return chapterIndex;
}
