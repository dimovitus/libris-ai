import type { Chapter } from "@libris/core";

/**
 * Book progress 0–100, blending chapter index with in-chapter scroll fraction (0–1).
 * `scrollFrac` defaults to 0 so chapter-only callers stay valid.
 */
export function computeBookPercent(
  chapterIndex: number,
  chapterCount: number,
  scrollFrac = 0,
): number {
  if (chapterCount <= 0) return 0;
  const frac = Math.min(1, Math.max(0, scrollFrac));
  if (chapterCount === 1) return Math.min(100, Math.max(0, frac * 100));
  const weight = 100 / chapterCount;
  return Math.min(100, Math.max(0, (chapterIndex + frac) * weight));
}

/**
 * Invert {@link computeBookPercent} to recover in-chapter scroll fraction for resume.
 */
export function scrollFracFromBookPercent(
  percent: number,
  chapterIndex: number,
  chapterCount: number,
): number {
  if (chapterCount <= 0) return 0;
  const p = Math.min(100, Math.max(0, percent));
  if (chapterCount === 1) return p / 100;
  const weight = 100 / chapterCount;
  return Math.min(1, Math.max(0, p / weight - chapterIndex));
}

export function formatAuthors(authors: string[]): string {
  if (!authors.length) return "Unknown author";
  if (authors.length === 1) return authors[0];
  if (authors.length === 2) return `${authors[0]} & ${authors[1]}`;
  return `${authors[0]} et al.`;
}

export function chapterLabel(chapter: Chapter, chapterCount: number): string {
  return `Chapter ${chapter.index + 1} of ${chapterCount}`;
}
