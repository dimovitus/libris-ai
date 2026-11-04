import type { AiSettings, OpenAiCompatibleConfig } from "./types.js";
import { cloudAiDailyLimit, getPlanEntitlements } from "./entitlements.js";
import { loadCreditBalance, packCreditsRemaining, spendPackCredit } from "./credits.js";
import { settingsAreLocal } from "./settings.js";

const USAGE_KEY = "libris.ai.usage.v1";

export function isLocalAiEndpoint(baseUrl: string | undefined): boolean {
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

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function readUsage(): { day: string; count: number } {
  try {
    const raw = localStorage.getItem(USAGE_KEY);
    if (!raw) return { day: todayKey(), count: 0 };
    const parsed = JSON.parse(raw) as { day?: string; count?: number };
    if (parsed.day !== todayKey()) return { day: todayKey(), count: 0 };
    return { day: parsed.day, count: Number(parsed.count) || 0 };
  } catch {
    return { day: todayKey(), count: 0 };
  }
}

function writeUsage(count: number): void {
  localStorage.setItem(USAGE_KEY, JSON.stringify({ day: todayKey(), count }));
}

export interface RateLimitStatus {
  allowed: boolean;
  /** Daily remaining + pack AI remaining (combined headroom for UX). */
  remaining: number;
  /** Plan daily cloud AI limit (does not include packs). */
  limit: number;
  /** Pack AI credits available when daily is exhausted. */
  packRemaining: number;
  /** True when the next use would burn a pack credit (daily exhausted). */
  usingPack: boolean;
  isLocal: boolean;
  tier: ReturnType<typeof getPlanEntitlements>["tier"];
  reason?: string;
}

export function checkCloudRateLimit(
  settings?: AiSettings | OpenAiCompatibleConfig,
): RateLimitStatus {
  const asSettings: AiSettings =
    settings && "provider" in settings && settings.provider
      ? (settings as AiSettings)
      : {
          provider: (settings as OpenAiCompatibleConfig)?.baseUrl ? "openai-compatible" : "mock",
          baseUrl: (settings as OpenAiCompatibleConfig)?.baseUrl ?? "",
          apiKey: (settings as OpenAiCompatibleConfig)?.apiKey,
          model: (settings as OpenAiCompatibleConfig)?.model,
        };

  const plan = getPlanEntitlements();
  if (settingsAreLocal(asSettings)) {
    return {
      allowed: true,
      remaining: Infinity,
      limit: Infinity,
      packRemaining: loadCreditBalance().ai,
      usingPack: false,
      isLocal: true,
      tier: plan.tier,
    };
  }

  const limit = cloudAiDailyLimit(plan.tier);
  const { count } = readUsage();
  const dailyRemaining = Math.max(0, limit - count);
  const packRemaining = packCreditsRemaining("ai");

  if (dailyRemaining > 0) {
    return {
      allowed: true,
      remaining: dailyRemaining + packRemaining,
      limit,
      packRemaining,
      usingPack: false,
      isLocal: false,
      tier: plan.tier,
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
      tier: plan.tier,
    };
  }

  return {
    allowed: false,
    remaining: 0,
    limit,
    packRemaining: 0,
    usingPack: false,
    isLocal: false,
    tier: plan.tier,
    reason: `Daily cloud AI limit reached (${limit}). Use Ollama / LM Studio locally (unlimited), or try again tomorrow.`,
  };
}

export function recordCloudAiUse(
  settings?: AiSettings | OpenAiCompatibleConfig,
): number | undefined {
  const status = checkCloudRateLimit(settings);
  if (status.isLocal) return undefined;
  if (!status.allowed) return undefined;

  if (status.usingPack) {
    const left = spendPackCredit("ai");
    return left;
  }

  const { count } = readUsage();
  const next = count + 1;
  writeUsage(next);
  const dailyLeft = Math.max(0, status.limit - next);
  const packLeft = packCreditsRemaining("ai");
  return dailyLeft + packLeft;
}

/** @deprecated */
export function applyOllamaPreset(): OpenAiCompatibleConfig {
  return {
    baseUrl: "http://127.0.0.1:11434/v1",
    apiKey: "ollama",
    model: "llama3.2",
    provider: "ollama",
  };
}
