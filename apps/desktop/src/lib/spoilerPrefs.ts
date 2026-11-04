import type { SpoilerMode } from "@libris/core";

const KEY = "libris.ai.spoilerMode";

export function loadSpoilerMode(): SpoilerMode {
  const raw = localStorage.getItem(KEY);
  if (raw === "safe" || raw === "chapter" || raw === "book") return raw;
  return "safe";
}

export function saveSpoilerMode(mode: SpoilerMode): void {
  localStorage.setItem(KEY, mode);
}

/** On = no future plot; Off = whole book allowed. */
export function isSpoilerSafe(mode: SpoilerMode = loadSpoilerMode()): boolean {
  return mode !== "book";
}

export function spoilerModeFromSafe(safe: boolean): SpoilerMode {
  return safe ? "safe" : "book";
}
