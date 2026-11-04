/**
 * Centralized reading typography profiles + user fine overrides for the desktop Reader.
 * Applied as `data-reading-profile` on `.reader`; CSS owns optical defaults.
 * User overrides win via inline `--reader-*` CSS variables on `.reader`.
 *
 * Persist key: libris.readingTypography
 * Compatible migration: plain profile id string → prefs with empty overrides.
 */

export const READING_TYPOGRAPHY_STORAGE_KEY = "libris.readingTypography";

export type ReadingTypographyProfileId =
  | "modern"
  | "print"
  | "classic"
  | "eink"
  | "night";

export interface ReadingTypographyProfileMeta {
  id: ReadingTypographyProfileId;
  labelKey:
    | "profileModern"
    | "profilePrint"
    | "profileClassic"
    | "profileEink"
    | "profileNight";
}

/**
 * Default for new / unset prefs — ICE dense path (Classic).
 * Existing `libris.readingTypography` values are respected by the loader.
 */
export const DEFAULT_READING_TYPOGRAPHY_PROFILE: ReadingTypographyProfileId = "classic";

export const READING_TYPOGRAPHY_PROFILES: readonly ReadingTypographyProfileMeta[] = [
  { id: "classic", labelKey: "profileClassic" },
  { id: "print", labelKey: "profilePrint" },
  { id: "modern", labelKey: "profileModern" },
  { id: "eink", labelKey: "profileEink" },
  { id: "night", labelKey: "profileNight" },
] as const;

/** Optional user fine-tuning; `null` / omitted = use profile CSS defaults. */
export interface ReadingTypographyOverrides {
  /** CSS font-family value (quoted family or stack). */
  fontFamily?: string | null;
  /** Letter-spacing in em (kerning-ish tracking). */
  letterSpacingEm?: number | null;
  /** Unitless line-height fine override (chips still set baseline when cleared). */
  lineHeight?: number | null;
  /** Paragraph margin-bottom in em. */
  paraGapEm?: number | null;
  /** First-line indent in em. */
  paraIndentEm?: number | null;
  /** Body ink color override (`#rrggbb`); null = auto from paper/profile. */
  bodyColor?: string | null;
  /** Heading color override; null = follow body ink / profile. */
  headingColor?: string | null;
}

export interface ReadingTypographyPrefs {
  profile: ReadingTypographyProfileId;
  overrides: ReadingTypographyOverrides;
}

const PROFILE_IDS = new Set<string>(READING_TYPOGRAPHY_PROFILES.map((p) => p.id));

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function isReadingTypographyProfileId(raw: string | null | undefined): raw is ReadingTypographyProfileId {
  return typeof raw === "string" && PROFILE_IDS.has(raw);
}

export function emptyTypographyOverrides(): ReadingTypographyOverrides {
  return {};
}

export function defaultReadingTypographyPrefs(): ReadingTypographyPrefs {
  return {
    profile: DEFAULT_READING_TYPOGRAPHY_PROFILE,
    overrides: emptyTypographyOverrides(),
  };
}

function clampNumber(n: number, min: number, max: number, digits = 3): number {
  const v = Math.min(max, Math.max(min, n));
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

function sanitizeColor(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s || s === "auto") return null;
  return HEX_COLOR_RE.test(s) ? s : null;
}

function sanitizeFontFamily(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().slice(0, 120);
  if (!s) return null;
  // Block obvious CSS injection; allow letters, digits, spaces, quotes, commas, hyphens.
  if (!/^[\w\s"',.\-[\]]+$/u.test(s)) return null;
  return s;
}

export function sanitizeTypographyOverrides(raw: unknown): ReadingTypographyOverrides {
  if (!raw || typeof raw !== "object") return emptyTypographyOverrides();
  const o = raw as Record<string, unknown>;
  const out: ReadingTypographyOverrides = {};

  const fontFamily = sanitizeFontFamily(o.fontFamily);
  if (fontFamily) out.fontFamily = fontFamily;

  if (typeof o.letterSpacingEm === "number" && Number.isFinite(o.letterSpacingEm)) {
    out.letterSpacingEm = clampNumber(o.letterSpacingEm, -0.05, 0.2, 4);
  }
  if (typeof o.lineHeight === "number" && Number.isFinite(o.lineHeight)) {
    out.lineHeight = clampNumber(o.lineHeight, 1.2, 2.4, 3);
  }
  if (typeof o.paraGapEm === "number" && Number.isFinite(o.paraGapEm)) {
    out.paraGapEm = clampNumber(o.paraGapEm, 0, 2.5, 3);
  }
  if (typeof o.paraIndentEm === "number" && Number.isFinite(o.paraIndentEm)) {
    out.paraIndentEm = clampNumber(o.paraIndentEm, 0, 3, 3);
  }

  const bodyColor = sanitizeColor(o.bodyColor);
  if (bodyColor) out.bodyColor = bodyColor;
  const headingColor = sanitizeColor(o.headingColor);
  if (headingColor) out.headingColor = headingColor;

  return out;
}

export function hasTypographyOverrides(overrides: ReadingTypographyOverrides): boolean {
  return (
    Boolean(overrides.fontFamily) ||
    overrides.letterSpacingEm != null ||
    overrides.lineHeight != null ||
    overrides.paraGapEm != null ||
    overrides.paraIndentEm != null ||
    Boolean(overrides.bodyColor) ||
    Boolean(overrides.headingColor)
  );
}

/**
 * Build inline CSS custom properties for user overrides.
 * Only set vars that are overridden so profile / chip cascade remains intact.
 */
export function typographyOverrideStyle(
  overrides: ReadingTypographyOverrides,
): Record<string, string> {
  const style: Record<string, string> = {};
  if (overrides.fontFamily) {
    const raw = overrides.fontFamily.trim();
    const fam = raw.includes(",")
      ? raw
      : /^(system-ui|ui-serif|ui-sans-serif|ui-monospace|ui-rounded|serif|sans-serif|monospace)$/i.test(raw)
        ? `${raw}, var(--font-reading)`
        : `"${raw.replace(/"/g, "")}", var(--font-reading)`;
    style["--reader-font-family"] = fam;
  }
  if (overrides.letterSpacingEm != null) {
    style["--reader-letter-spacing"] = `${overrides.letterSpacingEm}em`;
  }
  if (overrides.lineHeight != null) {
    style["--reader-line-height"] = String(overrides.lineHeight);
  }
  if (overrides.paraGapEm != null) {
    style["--reader-para-gap"] = `${overrides.paraGapEm}em`;
  }
  if (overrides.paraIndentEm != null) {
    style["--reader-para-indent"] = `${overrides.paraIndentEm}em`;
  }
  if (overrides.bodyColor) {
    style["--reader-ink"] = overrides.bodyColor;
  }
  if (overrides.headingColor) {
    style["--reader-heading-color"] = overrides.headingColor;
  }
  return style;
}

function parsePrefsRaw(raw: string | null): ReadingTypographyPrefs {
  if (!raw) return defaultReadingTypographyPrefs();

  // Legacy: plain profile id
  if (isReadingTypographyProfileId(raw)) {
    return { profile: raw, overrides: emptyTypographyOverrides() };
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed === "string" && isReadingTypographyProfileId(parsed)) {
      return { profile: parsed, overrides: emptyTypographyOverrides() };
    }
    if (parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      const profile = isReadingTypographyProfileId(obj.profile as string)
        ? (obj.profile as ReadingTypographyProfileId)
        : DEFAULT_READING_TYPOGRAPHY_PROFILE;
      return {
        profile,
        overrides: sanitizeTypographyOverrides(obj.overrides),
      };
    }
  } catch {
    /* ignore */
  }

  return defaultReadingTypographyPrefs();
}

export function loadReadingTypographyPrefs(): ReadingTypographyPrefs {
  try {
    return parsePrefsRaw(localStorage.getItem(READING_TYPOGRAPHY_STORAGE_KEY));
  } catch {
    return defaultReadingTypographyPrefs();
  }
}

export function saveReadingTypographyPrefs(prefs: ReadingTypographyPrefs): void {
  try {
    const profile = isReadingTypographyProfileId(prefs.profile)
      ? prefs.profile
      : DEFAULT_READING_TYPOGRAPHY_PROFILE;
    const overrides = sanitizeTypographyOverrides(prefs.overrides);
    // Keep legacy string form when there are no overrides (smaller + backward-friendly).
    if (!hasTypographyOverrides(overrides)) {
      localStorage.setItem(READING_TYPOGRAPHY_STORAGE_KEY, profile);
      return;
    }
    localStorage.setItem(
      READING_TYPOGRAPHY_STORAGE_KEY,
      JSON.stringify({ profile, overrides }),
    );
  } catch {
    /* ignore */
  }
}

/** @deprecated Prefer loadReadingTypographyPrefs — kept for call-site clarity. */
export function loadReadingTypographyProfile(): ReadingTypographyProfileId {
  return loadReadingTypographyPrefs().profile;
}

/** @deprecated Prefer saveReadingTypographyPrefs. */
export function saveReadingTypographyProfile(id: ReadingTypographyProfileId): void {
  const current = loadReadingTypographyPrefs();
  saveReadingTypographyPrefs({ ...current, profile: id });
}

