/**
 * Local / curated font families for the Reader Aa menu.
 * Prefer `window.queryLocalFonts()` (Chromium / WebView2) when the user grants permission;
 * otherwise fall back to a curated cross-platform list + optional custom family string.
 */

export interface CuratedFontOption {
  id: string;
  /** CSS font-family value stored in prefs (empty = Libris default / Source Serif). */
  family: string;
  labelKey:
    | "fontFamilyDefault"
    | "fontFamilySourceSerif"
    | "fontFamilyGeorgia"
    | "fontFamilyTimes"
    | "fontFamilyPalatino"
    | "fontFamilyArial"
    | "fontFamilyVerdana"
    | "fontFamilySystem";
}

export const CURATED_READING_FONTS: readonly CuratedFontOption[] = [
  { id: "default", family: "", labelKey: "fontFamilyDefault" },
  { id: "source-serif", family: "Source Serif 4", labelKey: "fontFamilySourceSerif" },
  { id: "georgia", family: "Georgia", labelKey: "fontFamilyGeorgia" },
  { id: "times", family: "Times New Roman", labelKey: "fontFamilyTimes" },
  { id: "palatino", family: "Palatino Linotype", labelKey: "fontFamilyPalatino" },
  { id: "arial", family: "Arial", labelKey: "fontFamilyArial" },
  { id: "verdana", family: "Verdana", labelKey: "fontFamilyVerdana" },
  { id: "system", family: "system-ui", labelKey: "fontFamilySystem" },
] as const;

export type LocalFontsStatus = "idle" | "loading" | "ready" | "denied" | "unsupported";

interface FontDataLike {
  family: string;
}

type QueryLocalFontsFn = () => Promise<FontDataLike[]>;

function getQueryLocalFonts(): QueryLocalFontsFn | null {
  if (typeof window === "undefined") return null;
  const fn = (window as Window & { queryLocalFonts?: QueryLocalFontsFn }).queryLocalFonts;
  return typeof fn === "function" ? fn.bind(window) : null;
}

export function isLocalFontsApiAvailable(): boolean {
  return getQueryLocalFonts() != null;
}

/** Deduped, sorted family names suitable for a select list. */
export function uniqueFontFamilies(fonts: FontDataLike[]): string[] {
  const set = new Set<string>();
  for (const f of fonts) {
    const name = (f.family ?? "").trim();
    if (!name) continue;
    set.add(name);
  }
  return [...set].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

/**
 * Request local fonts (may show a Chromium permission prompt).
 * Returns families on success; status distinguishes deny vs unsupported.
 */
export async function requestLocalFontFamilies(): Promise<{
  status: LocalFontsStatus;
  families: string[];
}> {
  const query = getQueryLocalFonts();
  if (!query) {
    return { status: "unsupported", families: [] };
  }
  try {
    const fonts = await query();
    return { status: "ready", families: uniqueFontFamilies(fonts) };
  } catch (err) {
    const name = err && typeof err === "object" && "name" in err ? String((err as { name: string }).name) : "";
    if (name === "NotAllowedError" || name === "SecurityError") {
      return { status: "denied", families: [] };
    }
    return { status: "unsupported", families: [] };
  }
}

