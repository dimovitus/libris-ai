import type { VisualBible, VisualStyleId } from "./types.js";

/** Canonical Style Lock ids (Visual Book Engine). */
export const VISUAL_STYLE_IDS: readonly VisualStyleId[] = [
  "dark_fantasy",
  "anime",
  "manga",
  "oil_painting",
  "graphic_novel",
  "watercolor",
  "semi_realistic",
  "pixel_art",
  "custom",
] as const;

/** Empty Visual Bible ready for Style Lock (Wave 5A). */
export function defaultVisualBible(
  bookId: string,
  styleId: VisualStyleId = "semi_realistic",
): VisualBible {
  return {
    bookId,
    styleId,
    characters: [],
    locations: [],
    illustrations: [],
    updatedAt: Date.now(),
  };
}

/** Persisted Visual Bible means Style Lock is active for the book. */
export function isVisualStyleLocked(bible: VisualBible | null | undefined): boolean {
  return bible != null && Boolean(bible.styleId);
}
