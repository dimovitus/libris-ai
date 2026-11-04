import { useEffect, useState } from "react";
import {
  LIFETIME_CHANGED_EVENT,
  LIFETIME_STORAGE_KEY,
  PLAN_CHANGED_EVENT,
  getPlanEntitlements,
  type PlanEntitlements,
  type PlanTier,
} from "@libris/ai";

/** Live plan entitlements; refreshes on Settings save / Lifetime / storage. */
export function usePlanEntitlements(): PlanEntitlements {
  const [plan, setPlan] = useState<PlanEntitlements>(() => getPlanEntitlements());

  useEffect(() => {
    const refresh = () => setPlan(getPlanEntitlements());
    const onCustom = () => refresh();
    const onStorage = (e: StorageEvent) => {
      if (e.key === "libris.plan.v1" || e.key === LIFETIME_STORAGE_KEY) refresh();
    };
    window.addEventListener(PLAN_CHANGED_EVENT, onCustom);
    window.addEventListener(LIFETIME_CHANGED_EVENT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(PLAN_CHANGED_EVENT, onCustom);
      window.removeEventListener(LIFETIME_CHANGED_EVENT, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  return plan;
}

export function usePlanTier(): PlanTier {
  return usePlanEntitlements().tier;
}
