/**
 * P4 — Reader auto-scroll prefs + speed helpers.
 * Session run/pause lives in ReaderView; only speed persists.
 * Persist key: libris.autoScroll.prefs.v1
 */

export const AUTO_SCROLL_PREFS_KEY = "libris.autoScroll.prefs.v1";

/** Vertical crawl speed (px / second) via native scrollTop + rAF. */
export const AUTO_SCROLL_SPEED_MIN = 12;
export const AUTO_SCROLL_SPEED_MAX = 120;
export const AUTO_SCROLL_SPEED_DEFAULT = 36;
export const AUTO_SCROLL_SPEED_STEP = 8;

export type AutoScrollState = "idle" | "running" | "paused";

export interface AutoScrollPrefs {
  speedPxPerSec: number;
}

export function clampAutoScrollSpeed(value: number): number {
  return Math.min(
    AUTO_SCROLL_SPEED_MAX,
    Math.max(AUTO_SCROLL_SPEED_MIN, Math.round(value)),
  );
}

export function loadAutoScrollPrefs(): AutoScrollPrefs {
  try {
    const raw = localStorage.getItem(AUTO_SCROLL_PREFS_KEY);
    if (!raw) return { speedPxPerSec: AUTO_SCROLL_SPEED_DEFAULT };
    const parsed = JSON.parse(raw) as Partial<AutoScrollPrefs>;
    return {
      speedPxPerSec:
        typeof parsed.speedPxPerSec === "number"
          ? clampAutoScrollSpeed(parsed.speedPxPerSec)
          : AUTO_SCROLL_SPEED_DEFAULT,
    };
  } catch {
    return { speedPxPerSec: AUTO_SCROLL_SPEED_DEFAULT };
  }
}

export function saveAutoScrollPrefs(patch: Partial<AutoScrollPrefs>): AutoScrollPrefs {
  const next: AutoScrollPrefs = {
    ...loadAutoScrollPrefs(),
    ...patch,
  };
  if (patch.speedPxPerSec != null) {
    next.speedPxPerSec = clampAutoScrollSpeed(patch.speedPxPerSec);
  }
  try {
    localStorage.setItem(AUTO_SCROLL_PREFS_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

export function bumpAutoScrollSpeed(current: number, dir: 1 | -1): number {
  return clampAutoScrollSpeed(current + dir * AUTO_SCROLL_SPEED_STEP);
}

/** Relative label for chrome (e.g. 1.0× at default). */
export function autoScrollSpeedLabel(speedPxPerSec: number): string {
  const rel = speedPxPerSec / AUTO_SCROLL_SPEED_DEFAULT;
  return `${rel.toFixed(1)}×`;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
