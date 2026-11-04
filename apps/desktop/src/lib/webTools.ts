/**
 * Non-AI web helpers: Google search + settings-backed web translators.
 * Tauri: dedicated WebviewWindows (Google blocks iframes).
 * Web preview: caller shows in-app side panel / popover.
 *
 * Persist key: libris.webTranslator
 */

import { isTauri } from "@tauri-apps/api/core";
import type { AppLocale } from "./locale";

export const WEB_TRANSLATOR_STORAGE_KEY = "libris.webTranslator";

export type WebTranslatorProvider = "google" | "microsoft" | "yandex";

export const WEB_TRANSLATOR_PROVIDERS: readonly WebTranslatorProvider[] = [
  "google",
  "microsoft",
  "yandex",
] as const;

/** Cap query/text length so URLs stay under practical browser limits. */
export const WEB_QUERY_MAX_CHARS = 1500;

export const LIBRIS_SIDE_WEB_LABEL = "libris-web-side";
export const LIBRIS_POPUP_WEB_LABEL = "libris-web-popup";

const SIDE_WIDTH = 520;
const SIDE_HEIGHT = 780;
const POPUP_WIDTH = 440;
const POPUP_HEIGHT = 620;

export type LibrisWebSurface = "side-window" | "popup-window" | "in-app" | "external";

export type LibrisWebMode = "side" | "popup";

let sideWebOpen = false;
let popupWebOpen = false;

export function isWebTranslatorProvider(
  raw: string | null | undefined,
): raw is WebTranslatorProvider {
  return raw === "google" || raw === "microsoft" || raw === "yandex";
}

export function loadWebTranslator(): WebTranslatorProvider {
  try {
    const raw = localStorage.getItem(WEB_TRANSLATOR_STORAGE_KEY);
    if (isWebTranslatorProvider(raw)) return raw;
  } catch {
    /* ignore */
  }
  return "google";
}

export function saveWebTranslator(provider: WebTranslatorProvider): void {
  localStorage.setItem(WEB_TRANSLATOR_STORAGE_KEY, provider);
}

export function isLibrisSideWebOpen(): boolean {
  return sideWebOpen;
}

export function isLibrisPopupWebOpen(): boolean {
  return popupWebOpen;
}

export function isLibrisWebToolOpen(): boolean {
  return sideWebOpen || popupWebOpen;
}

/** Trim, collapse runs of whitespace, and enforce length cap. */
export function sanitizeWebQuery(raw: string, maxChars = WEB_QUERY_MAX_CHARS): string {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxChars) return cleaned;
  return cleaned.slice(0, maxChars);
}

export function googleSearchUrl(query: string): string {
  const q = sanitizeWebQuery(query);
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}

export function googleTranslateUrl(text: string, targetLang: string): string {
  const q = sanitizeWebQuery(text);
  const tl = encodeURIComponent(targetLang);
  return `https://translate.google.com/?sl=auto&tl=${tl}&text=${encodeURIComponent(q)}`;
}

export function microsoftTranslateUrl(text: string, targetLang: string): string {
  const q = sanitizeWebQuery(text);
  const to = encodeURIComponent(targetLang);
  return `https://www.bing.com/translator?from=auto&to=${to}&text=${encodeURIComponent(q)}`;
}

/** Yandex Translate — optional third provider. */
export function yandexTranslateUrl(text: string, targetLang: string): string {
  const q = sanitizeWebQuery(text);
  const lang = encodeURIComponent(`auto-${targetLang}`);
  return `https://translate.yandex.com/?lang=${lang}&text=${encodeURIComponent(q)}`;
}

/**
 * Target language for web translators from app locale.
 * Source stays `auto` so Ru↔En works without script detection.
 */
export function webTranslateTargetLang(locale: AppLocale): string {
  return locale === "ru" ? "ru" : "en";
}

export function buildWebTranslateUrl(
  text: string,
  locale: AppLocale,
  provider: WebTranslatorProvider = loadWebTranslator(),
): string {
  const tl = webTranslateTargetLang(locale);
  if (provider === "microsoft") return microsoftTranslateUrl(text, tl);
  if (provider === "yandex") return yandexTranslateUrl(text, tl);
  return googleTranslateUrl(text, tl);
}

async function openExternalUrl(url: string): Promise<void> {
  if (isTauri()) {
    await (await import("@tauri-apps/plugin-opener")).openUrl(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

async function sideWindowPlacement(): Promise<{ x?: number; y?: number }> {
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const main = getCurrentWindow();
    const [pos, size, scale] = await Promise.all([
      main.outerPosition(),
      main.outerSize(),
      main.scaleFactor(),
    ]);
    const logicalX = pos.x / scale;
    const logicalY = pos.y / scale;
    const logicalW = size.width / scale;
    return {
      x: Math.round(logicalX + logicalW - 24),
      y: Math.round(logicalY + 48),
    };
  } catch {
    return {};
  }
}

/** Center a popup over the main window (toolbar / AiPopover feel). */
async function popupWindowPlacement(
  anchor?: { x: number; y: number } | null,
): Promise<{ x?: number; y?: number }> {
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const main = getCurrentWindow();
    const [pos, size, scale] = await Promise.all([
      main.outerPosition(),
      main.outerSize(),
      main.scaleFactor(),
    ]);
    const logicalX = pos.x / scale;
    const logicalY = pos.y / scale;
    const logicalW = size.width / scale;
    const logicalH = size.height / scale;

    if (anchor && Number.isFinite(anchor.x) && Number.isFinite(anchor.y)) {
      // Anchor is viewport-relative; map roughly onto the main window frame.
      const ax = logicalX + Math.min(Math.max(anchor.x - POPUP_WIDTH / 2, 16), logicalW - POPUP_WIDTH - 16);
      const ay = logicalY + Math.min(Math.max(anchor.y + 12, 48), logicalH - POPUP_HEIGHT - 24);
      return { x: Math.round(ax), y: Math.round(ay) };
    }

    return {
      x: Math.round(logicalX + (logicalW - POPUP_WIDTH) / 2),
      y: Math.round(logicalY + Math.max(48, (logicalH - POPUP_HEIGHT) / 2)),
    };
  } catch {
    return {};
  }
}

function markOpen(mode: LibrisWebMode, open: boolean): void {
  if (mode === "side") sideWebOpen = open;
  else popupWebOpen = open;
}

/**
 * Open URL in a dedicated WebviewWindow.
 * - `side`: tall panel to the right of the main window (Google search).
 * - `popup`: compact floating window like the selection AI popover (web translate).
 */
export async function openLibrisWeb(opts: {
  url: string;
  title: string;
  mode: LibrisWebMode;
  anchor?: { x: number; y: number } | null;
}): Promise<LibrisWebSurface> {
  const { url, title, mode, anchor } = opts;
  if (!url) return "external";

  if (!isTauri()) {
    return "in-app";
  }

  const label = mode === "side" ? LIBRIS_SIDE_WEB_LABEL : LIBRIS_POPUP_WEB_LABEL;

  try {
    const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
    const existing = await WebviewWindow.getByLabel(label);
    if (existing) {
      try {
        await existing.close();
      } catch {
        /* recreate below */
      }
      markOpen(mode, false);
    }

    const place = mode === "side" ? await sideWindowPlacement() : await popupWindowPlacement(anchor);
    const win = new WebviewWindow(label, {
      url,
      title,
      width: mode === "side" ? SIDE_WIDTH : POPUP_WIDTH,
      height: mode === "side" ? SIDE_HEIGHT : POPUP_HEIGHT,
      resizable: true,
      focus: true,
      ...place,
    });

    const opened = await new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        markOpen(mode, ok);
        resolve(ok);
      };
      void win.once("tauri://created", () => finish(true));
      void win.once("tauri://error", () => finish(false));
      void win.once("tauri://destroyed", () => {
        markOpen(mode, false);
      });
      window.setTimeout(() => finish(true), 800);
    });

    if (!opened) {
      markOpen(mode, false);
      return "in-app";
    }

    return mode === "side" ? "side-window" : "popup-window";
  } catch {
    markOpen(mode, false);
    return "in-app";
  }
}

/** @deprecated Prefer openLibrisWeb — kept for Esc cleanup of either surface. */
export async function openLibrisSideWeb(opts: {
  url: string;
  title: string;
}): Promise<"side-window" | "external"> {
  const surface = await openLibrisWeb({ ...opts, mode: "side" });
  if (surface === "side-window") return "side-window";
  if (surface === "in-app") return "external";
  await openExternalUrl(opts.url);
  return "external";
}

/** Close side and/or popup web windows. Returns whether any window was closed. */
export async function closeLibrisSideWebWindow(): Promise<boolean> {
  return closeLibrisWebWindows();
}

export async function closeLibrisWebWindows(): Promise<boolean> {
  if (!isTauri()) {
    sideWebOpen = false;
    popupWebOpen = false;
    return false;
  }
  let closed = false;
  try {
    const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
    for (const label of [LIBRIS_SIDE_WEB_LABEL, LIBRIS_POPUP_WEB_LABEL]) {
      const existing = await WebviewWindow.getByLabel(label);
      if (!existing) continue;
      try {
        await existing.close();
        closed = true;
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
  sideWebOpen = false;
  popupWebOpen = false;
  return closed;
}

export async function openGoogleSearchSide(query: string, title: string): Promise<LibrisWebSurface> {
  const q = sanitizeWebQuery(query);
  if (!q) return "external";
  return openLibrisWeb({ url: googleSearchUrl(q), title, mode: "side" });
}

export async function openWebTranslatePopup(
  text: string,
  locale: AppLocale,
  title: string,
  opts?: {
    provider?: WebTranslatorProvider;
    anchor?: { x: number; y: number } | null;
  },
): Promise<{ surface: LibrisWebSurface; url: string }> {
  const q = sanitizeWebQuery(text);
  if (!q) return { surface: "external", url: "" };
  const url = buildWebTranslateUrl(q, locale, opts?.provider ?? loadWebTranslator());
  const surface = await openLibrisWeb({
    url,
    title,
    mode: "popup",
    anchor: opts?.anchor,
  });
  return { surface, url };
}

/** @deprecated Use openWebTranslatePopup */
export async function openWebTranslateSide(
  text: string,
  locale: AppLocale,
  title: string,
  provider?: WebTranslatorProvider,
): Promise<void> {
  await openWebTranslatePopup(text, locale, title, { provider });
}

export async function openWebToolExternal(url: string): Promise<void> {
  await openExternalUrl(url);
}
