import type { AiSettings } from "./types.js";
import {
  canUseVisualCloud,
  getPlanEntitlements,
  visualCloudDailyLimit,
} from "./entitlements.js";
import { loadCreditBalance, packCreditsRemaining, spendPackCredit } from "./credits.js";
import { aiFetch, joinApiUrl } from "./http.js";
import { settingsAreLocal } from "./settings.js";

export { VISUAL_CLOUD_DAILY_SOFT_LIMIT } from "./types.js";

const VISUAL_USAGE_KEY = "libris.visual.usage.v1";

export type VisualImageKind = "portrait" | "scene";

export interface VisualImageRequest {
  prompt: string;
  kind: VisualImageKind;
  /** Stable seed string for mock consistency (style + character id). */
  consistencyKey?: string;
  /** Preferred OpenAI image model when cloud path is used. */
  model?: string;
}

export interface VisualImageResult {
  /** Persistable data URL (SVG mock or PNG from API). */
  dataUrl: string;
  provider: string;
  mocked: boolean;
  remainingToday?: number;
}

export interface VisualCreditStatus {
  allowed: boolean;
  /** Daily remaining + pack visual remaining (combined headroom for UX). */
  remaining: number;
  /** Plan daily cloud visual limit (does not include packs). */
  limit: number;
  /** Pack visual credits available when daily is exhausted. */
  packRemaining: number;
  /** True when the next use would burn a pack credit (daily exhausted). */
  usingPack: boolean;
  isLocal: boolean;
  /** True when plan lacks Creator visual-cloud entitlement. */
  needsUpgrade?: boolean;
  reason?: string;
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function readVisualUsage(): { day: string; count: number } {
  try {
    const raw = localStorage.getItem(VISUAL_USAGE_KEY);
    if (!raw) return { day: todayKey(), count: 0 };
    const parsed = JSON.parse(raw) as { day?: string; count?: number };
    if (parsed.day !== todayKey()) return { day: todayKey(), count: 0 };
    return { day: parsed.day, count: Number(parsed.count) || 0 };
  } catch {
    return { day: todayKey(), count: 0 };
  }
}

function writeVisualUsage(count: number): void {
  localStorage.setItem(VISUAL_USAGE_KEY, JSON.stringify({ day: todayKey(), count }));
}

export function checkVisualCreditLimit(settings: AiSettings): VisualCreditStatus {
  if (settingsAreLocal(settings) || settings.provider === "mock") {
    return {
      allowed: true,
      remaining: Infinity,
      limit: Infinity,
      packRemaining: loadCreditBalance().visual,
      usingPack: false,
      isLocal: true,
    };
  }

  const plan = getPlanEntitlements();
  if (!canUseVisualCloud(plan.tier) || plan.visualCloudDaily <= 0) {
    return {
      allowed: false,
      remaining: 0,
      limit: 0,
      packRemaining: packCreditsRemaining("visual"),
      usingPack: false,
      isLocal: false,
      needsUpgrade: false,
      reason:
        "Cloud image generation is unavailable with the current AI settings. Switch to Mock / local AI for unlimited mock art.",
    };
  }

  const limit = visualCloudDailyLimit(plan.tier);
  const { count } = readVisualUsage();
  const dailyRemaining = Math.max(0, limit - count);
  const packRemaining = packCreditsRemaining("visual");

  if (dailyRemaining > 0) {
    return {
      allowed: true,
      remaining: dailyRemaining + packRemaining,
      limit,
      packRemaining,
      usingPack: false,
      isLocal: false,
    };
  }

  if (packRemaining > 0) {
    return {
      allowed: true,
      remaining: packRemaining,
      limit,
      packRemaining,
      usingPack: true,
      isLocal: false,
    };
  }

  return {
    allowed: false,
    remaining: 0,
    limit,
    packRemaining: 0,
    usingPack: false,
    isLocal: false,
    reason: `Daily cloud visual limit reached (${limit}). Use Mock / local AI (unlimited), or try again tomorrow.`,
  };
}

export function recordVisualCreditUse(settings: AiSettings): number | undefined {
  const status = checkVisualCreditLimit(settings);
  if (status.isLocal || !status.allowed) return undefined;

  if (status.usingPack) {
    return spendPackCredit("visual");
  }

  const { count } = readVisualUsage();
  const next = count + 1;
  writeVisualUsage(next);
  const dailyLeft = Math.max(0, status.limit - next);
  const packLeft = packCreditsRemaining("visual");
  return dailyLeft + packLeft;
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function paletteFromKey(key: string): [string, string, string] {
  const h = hashString(key || "libris");
  const hue = h % 360;
  const hue2 = (hue + 38) % 360;
  const hue3 = (hue + 160) % 360;
  return [
    `hsl(${hue} 42% 28%)`,
    `hsl(${hue2} 36% 52%)`,
    `hsl(${hue3} 28% 72%)`,
  ];
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Deterministic offline illustration so Style Lock identity stays visible without paid APIs. */
export function buildMockVisualDataUrl(
  prompt: string,
  kind: VisualImageKind,
  consistencyKey?: string,
): string {
  const key = consistencyKey?.trim() || prompt.slice(0, 80);
  const [c1, c2, c3] = paletteFromKey(key);
  const title = kind === "portrait" ? "Portrait lock" : "Scene lock";
  const snippet = escapeXml(prompt.replace(/\s+/g, " ").trim().slice(0, 140));
  const accent = kind === "portrait" ? c2 : c3;
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="768" height="768" viewBox="0 0 768 768">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="55%" stop-color="${c2}"/>
      <stop offset="100%" stop-color="${c3}"/>
    </linearGradient>
  </defs>
  <rect width="768" height="768" fill="url(#g)"/>
  <rect x="48" y="48" width="672" height="672" rx="28" fill="rgba(12,10,8,0.28)" stroke="${accent}" stroke-width="2"/>
  ${
    kind === "portrait"
      ? `<circle cx="384" cy="300" r="118" fill="rgba(255,255,255,0.12)" stroke="${accent}" stroke-width="3"/>
         <ellipse cx="384" cy="520" rx="160" ry="110" fill="rgba(255,255,255,0.10)"/>`
      : `<path d="M96 520 L220 360 L340 480 L460 300 L672 520 Z" fill="rgba(255,255,255,0.14)"/>
         <circle cx="560" cy="220" r="54" fill="rgba(255,255,255,0.18)"/>`
  }
  <text x="384" y="640" text-anchor="middle" fill="rgba(255,255,255,0.92)" font-family="Georgia, serif" font-size="28">${escapeXml(title)}</text>
  <text x="384" y="688" text-anchor="middle" fill="rgba(255,255,255,0.72)" font-family="system-ui,sans-serif" font-size="14">${snippet}</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function canUseOpenAiImages(settings: AiSettings): boolean {
  if (!settings.apiKey?.trim()) return false;
  if (settings.provider === "openai") return true;
  if (settings.provider === "openai-compatible" && /openai\.com/i.test(settings.baseUrl ?? "")) {
    return true;
  }
  return false;
}

async function generateOpenAiImage(
  settings: AiSettings,
  request: VisualImageRequest,
): Promise<VisualImageResult> {
  const base = (settings.baseUrl || "https://api.openai.com/v1").replace(/\/$/, "");
  const model = request.model?.trim() || "dall-e-3";
  const prompt = request.prompt.trim().slice(0, 3800);
  const res = await aiFetch(joinApiUrl(base, "/images/generations"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${settings.apiKey!.trim()}`,
    },
    body: JSON.stringify({
      model,
      prompt,
      n: 1,
      size: "1024x1024",
      response_format: "b64_json",
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `Image API ${res.status}: ${body.slice(0, 240) || res.statusText || "request failed"}`,
    );
  }
  const data = (await res.json()) as {
    data?: Array<{ b64_json?: string; url?: string }>;
  };
  const first = data.data?.[0];
  if (first?.b64_json) {
    return {
      dataUrl: `data:image/png;base64,${first.b64_json}`,
      provider: settings.provider,
      mocked: false,
    };
  }
  if (first?.url) {
    const imgRes = await aiFetch(first.url);
    if (!imgRes.ok) throw new Error(`Failed to download generated image (${imgRes.status})`);
    const buf = await imgRes.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
    const b64 = btoa(binary);
    return {
      dataUrl: `data:image/png;base64,${b64}`,
      provider: settings.provider,
      mocked: false,
    };
  }
  throw new Error("Image API returned no image data");
}

/**
 * Generate a Style-Locked visual asset.
 * Mock / local → deterministic SVG. OpenAI (with key) → DALL·E. Else mock fallback.
 */
export async function generateVisualImage(
  settings: AiSettings,
  request: VisualImageRequest,
): Promise<VisualImageResult> {
  const prompt = request.prompt.trim();
  if (!prompt) throw new Error("prompt_required");

  if (canUseOpenAiImages(settings)) {
    const credit = checkVisualCreditLimit(settings);
    if (!credit.allowed) {
      // Non-Creator / out of credits: mock path stays unlimited (no silent "cloud" success).
      if (credit.needsUpgrade) {
        return {
          dataUrl: buildMockVisualDataUrl(prompt, request.kind, request.consistencyKey),
          provider: "mock",
          mocked: true,
        };
      }
      throw new Error(credit.reason ?? "Visual credit limit reached");
    }
    try {
      const result = await generateOpenAiImage(settings, request);
      const remaining = recordVisualCreditUse(settings);
      return { ...result, remainingToday: remaining };
    } catch (e) {
      if (e instanceof Error && /credit limit|Creator entitlement/i.test(e.message)) throw e;
      return {
        dataUrl: buildMockVisualDataUrl(prompt, request.kind, request.consistencyKey),
        provider: "mock-fallback",
        mocked: true,
        remainingToday: credit.remaining,
      };
    }
  }

  // Offline / non-OpenAI providers: mock SVG, no cloud credit burn.
  return {
    dataUrl: buildMockVisualDataUrl(prompt, request.kind, request.consistencyKey),
    provider: "mock",
    mocked: true,
  };
}
