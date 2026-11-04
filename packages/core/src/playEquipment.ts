import type { PlayScenario, PlayState } from "./play.js";

/** Derived display only: does not change dice, actions or replay of existing saves.
 * Unspecified weight is unknown, never implicitly zero. All units are pounds.
 */
export function describePlayEquipment(s: PlayScenario, state: Pick<PlayState, "inventory" | "stats">) {
  let knownWeightLb = 0;
  const unknownItemIds: string[] = [];
  for (const row of state.inventory) {
    if (row.count <= 0) continue;
    const item = s.items.find(item => item.id === row.id);
    if (item?.weightLb === undefined) unknownItemIds.push(row.id);
    else knownWeightLb += item.weightLb * row.count;
  }
  const size = s.mechanics?.size;
  const strength = state.stats.find(stat => stat.id === "STR")?.value;
  const factor = { tiny: 7.5, small: 15, medium: 15, large: 30, huge: 60, gargantuan: 120 };
  const capacityLb = s.rpgSystem === "dnd-2024-basic" && size && strength !== undefined ? strength * factor[size] : undefined;
  const gurps = s.rpgSystem === "gurps4-basic" ? describeGurpsLoad(state.stats, knownWeightLb, unknownItemIds.length === 0, s.mechanics?.gurpsSecondary) : undefined;
  return { knownWeightLb, unknownItemIds, capacityLb, gurps, pushDragLiftLb: capacityLb === undefined ? undefined : capacityLb * 2,
    overloaded: capacityLb === undefined ? undefined : knownWeightLb > capacityLb ? true : unknownItemIds.length ? undefined : false };
}

/** Unmodified human sheet: bought secondary attributes and traits are not inferred. */
function describeGurpsLoad(stats: PlayState["stats"], weight: number, complete: boolean, adjustments = { speedAdjustment: 0, moveAdjustment: 0 }) {
  const stat = (id: string) => stats.find(s => s.id === id)!.value;
  const rawLift = stat("ST") ** 2 / 5;
  const basicLiftLb = rawLift >= 10 ? Math.round(rawLift) : rawLift;
  const basicSpeed = Math.max(0, (stat("DX") + stat("HT")) / 4 + adjustments.speedAdjustment);
  const basicMove = Math.max(0, Math.floor(basicSpeed) + adjustments.moveAdjustment);
  const basicDodge = Math.floor(basicSpeed) + 3;
  const thresholds = [1, 2, 3, 6, 10].map(multiplier => multiplier * basicLiftLb);
  const minimumLevel = thresholds.findIndex(limit => weight <= limit);
  const aboveTable = minimumLevel === -1;
  const level = complete && !aboveTable ? minimumLevel : undefined;
  return { basicLiftLb, basicSpeed, basicMove, basicDodge, thresholds, level, aboveTable,
    secondaryPointCost: adjustments.speedAdjustment * 20 + adjustments.moveAdjustment * 5,
    // Integer numerator avoids 5 * 0.6 rounding below the intended whole number.
    move: level === undefined ? undefined : basicMove === 0 ? 0 : Math.max(1, Math.floor(basicMove * (5 - level) / 5)),
    dodge: level === undefined ? undefined : Math.max(1, basicDodge - level) };
}
