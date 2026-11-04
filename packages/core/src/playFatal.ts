/** F.A.T.A.L., supplied PDF copyright 2004, pp. 68–95. Ability subsystem only. */
export const FATAL_GROUPS = [
  { name: "Physique", stats: ["Physical Fitness", "Strength", "Bodily Attractiveness", "Health"] },
  { name: "Charisma", stats: ["Facial Charisma", "Vocal Charisma", "Kinetic Charisma", "Rhetorical Charisma"] },
  { name: "Dexterity", stats: ["Hand-Eye Coordination", "Agility", "Reaction Speed", "Enunciation"] },
  { name: "Intelligence", stats: ["Language", "Math", "Analytic", "Spatial"] },
  { name: "Wisdom", stats: ["Drive", "Intuition", "Common Sense", "Reflection"] },
] as const;
export const FATAL_SUBABILITIES = FATAL_GROUPS.flatMap(group => [...group.stats]);
// Six-point bands, 1–300. The creation range is 1–199, before external modifiers.
const MODIFIERS = [-99,-74,-64,-56,-50,-44,-38,-34,-29,-25,-21,-17,-13,-10,-6,-3,0,3,6,9,12,14,17,20,22,25,27,30,32,34,37,39,41,43,45,47,49,52,54,56,58,59,61,63,65,67,69,71,72,74];
export function fatalModifier(score: number): number {
  if (!Number.isInteger(score) || score < 1 || score > 300) throw new Error("FATAL: Supported ability range is 1–300");
  return MODIFIERS[Math.floor((score - 1) / 6)];
}
export function fatalCoreAbilities(stats: { id: string; value: number }[]) {
  return FATAL_GROUPS.map(group => ({ name: group.name, value: Math.trunc(group.stats.reduce((sum, id) => {
    const stat = stats.find(entry => entry.id === id);
    if (!stat) throw new Error(`FATAL: Missing sub-ability ${id}`);
    fatalModifier(stat.value);
    return sum + stat.value;
  }, 0) / 4) }));
}
export function fatalGeneratedScore(dice: number[]): number {
  if (dice.length !== 10 || dice.some(die => !Number.isInteger(die) || die < 1 || die > 100)) throw new Error("FATAL: Expected 10d100");
  return Math.trunc(dice.reduce((a,b) => a + b, 0) / 5 - 1);
}
