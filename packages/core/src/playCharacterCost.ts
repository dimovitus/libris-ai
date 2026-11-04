import { playSystem, type PlaySystemId } from "./playSystems.js";

/** Attribute costs only. Never implies that the full character is legal. */
export function playCharacterAttributeCost(system: PlaySystemId, stats: { id: string; initial: number }[]) {
  const profile = playSystem(system);
  if (stats.length !== profile.stats.length || new Set(stats.map(s => s.id)).size !== stats.length ||
    stats.some(s => !profile.stats.some(id => id === s.id) || !Number.isInteger(s.initial) || s.initial < profile.min || s.initial > profile.max)) {
    throw new Error("Libris Play: Invalid attributes for cost calculation");
  }
  if (system === "gurps4-basic") {
    const rows = stats.map(s => ({ id: s.id, points: (s.initial - 10) * (["DX", "IQ"].includes(s.id) ? 20 : 10) }));
    return { kind: "gurps" as const, rows, total: rows.reduce((sum, s) => sum + s.points, 0) };
  }
  if (system === "fuzion-basic") {
    const rows = stats.map(s => ({ id: s.id, points: s.initial }));
    return { kind: "fuzion" as const, rows, total: rows.reduce((sum, s) => sum + s.points, 0) };
  }
  if (system === "dnd-2024-basic") {
    // Point-buy applies to base scores only, before background and later increases.
    if (stats.some(s => s.initial < 8 || s.initial > 15)) return null;
    const costs = [0,1,2,3,4,5,7,9];
    const rows = stats.map(s => ({ id: s.id, points: costs[s.initial - 8] }));
    return { kind: "dnd-point-buy" as const, rows, total: rows.reduce((sum, s) => sum + s.points, 0) };
  }
  return null;
}
