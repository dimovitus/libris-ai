/**
 * In-app translator for «Локальный переводчик».
 *
 * Providers: Google (network, default), Windows on-device Translator (Edge/WebView2),
 * LibreTranslate (self-hosted).
 *
 * Persist key: libris.localTranslator
 */

import { aiFetch, joinApiUrl } from "@libris/ai";
import type { AppLocale } from "./locale";

export const LOCAL_TRANSLATOR_STORAGE_KEY = "libris.localTranslator";

export type LocalTranslatorProvider = "windows" | "google" | "libretranslate";

export type LocalTranslatorSettings = {
  provider: LocalTranslatorProvider;
  /** LibreTranslate base, e.g. http://127.0.0.1:5000 */
  baseUrl: string;
  /** Optional LibreTranslate API key */
  apiKey: string;
  /**
   * Target language ISO 639-1.
   * Empty string = follow app UI locale (ru→ru, else→en).
   */
  targetLang: string;
};

export const DEFAULT_LOCAL_TRANSLATOR: LocalTranslatorSettings = {
  provider: "google",
  baseUrl: "http://127.0.0.1:5000",
  apiKey: "",
  targetLang: "",
};

const TEXT_MAX = 4000;

type TranslatorAvailability = "unavailable" | "downloadable" | "downloading" | "available";

type TranslatorSession = {
  translate: (text: string) => Promise<string>;
  destroy: () => void;
};

type TranslatorStatic = {
  availability: (opts: {
    sourceLanguage: string;
    targetLanguage: string;
  }) => Promise<TranslatorAvailability>;
  create: (opts: {
    sourceLanguage: string;
    targetLanguage: string;
    monitor?: (m: {
      addEventListener: (
        type: "downloadprogress",
        listener: (e: { loaded: number; total: number }) => void,
      ) => void;
    }) => void;
  }) => Promise<TranslatorSession>;
};

function getTranslatorApi(): TranslatorStatic | null {
  const t = (globalThis as { Translator?: TranslatorStatic }).Translator;
  return t ?? null;
}

function isProvider(raw: unknown): raw is LocalTranslatorProvider {
  return raw === "windows" || raw === "google" || raw === "libretranslate";
}

export function loadLocalTranslatorSettings(): LocalTranslatorSettings {
  try {
    const raw = localStorage.getItem(LOCAL_TRANSLATOR_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LOCAL_TRANSLATOR };
    const parsed = JSON.parse(raw) as Partial<LocalTranslatorSettings>;
    const provider: LocalTranslatorProvider = isProvider(parsed.provider)
      ? parsed.provider
      : "google";
    return {
      provider,
      baseUrl:
        typeof parsed.baseUrl === "string" && parsed.baseUrl.trim()
          ? parsed.baseUrl.trim()
          : DEFAULT_LOCAL_TRANSLATOR.baseUrl,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
      targetLang: typeof parsed.targetLang === "string" ? parsed.targetLang.trim() : "",
    };
  } catch {
    return { ...DEFAULT_LOCAL_TRANSLATOR };
  }
}

export function saveLocalTranslatorSettings(settings: LocalTranslatorSettings): void {
  localStorage.setItem(
    LOCAL_TRANSLATOR_STORAGE_KEY,
    JSON.stringify({
      provider: isProvider(settings.provider) ? settings.provider : "google",
      baseUrl: settings.baseUrl.trim() || DEFAULT_LOCAL_TRANSLATOR.baseUrl,
      apiKey: settings.apiKey,
      targetLang: settings.targetLang.trim(),
    }),
  );
}

export function resolveLocalTargetLang(
  settings: LocalTranslatorSettings,
  locale: AppLocale,
): string {
  const custom = settings.targetLang.trim().toLowerCase();
  if (custom) return custom;
  return locale === "ru" ? "ru" : "en";
}

/** Guess source language from script (EN↔RU). */
export function detectSourceLang(text: string, target: string): string {
  const sample = text.slice(0, 200);
  const cyr = (sample.match(/[\u0400-\u04FF]/g) ?? []).join("").length;
  const lat = (sample.match(/[A-Za-z]/g) ?? []).join("").length;
  if (cyr > lat * 0.6) return "ru";
  if (lat > 0) return "en";
  return target === "ru" ? "en" : "ru";
}

export function isLocalTranslatorConfigured(settings = loadLocalTranslatorSettings()): boolean {
  if (settings.provider === "windows") return Boolean(getTranslatorApi());
  if (settings.provider === "google") return true;
  return Boolean(settings.baseUrl.trim());
}

function sanitizeText(raw: string): string {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (cleaned.length <= TEXT_MAX) return cleaned;
  return cleaned.slice(0, TEXT_MAX);
}

export type LocalTranslateResult = {
  translatedText: string;
  detectedSource?: string;
};

function parseGoogleSinglePayload(data: unknown): LocalTranslateResult {
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    throw new Error("google_translate_parse");
  }
  const chunks = data[0] as unknown[];
  const translatedText = chunks
    .map((row) => (Array.isArray(row) && typeof row[0] === "string" ? row[0] : ""))
    .join("")
    .trim();
  if (!translatedText) throw new Error("local_translate_empty");
  const detectedSource = typeof data[2] === "string" ? data[2] : undefined;
  return { translatedText, detectedSource };
}

/** On-device Edge/WebView2 Translator API. */
export async function translateViaWindows(
  text: string,
  target: string,
  source?: string,
): Promise<LocalTranslateResult> {
  const api = getTranslatorApi();
  if (!api) throw new Error("windows_translator_unavailable");

  const sourceLanguage = source ?? detectSourceLang(text, target);
  if (sourceLanguage === target) {
    const flipped = target === "ru" ? "en" : "ru";
    return translateViaWindows(text, flipped, sourceLanguage);
  }

  const availability = await api.availability({
    sourceLanguage,
    targetLanguage: target,
  });
  if (availability === "unavailable") {
    throw new Error("windows_translator_pair_unavailable");
  }

  const session = await api.create({
    sourceLanguage,
    targetLanguage: target,
  });
  try {
    const translatedText = (await session.translate(text)).trim();
    if (!translatedText) throw new Error("local_translate_empty");
    return { translatedText, detectedSource: sourceLanguage };
  } finally {
    try {
      session.destroy();
    } catch {
      /* ignore */
    }
  }
}

export async function windowsTranslatorStatus(
  sourceLanguage: string,
  targetLanguage: string,
): Promise<{ ok: boolean; message: string; availability?: string }> {
  const api = getTranslatorApi();
  if (!api) {
    return { ok: false, message: "windows_translator_unavailable" };
  }
  try {
    const availability = await api.availability({ sourceLanguage, targetLanguage });
    if (availability === "unavailable") {
      return { ok: false, message: "windows_translator_pair_unavailable", availability };
    }
    return { ok: true, message: availability, availability };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Google Translate via a few public endpoints (Tauri HTTP, no CORS).
 * Tries gtx single, then clients5 dict-chrome, then gtx POST.
 */
async function translateViaGoogle(
  text: string,
  target: string,
): Promise<LocalTranslateResult> {
  const errors: string[] = [];

  // 1) Classic gtx GET
  try {
    const url =
      `https://translate.googleapis.com/translate_a/single` +
      `?client=gtx&sl=auto&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(text)}`;
    const res = await aiFetch(url, {
      method: "GET",
      headers: { Accept: "*/*" },
    });
    if (!res.ok) throw new Error(`http_${res.status}`);
    return parseGoogleSinglePayload(await res.json());
  } catch (e) {
    errors.push(`gtx:${e instanceof Error ? e.message : String(e)}`);
  }

  // 2) Chrome dictionary client
  try {
    const url =
      `https://clients5.google.com/translate_a/t` +
      `?client=dict-chrome-ex&sl=auto&tl=${encodeURIComponent(target)}&q=${encodeURIComponent(text)}`;
    const res = await aiFetch(url, {
      method: "GET",
      headers: { Accept: "*/*" },
    });
    if (!res.ok) throw new Error(`http_${res.status}`);
    const data = (await res.json()) as unknown;
    // Often: [["translated"], "en"] or nested like single
    if (Array.isArray(data) && Array.isArray(data[0])) {
      if (typeof data[0][0] === "string") {
        const translatedText = String(data[0][0]).trim();
        if (translatedText) {
          return {
            translatedText,
            detectedSource: typeof data[1] === "string" ? data[1] : undefined,
          };
        }
      }
      return parseGoogleSinglePayload(data);
    }
    throw new Error("parse");
  } catch (e) {
    errors.push(`chrome:${e instanceof Error ? e.message : String(e)}`);
  }

  // 3) gtx POST (avoids very long query strings)
  try {
    const url =
      `https://translate.googleapis.com/translate_a/single` +
      `?client=gtx&sl=auto&tl=${encodeURIComponent(target)}&dt=t`;
    const body = new URLSearchParams({ q: text }).toString();
    const res = await aiFetch(url, {
      method: "POST",
      headers: {
        Accept: "*/*",
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
      },
      body,
    });
    if (!res.ok) throw new Error(`http_${res.status}`);
    return parseGoogleSinglePayload(await res.json());
  } catch (e) {
    errors.push(`gtx_post:${e instanceof Error ? e.message : String(e)}`);
  }

  throw new Error(`google_translate_failed:${errors.join("|")}`);
}

async function translateViaLibre(
  text: string,
  target: string,
  settings: LocalTranslatorSettings,
): Promise<LocalTranslateResult> {
  const base = settings.baseUrl.trim().replace(/\/$/, "");
  if (!base) throw new Error("no_url");

  const body: Record<string, unknown> = {
    q: text,
    source: "auto",
    target,
    format: "text",
  };
  if (settings.apiKey.trim()) body.api_key = settings.apiKey.trim();

  const res = await aiFetch(joinApiUrl(base, "/translate"), {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const fallbackSource = target === "ru" ? "en" : "ru";
    const retryBody = { ...body, source: fallbackSource };
    const retry = await aiFetch(joinApiUrl(base, "/translate"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(retryBody),
    });
    if (!retry.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(
        `local_translate_http_${res.status}${detail ? `: ${detail.slice(0, 180)}` : ""}`,
      );
    }
    const data = (await retry.json()) as { translatedText?: string };
    const translatedText = data.translatedText?.trim();
    if (!translatedText) throw new Error("local_translate_empty");
    return { translatedText, detectedSource: fallbackSource };
  }

  const data = (await res.json()) as {
    translatedText?: string;
    detectedLanguage?: { language?: string };
  };
  const translatedText = data.translatedText?.trim();
  if (!translatedText) throw new Error("local_translate_empty");
  return {
    translatedText,
    detectedSource: data.detectedLanguage?.language,
  };
}

export async function translateLocal(
  text: string,
  locale: AppLocale,
  settings = loadLocalTranslatorSettings(),
): Promise<LocalTranslateResult> {
  const q = sanitizeText(text);
  if (!q) throw new Error("empty");
  const target = resolveLocalTargetLang(settings, locale);

  if (settings.provider === "windows") {
    return translateViaWindows(q, target);
  }
  if (settings.provider === "libretranslate") {
    return translateViaLibre(q, target, settings);
  }
  return translateViaGoogle(q, target);
}

/** Health check per provider. */
export async function testLocalTranslator(
  settings = loadLocalTranslatorSettings(),
): Promise<{ ok: boolean; message: string }> {
  try {
    if (settings.provider === "windows") {
      const target = resolveLocalTargetLang(settings, "ru");
      const source = target === "ru" ? "en" : "ru";
      const st = await windowsTranslatorStatus(source, target);
      if (!st.ok) return { ok: false, message: st.message };
      if (st.availability === "available") {
        const out = await translateViaWindows("ok", target, source);
        return out.translatedText
          ? { ok: true, message: "ok_windows" }
          : { ok: false, message: "empty" };
      }
      return { ok: true, message: st.availability ?? "ok_windows" };
    }

    if (settings.provider === "google") {
      const out = await translateViaGoogle("ok", resolveLocalTargetLang(settings, "en"));
      return out.translatedText
        ? { ok: true, message: "ok_google" }
        : { ok: false, message: "empty" };
    }

    const base = settings.baseUrl.trim().replace(/\/$/, "");
    if (!base) return { ok: false, message: "no_url" };
    const res = await aiFetch(joinApiUrl(base, "/languages"), {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return { ok: false, message: `http_${res.status}` };
    const langs = (await res.json()) as unknown;
    const n = Array.isArray(langs) ? langs.length : 0;
    return { ok: true, message: `ok_${n}` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}
