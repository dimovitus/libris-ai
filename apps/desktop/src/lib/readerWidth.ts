/** Continuous reader measure preference (0 = narrow book column, 1 = edge-to-edge full). */

export const READER_WIDTH_FRAC_KEY = "libris.readerWidthFrac";
/** @deprecated Migrated into {@link READER_WIDTH_FRAC_KEY} on load. */
export const LEGACY_READER_WIDTH_KEY = "libris.readerWidth";

/** Left endpoint: comfortable book measure (~34–41rem band). */
export const READER_WIDTH_MIN_REM = 38;

/** Default ≈ former “medium” chip. */
export const READER_WIDTH_FRAC_DEFAULT = 0.35;

const LEGACY_ENUM_FRAC: Record<string, number> = {
  narrow: 0,
  medium: 0.35,
  wide: 0.72,
  full: 1,
};

export function clampReaderWidthFrac(value: number): number {
  if (!Number.isFinite(value)) return READER_WIDTH_FRAC_DEFAULT;
  return Math.min(1, Math.max(0, +value.toFixed(3)));
}

/** True full / edge-to-edge (same as former Full chip). */
export function isReaderWidthFull(frac: number): boolean {
  return clampReaderWidthFrac(frac) >= 0.999;
}

export function loadReaderWidthFrac(): number {
  try {
    const fracRaw = localStorage.getItem(READER_WIDTH_FRAC_KEY);
    if (fracRaw != null && fracRaw !== "") {
      const n = Number(fracRaw);
      if (Number.isFinite(n)) return clampReaderWidthFrac(n);
    }
    const legacy = localStorage.getItem(LEGACY_READER_WIDTH_KEY);
    if (legacy && legacy in LEGACY_ENUM_FRAC) {
      return LEGACY_ENUM_FRAC[legacy]!;
    }
  } catch {
    /* private mode / blocked storage */
  }
  return READER_WIDTH_FRAC_DEFAULT;
}

export function saveReaderWidthFrac(frac: number): void {
  try {
    localStorage.setItem(READER_WIDTH_FRAC_KEY, String(clampReaderWidthFrac(frac)));
  } catch {
    /* ignore */
  }
}

/** Inline CSS vars for non-full measure (full uses data-reader-width="full"). */
export function readerWidthCssVars(frac: number): Record<string, string> {
  const f = clampReaderWidthFrac(frac);
  if (isReaderWidthFull(f)) return {};
  return { "--reader-width-frac": String(f) };
}
