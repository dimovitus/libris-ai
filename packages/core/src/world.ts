import type { WorldBible } from "./types.js";

/** Empty World Bible ready for Studio 4B drafting / persistence. */
export function defaultWorldBible(bookId = ""): WorldBible {
  return {
    bookId,
    summary: "",
    places: [],
    factions: [],
    rules: [],
    updatedAt: Date.now(),
  };
}

/** True when the bible has enough structure to constrain generation. */
export function hasWorldBibleContent(bible: WorldBible | null | undefined): boolean {
  if (!bible) return false;
  return (
    Boolean(bible.summary.trim()) ||
    bible.places.length > 0 ||
    bible.factions.length > 0 ||
    bible.rules.length > 0 ||
    Boolean(bible.systems?.trim()) ||
    Boolean(bible.history?.trim())
  );
}
