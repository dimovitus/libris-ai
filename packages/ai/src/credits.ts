/**
 * Track M / Wave 6E — purchasable credit packs (stub billing).
 * Pack balance extends daily cloud AI / Visual caps; Microsoft Store IAP later.
 */

export const CREDITS_STORAGE_KEY = "libris.credits.v1";
export const CREDITS_CHANGED_EVENT = "libris-credits-changed";

export type CreditKind = "ai" | "visual";

export interface CreditBalance {
  /** Pack AI actions (beyond daily plan cap). */
  ai: number;
  /** Pack cloud image gens (beyond Creator daily cap; still needs Creator). */
  visual: number;
}

export interface CreditPackSku {
  id: string;
  kind: CreditKind;
  /** Credits added on stub purchase. */
  amount: number;
  /** Display price label only — no real charge. */
  priceLabel: string;
}

/** Stub catalog — honest local add; Store IAP later. */
export const CREDIT_PACKS: readonly CreditPackSku[] = [
  { id: "ai_50", kind: "ai", amount: 50, priceLabel: "$2.99" },
  { id: "ai_200", kind: "ai", amount: 200, priceLabel: "$7.99" },
  { id: "visual_20", kind: "visual", amount: 20, priceLabel: "$4.99" },
  { id: "visual_60", kind: "visual", amount: 60, priceLabel: "$9.99" },
] as const;

const EMPTY: CreditBalance = { ai: 0, visual: 0 };

function clampNonNeg(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

export function loadCreditBalance(): CreditBalance {
  try {
    const raw = localStorage.getItem(CREDITS_STORAGE_KEY);
    if (!raw) return { ...EMPTY };
    const parsed = JSON.parse(raw) as Partial<CreditBalance>;
    return {
      ai: clampNonNeg(Number(parsed.ai) || 0),
      visual: clampNonNeg(Number(parsed.visual) || 0),
    };
  } catch {
    return { ...EMPTY };
  }
}

export function saveCreditBalance(balance: CreditBalance): CreditBalance {
  const next: CreditBalance = {
    ai: clampNonNeg(balance.ai),
    visual: clampNonNeg(balance.visual),
  };
  localStorage.setItem(CREDITS_STORAGE_KEY, JSON.stringify(next));
  try {
    window.dispatchEvent(new CustomEvent(CREDITS_CHANGED_EVENT, { detail: next }));
  } catch {
    /* ignore */
  }
  return next;
}

export function getCreditPack(id: string): CreditPackSku | undefined {
  return CREDIT_PACKS.find((p) => p.id === id);
}

/**
 * Stub purchase: adds pack amount to local balance. No Store / payment.
 * Returns updated balance or null if unknown SKU.
 */
export function purchaseCreditPackStub(packId: string): CreditBalance | null {
  const pack = getCreditPack(packId);
  if (!pack) return null;
  const cur = loadCreditBalance();
  const next =
    pack.kind === "ai"
      ? { ...cur, ai: cur.ai + pack.amount }
      : { ...cur, visual: cur.visual + pack.amount };
  return saveCreditBalance(next);
}

/** Spend one pack credit of the given kind. Returns remaining pack balance for that kind. */
export function spendPackCredit(kind: CreditKind): number {
  const cur = loadCreditBalance();
  if (kind === "ai") {
    if (cur.ai <= 0) return 0;
    const next = saveCreditBalance({ ...cur, ai: cur.ai - 1 });
    return next.ai;
  }
  if (cur.visual <= 0) return 0;
  const next = saveCreditBalance({ ...cur, visual: cur.visual - 1 });
  return next.visual;
}

export function packCreditsRemaining(kind: CreditKind): number {
  const bal = loadCreditBalance();
  return kind === "ai" ? bal.ai : bal.visual;
}
