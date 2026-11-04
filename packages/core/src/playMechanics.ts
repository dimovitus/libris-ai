import type { PlayAction, PlayScenario, PlayState } from "./play.js";
import { fatalModifier } from "./playFatal.js";
import { playSystem, rollPlayDice } from "./playSystems.js";
import { describePlayCheck, explainPlayRoll } from "./playChecks.js";

/** Host-owned sheet. v1 saves have no mechanics and keep their original dice. */
export interface PlayMechanics {
  version: "2";
  level?: number;
  gurpsSecondary?: { speedAdjustment: number; moveAdjustment: number };
  size?: "tiny" | "small" | "medium" | "large" | "huge" | "gargantuan";
  dice?: "d10" | "3d6";
  skills: { id: string; name: string; statIds: string[]; rating: number; learningPenalty?: number }[];
}
export interface PlayCheckOptions {
  skillId?: string;
  modifier?: number;
  advantage?: boolean;
  disadvantage?: boolean;
}
function requireRule(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(`Libris Play: ${message}`);
}
export function validatePlayMechanics(s: PlayScenario) {
  const m = s.mechanics;
  const checks = s.scenes.flatMap(scene => scene.actions.flatMap(a => a.check ? [a.check] : []));
  requireRule(m !== null, "Invalid mechanics");
  if (!m) {
    requireRule(checks.every(c => c.skillId === undefined && c.modifier === undefined && c.advantage === undefined && c.disadvantage === undefined), "Extended checks require mechanics v2");
    return;
  }
  requireRule(s.rpgSystem && m.version === "2" && Array.isArray(m.skills) && m.skills.length <= 50, "Invalid mechanics v2");
  requireRule(Object.keys(m).every(k => ["version", "level", "dice", "skills", "size", "gurpsSecondary"].includes(k)), "Unknown mechanics field");
  if (m.gurpsSecondary !== undefined) {
    const g = m.gurpsSecondary;
    requireRule(s.rpgSystem === "gurps4-basic" && g && typeof g === "object" && !Array.isArray(g), "Invalid GURPS secondary attributes");
    requireRule(Object.keys(g).every(k => ["speedAdjustment", "moveAdjustment"].includes(k)), "Unknown GURPS secondary field");
    requireRule(typeof g.speedAdjustment === "number" && Number.isInteger(g.speedAdjustment * 4) && Math.abs(g.speedAdjustment) <= 20 && Number.isInteger(g.moveAdjustment) && Math.abs(g.moveAdjustment) <= 100, "Invalid GURPS secondary adjustment");
    const speed = ((s.stats.find(x => x.id === "DX")?.initial ?? 0) + (s.stats.find(x => x.id === "HT")?.initial ?? 0)) / 4 + g.speedAdjustment;
    requireRule(speed >= 0 && Math.floor(speed) + g.moveAdjustment >= 0, "GURPS Speed and Move must be nonnegative");
  }
  requireRule(m.size === undefined || (s.rpgSystem === "dnd-2024-basic" && ["tiny", "small", "medium", "large", "huge", "gargantuan"].includes(m.size)), "Invalid creature size");
  requireRule(m.level === undefined || (s.rpgSystem === "dnd-2024-basic" && Number.isInteger(m.level) && m.level >= 1 && m.level <= 20), "D&D level must be 1–20");
  requireRule(s.rpgSystem !== "dnd-2024-basic" || m.level !== undefined, "D&D level is required");
  requireRule(m.dice === undefined || (s.rpgSystem === "fuzion-basic" && ["d10", "3d6"].includes(m.dice)), "Dice option belongs to Fuzion");
  requireRule(new Set(m.skills.map(x => x.id)).size === m.skills.length, "Duplicate skill id");
  for (const skill of m.skills) {
    requireRule(skill && Object.keys(skill).every(k => ["id", "name", "statIds", "rating", "learningPenalty"].includes(k)), "Unknown skill field");
    requireRule(typeof skill.id === "string" && skill.id.trim() && skill.id.length <= 256 && typeof skill.name === "string" && skill.name.trim() && skill.name.length <= 100, "Invalid skill identity");
    requireRule(Array.isArray(skill.statIds) && skill.statIds.length > 0 && skill.statIds.length <= 20 && new Set(skill.statIds).size === skill.statIds.length && skill.statIds.every(id => s.stats.some(x => x.id === id)), "Invalid skill attributes");
    requireRule(s.rpgSystem === "fatal-2004-abilities" || skill.statIds.length === 1, "Only FATAL uses multiple skill attributes");
    const max = s.rpgSystem === "dnd-2024-basic" ? 2 : s.rpgSystem === "fuzion-basic" ? 10 : s.rpgSystem === "gurps4-basic" ? 99 : s.rpgSystem === "fatal-2004-abilities" ? 999 : 100;
    requireRule(Number.isInteger(skill.rating) && skill.rating >= 0 && skill.rating <= max, "Invalid skill rating");
    requireRule(skill.learningPenalty === undefined || (s.rpgSystem === "fatal-2004-abilities" && Number.isInteger(skill.learningPenalty) && skill.learningPenalty >= 0 && skill.learningPenalty <= 999), "Invalid learning penalty");
  }
  for (const c of checks) {
    requireRule(c.skillId === undefined || (typeof c.skillId === "string" && m.skills.some(x => x.id === c.skillId)), "Unknown skill");
    requireRule(c.modifier === undefined || (Number.isInteger(c.modifier) && Math.abs(c.modifier) <= 100), "Invalid situational modifier");
    for (const key of ["advantage", "disadvantage"] as const) requireRule(c[key] === undefined || (s.rpgSystem === "dnd-2024-basic" && typeof c[key] === "boolean"), "Advantage belongs to D&D");
  }
}
function context(s: PlayScenario, state: Pick<PlayState, "stats">, c: NonNullable<PlayAction["check"]>) {
  const stat = state.stats.find(x => x.id === c.statId)!.value;
  const m = s.mechanics!;
  const skill = m.skills.find(x => x.id === c.skillId);
  const bonus = c.modifier ?? 0;
  const system = s.rpgSystem;
  const under = system === "gurps4-basic" || system === "custom-d100" || system === "fatal-custom";
  let modifier = stat + (skill?.rating ?? 0) + bonus;
  if (system === "dnd-2024-basic") modifier = Math.floor((stat - 10) / 2) + (skill?.rating ?? 0) * (2 + Math.floor((m.level! - 1) / 4)) + bonus;
  if (system === "fatal-2004-abilities") modifier = (skill ? Math.trunc(skill.statIds.reduce((sum, id) => sum + fatalModifier(state.stats.find(x => x.id === id)!.value), 0) / skill.statIds.length) + skill.rating - (skill.rating >= 5 ? 0 : skill.learningPenalty ?? 0) : fatalModifier(stat)) + bonus;
  const target = under ? (skill?.rating ?? stat) + bonus - c.difficulty : c.difficulty;
  const advantage = system === "dnd-2024-basic" && Boolean(c.advantage) !== Boolean(c.disadvantage) ? (c.advantage ? 1 : -1) : 0;
  const profile = playSystem(system!);
  const count = system === "fuzion-basic" ? (m.dice === "3d6" ? 3 : 1) : profile.count;
  const sides = system === "fuzion-basic" ? (m.dice === "3d6" ? 6 : 10) : profile.sides;
  return { stat, target, modifier: under ? 0 : modifier, count, sides, advantage, under, system, skillName: skill?.name };
}
function result(ctx: ReturnType<typeof context>, natural: number, roll: number) {
  const total = roll + ctx.modifier;
  let success = ctx.under ? total <= ctx.target : total >= ctx.target;
  let critical: "success" | "failure" | undefined;
  if (ctx.system === "gurps4-basic") {
    success = ctx.target >= 3 && natural < 17 && (natural <= 4 || natural <= ctx.target);
    if (success && (natural <= 4 || natural === 5 && ctx.target >= 15 || natural === 6 && ctx.target >= 16)) critical = "success";
    else if (!success && (natural === 18 || natural === 17 && ctx.target <= 15 || natural >= ctx.target + 10)) critical = "failure";
  }
  if (ctx.system === "fatal-2004-abilities" && natural <= 6) { success = false; critical = "failure"; }
  if (ctx.system === "fuzion-basic") {
    if (natural === ctx.count * ctx.sides) critical = "success";
    if (natural === ctx.count) critical = "failure";
  }
  return { total, success, critical, margin: ctx.under ? ctx.target - total : total - ctx.target,
    ruleOverride: success !== (ctx.under ? total <= ctx.target : total >= ctx.target) };
}
function sums(count: number, sides: number) {
  let d = [1];
  for (let i = 0; i < count; i++) {
    const next = Array(d.length + sides).fill(0) as number[];
    d.forEach((ways, sum) => { for (let face = 1; face <= sides; face++) next[sum + face] += ways; }); d = next;
  }
  return d;
}
/** Exact public probabilities; never depends on the session's random state. */
export function describeScenarioCheck(s: PlayScenario, state: Pick<PlayState, "stats">, c: NonNullable<PlayAction["check"]>) {
  const stat = state.stats.find(x => x.id === c.statId)!.value;
  if (!s.mechanics) return { ...describePlayCheck(s.rpgSystem, stat, c.difficulty), skillName: undefined as string | undefined };
  const ctx = context(s, state, c);
  const distribution = ctx.advantage ? Array.from({length: 21}, (_, n) => n ? (ctx.advantage > 0 ? 2 * n - 1 : 41 - 2 * n) : 0) : sums(ctx.count, ctx.sides);
  const extension = ctx.system === "fuzion-basic" ? sums(ctx.count === 1 ? 1 : 2, ctx.sides) : [1];
  let successfulCombinations = 0, totalCombinations = 0;
  distribution.forEach((ways, natural) => {
    if (!ways) return;
    extension.forEach((extraWays, extra) => {
      if (!extraWays) return;
      const roll = ctx.system === "fuzion-basic" ? natural + (natural === ctx.count * ctx.sides ? extra : natural === ctx.count ? -extra : 0) : natural;
      totalCombinations += ways * extraWays;
      if (result(ctx, natural, roll).success) successfulCombinations += ways * extraWays;
    });
  });
  return { dice: ctx.advantage ? `2d20 ${ctx.advantage > 0 ? "max" : "min"}` : `${ctx.count}d${ctx.sides}${ctx.system === "fuzion-basic" ? " ± extra" : ""}`,
    stat, difficulty: c.difficulty, modifier: ctx.modifier, target: ctx.target, comparison: ctx.under ? "≤" as const : "≥" as const,
    successfulCombinations, totalCombinations, probability: successfulCombinations / totalCombinations, skillName: ctx.skillName };
}
export function rollScenarioCheck(s: PlayScenario, state: Pick<PlayState, "stats" | "randomState">, c: NonNullable<PlayAction["check"]>) {
  const stat = state.stats.find(x => x.id === c.statId)!.value;
  if (!s.mechanics) {
    const p = s.rpgSystem ? playSystem(s.rpgSystem) : {count: 1, sides: 20};
    const rolled = rollPlayDice(state.randomState, p.count, p.sides);
    return { ...explainPlayRoll(s.rpgSystem, stat, c.difficulty, state.randomState), randomState: rolled.randomState,
      extraDice: [] as number[], critical: undefined as "success" | "failure" | undefined, skillName: undefined as string | undefined };
  }
  const ctx = context(s, state, c);
  const base = rollPlayDice(state.randomState, ctx.advantage ? 2 : ctx.count, ctx.sides);
  const natural = ctx.advantage ? (ctx.advantage > 0 ? Math.max(...base.dice) : Math.min(...base.dice)) : base.total;
  let roll = natural, randomState = base.randomState, extraDice: number[] = [];
  if (ctx.system === "fuzion-basic" && (natural === ctx.count || natural === ctx.count * ctx.sides)) {
    const extra = rollPlayDice(randomState, ctx.count === 1 ? 1 : 2, ctx.sides);
    extraDice = extra.dice; randomState = extra.randomState;
    roll += natural === ctx.count ? -extra.total : extra.total;
  }
  return { ...describeScenarioCheck(s, state, c), ...result(ctx, natural, roll), diceValues: base.dice, extraDice, roll, randomState };
}
