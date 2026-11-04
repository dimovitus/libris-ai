/**
 * Entitlements — product currently ships without paid tiers.
 * All feature gates resolve as full (Creator-class) access.
 * Plan storage helpers remain for possible future billing;
 * Settings no longer exposes plan switchers.
 */

export type PlanTier = "free" | "pro" | "creator";

export const PLAN_STORAGE_KEY = "libris.plan.v1";
export const PLAN_CHANGED_EVENT = "libris-plan-changed";

export const PLAN_TIERS: PlanTier[] = ["free", "pro", "creator"];

export interface PlanEntitlements {
  tier: PlanTier;
  /** Daily cloud AI actions (chat / translate / summarize / …). Local/mock bypass. */
  cloudAiDaily: number;
  /** Daily cloud image gens. 0 = cloud visual not entitled. Local/mock bypass. */
  visualCloudDaily: number;
  studio: boolean;
  /** Libris Condense (Abridged Edition) — same class as Studio derived-book generation. */
  condense: boolean;
  visualCloud: boolean;
  exportCreated: boolean;
  /** Cross-book phrase compare (Wave 6D). Plain library search stays free. */
  multiBookCompare: boolean;
}

/** Canonical limits — all tiers match full access while premium UX is retired. */
const FULL_ACCESS: Omit<PlanEntitlements, "tier"> = {
  cloudAiDaily: 500,
  visualCloudDaily: 40,
  studio: true,
  condense: true,
  visualCloud: true,
  exportCreated: true,
  multiBookCompare: true,
};

export const PLAN_LIMITS: Record<PlanTier, Omit<PlanEntitlements, "tier">> = {
  free: { ...FULL_ACCESS },
  pro: { ...FULL_ACCESS },
  creator: { ...FULL_ACCESS },
};

export function isPlanTier(value: unknown): value is PlanTier {
  return value === "free" || value === "pro" || value === "creator";
}

export function loadPlanTier(): PlanTier {
  try {
    const raw = localStorage.getItem(PLAN_STORAGE_KEY);
    if (isPlanTier(raw)) return raw;
  } catch {
    /* SSR / private mode */
  }
  return "free";
}

export function savePlanTier(tier: PlanTier): void {
  localStorage.setItem(PLAN_STORAGE_KEY, tier);
  try {
    window.dispatchEvent(new CustomEvent(PLAN_CHANGED_EVENT, { detail: { tier } }));
  } catch {
    /* ignore */
  }
}

/**
 * Effective tier for gates: always full (Creator-class) access.
 * Stored plan / Lifetime retained in storage modules for future billing; ignored here.
 */
export function getEffectivePlanTier(_stored: PlanTier = loadPlanTier()): PlanTier {
  return "creator";
}

export function getPlanEntitlements(tier?: PlanTier): PlanEntitlements {
  const effective = getEffectivePlanTier(tier ?? loadPlanTier());
  return { tier: effective, ...PLAN_LIMITS[effective] };
}

export function canAccessStudio(_tier?: PlanTier): boolean {
  return true;
}

/** Condense is no longer plan-gated. */
export function canAccessCondense(_tier?: PlanTier): boolean {
  return true;
}

export function canExportCreatedBooks(_tier?: PlanTier): boolean {
  return true;
}

export function canUseVisualCloud(_tier?: PlanTier): boolean {
  return true;
}

export function canCompareMultiBook(_tier?: PlanTier): boolean {
  return true;
}

export function cloudAiDailyLimit(tier?: PlanTier): number {
  return getPlanEntitlements(tier).cloudAiDaily;
}

export function visualCloudDailyLimit(tier?: PlanTier): number {
  return getPlanEntitlements(tier).visualCloudDaily;
}

/** No paid upgrade path while premium UX is retired. */
export function upgradeTarget(_tier?: PlanTier): "pro" | "creator" | null {
  return null;
}
