import { checkPassed, playSystem, rollPlayDice, type PlaySystemId } from "./playSystems.js";
import { fatalModifier } from "./playFatal.js";

/** Public arithmetic only: never reads or reveals the next RNG state. */
export function describePlayCheck(system: PlaySystemId | undefined, stat: number, difficulty: number) {
  const profile = system ? playSystem(system) : { count: 1, sides: 20 };
  if (!Number.isSafeInteger(stat) || !Number.isSafeInteger(difficulty) ||
      (system && (stat < playSystem(system).min || stat > playSystem(system).max))) {
    throw new Error("Libris Play: Invalid check values");
  }
  const rollUnder = system === "gurps4-basic" || system === "custom-d100" || system === "fatal-custom";
  const modifier = system === "dnd-2024-basic" ? Math.floor((stat - 10) / 2)
    : system === "fatal-2004-abilities" ? fatalModifier(stat) : stat;
  const target = rollUnder ? stat - difficulty : difficulty;
  // Convolution counts equiprobable die combinations, NOT equiprobable sums.
  let distribution = [1];
  for (let die = 0; die < profile.count; die++) {
    const next = Array(distribution.length + profile.sides).fill(0) as number[];
    distribution.forEach((ways, sum) => {
      for (let face = 1; face <= profile.sides; face++) next[sum + face] += ways;
    });
    distribution = next;
  }
  const totalCombinations = profile.sides ** profile.count;
  const successfulCombinations = distribution.reduce((sum, ways, roll) =>
    sum + (ways && checkPassed(system, roll, stat, difficulty) ? ways : 0), 0);
  return {
    dice: `${profile.count}d${profile.sides}`, stat, difficulty, modifier: rollUnder ? 0 : modifier,
    target, comparison: rollUnder ? "≤" as const : "≥" as const,
    successfulCombinations, totalCombinations, probability: successfulCombinations / totalCombinations,
  };
}

/** Reconstruct only a completed roll from its pre-turn state. No RNG leaves this API. */
export function explainPlayRoll(system: PlaySystemId | undefined, stat: number, difficulty: number, seed: number) {
  const check = describePlayCheck(system, stat, difficulty);
  const profile = system ? playSystem(system) : { count: 1, sides: 20 };
  const rolled = rollPlayDice(seed, profile.count, profile.sides);
  const success = checkPassed(system, rolled.total, stat, difficulty);
  const total = rolled.total + check.modifier;
  const arithmeticPass = check.comparison === "≤" ? total <= check.target : total >= check.target;
  return { ...check, diceValues: rolled.dice, roll: rolled.total, total, success,
    ruleOverride: success !== arithmeticPass };
}
