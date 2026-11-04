/**
 * Track M / Wave 6F — Early Founder Lifetime (stub billing).
 * One-time unlock → Creator entitlements forever on this device. Store IAP later.
 */

export const LIFETIME_STORAGE_KEY = "libris.lifetime.v1";
export const LIFETIME_CHANGED_EVENT = "libris-lifetime-changed";

/** Display price only — no real charge. Range from PROJECT_CONTEXT ($39.99–49.99). */
export const LIFETIME_PRICE_LABEL = "$44.99";

export const LIFETIME_SKU_ID = "early_founder_lifetime";

export interface LifetimeState {
  /** Stub activation flag (device-local). */
  active: boolean;
  /** ISO timestamp when stub-activated; null if never. */
  activatedAt: string | null;
}

const INACTIVE: LifetimeState = { active: false, activatedAt: null };

function parseState(raw: string | null): LifetimeState {
  if (!raw) return { ...INACTIVE };
  if (raw === "1" || raw === "true") {
    return { active: true, activatedAt: new Date().toISOString() };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<LifetimeState> | boolean;
    if (parsed === true) {
      return { active: true, activatedAt: new Date().toISOString() };
    }
    if (typeof parsed === "object" && parsed && parsed.active === true) {
      return {
        active: true,
        activatedAt:
          typeof parsed.activatedAt === "string" && parsed.activatedAt
            ? parsed.activatedAt
            : new Date().toISOString(),
      };
    }
  } catch {
    /* ignore */
  }
  return { ...INACTIVE };
}

export function loadLifetimeState(): LifetimeState {
  try {
    return parseState(localStorage.getItem(LIFETIME_STORAGE_KEY));
  } catch {
    return { ...INACTIVE };
  }
}

export function isLifetimeActive(): boolean {
  return loadLifetimeState().active;
}

function persist(state: LifetimeState): LifetimeState {
  localStorage.setItem(LIFETIME_STORAGE_KEY, JSON.stringify(state));
  try {
    window.dispatchEvent(new CustomEvent(LIFETIME_CHANGED_EVENT, { detail: state }));
  } catch {
    /* ignore */
  }
  return state;
}

/**
 * Stub purchase / activation. No Store charge — marks Lifetime active on this device.
 * Idempotent if already active.
 */
export function activateLifetimeStub(): LifetimeState {
  const cur = loadLifetimeState();
  if (cur.active) return cur;
  return persist({
    active: true,
    activatedAt: new Date().toISOString(),
  });
}

/**
 * QA revoke — clears stub Lifetime so Free/Pro/Creator chips apply again.
 * Not a Store refund path.
 */
export function revokeLifetimeStub(): LifetimeState {
  return persist({ ...INACTIVE });
}
