import { FATAL_SUBABILITIES, fatalModifier } from "./playFatal.js";
/** Versioned, deliberately limited ability-check profiles. Not full tabletop rules. */
export const PLAY_SYSTEMS = {
  "fatal-2004-abilities": { name: "FATAL 2004 · характеристики", dice: "3d10", count: 3, sides: 10, stats: FATAL_SUBABILITIES, initial: 100, min: 1, max: 300 },
  "dnd-2024-basic": { name: "D&D 2024 · базовые проверки", dice: "1d20", count: 1, sides: 20, stats: ["STR", "DEX", "CON", "INT", "WIS", "CHA"], initial: 10, min: 1, max: 30 },
  "gurps4-basic": { name: "GURPS 4e · базовые проверки", dice: "3d6", count: 3, sides: 6, stats: ["ST", "DX", "IQ", "HT"], initial: 10, min: 1, max: 30 },
  "fuzion-basic": { name: "Fuzion · настраиваемый d10-профиль", dice: "1d10", count: 1, sides: 10, stats: ["INT", "WILL", "PRE", "TECH", "REF", "DEX", "CON", "STR", "BODY", "MOVE"], initial: 3, min: 1, max: 10 },
  "custom-d100": { name: "Пользовательская система · d100", dice: "1d100", count: 1, sides: 100, stats: ["Ability"], initial: 50, min: 1, max: 100 },
  "fatal-custom": { name: "FATAL · пользовательский профиль (правила не подключены)", dice: "1d100", count: 1, sides: 100, stats: ["Ability"], initial: 50, min: 1, max: 100 },
} as const;
export type PlaySystemId = keyof typeof PLAY_SYSTEMS;
export function playSystem(id: PlaySystemId) {
  if (!Object.hasOwn(PLAY_SYSTEMS, id)) throw new Error("Libris Play: Unknown RPG system");
  return PLAY_SYSTEMS[id];
}
export function systemStats(id: PlaySystemId) {
  const profile = playSystem(id);
  return profile.stats.map(name => ({ id: name, name, initial: profile.initial as number, min: profile.min as number, max: profile.max as number }));
}
export function checkPassed(id: PlaySystemId | undefined, roll: number, stat: number, difficulty: number): boolean {
  if (id === "fatal-2004-abilities") return roll > 6 && roll + fatalModifier(stat) >= difficulty;
  if (id === "gurps4-basic") {
    const target = stat - difficulty;
    // GURPS success rolls: 3/4 succeed, 17/18 fail; below effective skill 3 no attempt.
    return target >= 3 && roll < 17 && (roll <= 4 || roll <= target);
  }
  if (id === "custom-d100" || id === "fatal-custom") return roll <= stat - difficulty;
  return roll + (id === "dnd-2024-basic" ? Math.floor((stat - 10) / 2) : stat) >= difficulty;
}
export function checkFormula(id?: PlaySystemId): string {
  if (id === "fatal-2004-abilities") return "3d10 + табличный модификатор ≥ TH; натуральная сумма ≤ 6 — провал";
  if (id === "gurps4-basic") return "3d6 ≤ характеристика − штраф (3/4 успех; 17/18 провал; минимум цели 3)";
  if (id === "custom-d100" || id === "fatal-custom") return "1d100 ≤ характеристика − штраф";
  if (id === "dnd-2024-basic") return "1d20 + floor((характеристика − 10) / 2) ≥ DC";
  if (id === "fuzion-basic") return "1d10 + характеристика ≥ сложность (базовая проверка без навыка)";
  return "1d20 + характеристика ≥ сложность";
}

/** Seeded dice for engine replay and bounded standalone rolls. */
export function rollPlayDice(seed: number, count: number, sides: number) {
  if (!Number.isInteger(seed) || seed < 1 || seed > 0xffffffff || !Number.isInteger(count) || count < 1 || count > 20 ||
      !Number.isInteger(sides) || sides < 2 || sides > 100) throw new Error("Libris Play: Invalid dice");
  let randomState = seed;
  const dice: number[] = [];
  for (let i = 0; i < count; i++) {
    let random = randomState;
    random ^= random << 13; random ^= random >>> 17; random ^= random << 5;
    randomState = random >>> 0;
    dice.push(Math.floor(randomState / 0x100000000 * sides) + 1);
  }
  return { randomState, dice, total: dice.reduce((a, b) => a + b, 0) };
}
