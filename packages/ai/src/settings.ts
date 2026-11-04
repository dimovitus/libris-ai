import type { AiSettings, AiProviderKind, OpenAiCompatibleConfig } from "./types.js";
import { AI_SETTINGS_KEY, AI_PROVIDER_PRESETS } from "./types.js";

export function aiCredentialScope(settings: Pick<AiSettings, "provider" | "baseUrl">): string | undefined {
  const base = settings.baseUrl?.trim() || (settings.provider === "gemini" ? "https://generativelanguage.googleapis.com" :
    settings.provider === "anthropic" ? "https://api.anthropic.com" : "");
  try {
    const url = new URL(base);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || settings.provider === "mock") return undefined;
    return `${settings.provider}|${url.origin}`;
  } catch { return undefined; }
}

/** Explicitly entered credentials are bound to the currently selected destination. */
export function withAiApiKey(settings: AiSettings, apiKey: string): AiSettings {
  return { ...settings, apiKey, credentialScope: aiCredentialScope(settings) };
}

export function changeAiEndpoint(settings: AiSettings, baseUrl: string): AiSettings {
  const next = { ...settings, baseUrl };
  const scope = aiCredentialScope(settings);
  return scope && scope === aiCredentialScope(next) ? next : { ...next, apiKey: "", credentialScope: undefined };
}

function looksLocalUrl(baseUrl: string | undefined): boolean {
  if (!baseUrl) return false;
  try {
    const u = new URL(baseUrl);
    return (
      u.hostname === "localhost" ||
      u.hostname === "127.0.0.1" ||
      u.hostname === "0.0.0.0" ||
      u.hostname.endsWith(".local")
    );
  } catch {
    return /localhost|127\.0\.0\.1/i.test(baseUrl);
  }
}

export function defaultAiSettings(): AiSettings {
  return { provider: "mock", baseUrl: "", apiKey: "", model: "" };
}

/** Migrate legacy `{ baseUrl, apiKey, model }` → AiSettings. */
export function normalizeAiSettings(raw: unknown): AiSettings {
  if (!raw || typeof raw !== "object") return defaultAiSettings();
  const o = raw as Record<string, unknown>;
  const baseUrl = typeof o.baseUrl === "string" ? o.baseUrl.trim() : "";
  const apiKey = typeof o.apiKey === "string" ? o.apiKey : "";
  const model = typeof o.model === "string" ? o.model : "";
  let provider = o.provider as AiProviderKind | undefined;

  if (!provider) {
    if (!baseUrl) provider = "mock";
    else if (/11434/.test(baseUrl)) provider = "ollama";
    else if (/1234/.test(baseUrl)) provider = "lmstudio";
    else if (/openai\.com/.test(baseUrl)) provider = "openai";
    else if (/generativelanguage\.googleapis/.test(baseUrl)) provider = "gemini";
    else if (/anthropic\.com/.test(baseUrl)) provider = "anthropic";
    else if (/openrouter\.ai/.test(baseUrl)) provider = "openrouter";
    else if (/groq\.com/.test(baseUrl)) provider = "groq";
    else provider = "openai-compatible";
  }

  if (!AI_PROVIDER_PRESETS.some(preset => preset.id === provider)) return defaultAiSettings();
  const scope = aiCredentialScope({ provider, baseUrl });
  // Legacy keys are bound once to their existing destination. Already bound keys
  // cannot follow a programmatic endpoint/provider edit.
  const matches = !o.credentialScope || o.credentialScope === scope;
  return { provider, baseUrl, apiKey: scope && matches ? apiKey : "", model,
    ...(scope ? { credentialScope: scope } : {}) };
}

export function loadAiSettings(): AiSettings {
  try {
    const raw = localStorage.getItem(AI_SETTINGS_KEY);
    if (!raw) return defaultAiSettings();
    return normalizeAiSettings(JSON.parse(raw) as unknown);
  } catch {
    return defaultAiSettings();
  }
}

export function saveAiSettings(settings: AiSettings): void {
  localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(normalizeAiSettings(settings)));
}

export function applyProviderPreset(kind: AiProviderKind): AiSettings {
  const preset = AI_PROVIDER_PRESETS.find((p) => p.id === kind);
  if (!preset) return defaultAiSettings();
  const current = loadAiSettings();
  const scope = aiCredentialScope(preset.settings);
  const sameDestination = scope && scope === aiCredentialScope(current);
  return {
    ...preset.settings,
    apiKey: sameDestination ? current.apiKey || "" : "",
    credentialScope: scope,
    model: sameDestination ? current.model || preset.settings.model || "" : preset.settings.model || "",
  };
}

/** @deprecated */
export function applyOllamaPreset(): OpenAiCompatibleConfig {
  const s = applyProviderPreset("ollama");
  return { baseUrl: s.baseUrl ?? "", apiKey: s.apiKey, model: s.model, provider: "ollama" };
}

export function settingsAreLocal(settings: AiSettings): boolean {
  return (
    settings.provider === "ollama" ||
    settings.provider === "lmstudio" ||
    settings.provider === "mock" ||
    looksLocalUrl(settings.baseUrl)
  );
}
