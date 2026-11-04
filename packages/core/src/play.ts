import { validatePlayMechanics, rollScenarioCheck, describeScenarioCheck, type PlayMechanics, type PlayCheckOptions } from "./playMechanics.js";
import { playSystem, type PlaySystemId } from "./playSystems.js";
import type { CanonFact, Character, TimelineEvent, WorldBible } from "./types.js";

/** Internal source knowledge. Never send this whole object to a player-facing narrator. */
export interface PlayBookKnowledge {
  sourceBookId: string;
  characters: Character[];
  facts: CanonFact[];
  timeline: TimelineEvent[];
  world?: WorldBible;
}

/** Reuse confirmed Book Intelligence without parsing the source a second time. */
export function buildPlayBookKnowledge(input: PlayBookKnowledge): PlayBookKnowledge {
  requireValue(input.sourceBookId.trim().length > 0, "Missing source book");
  const belongs = (entry: { bookId: string }) => entry.bookId === input.sourceBookId;
  requireValue([...input.characters, ...input.facts, ...input.timeline].every(belongs), "Mixed source books");
  requireValue(!input.world || belongs(input.world), "World belongs to another book");
  return structuredClone({
    ...input,
    characters: input.characters.filter((entry) => entry.confirmed),
    facts: input.facts.filter((entry) => entry.confirmed),
    timeline: input.timeline.filter((entry) => entry.confirmed),
  });
}

export type PlayQuestStatus = "available" | "active" | "completed" | "failed";
export type PlayEffect =
  | { kind: "item"; id: string; delta: number }
  | { kind: "stat"; id: string; delta: number }
  | { kind: "discover"; factId: string }
  | { kind: "quest"; id: string; status: PlayQuestStatus }
  | { kind: "move"; sceneId: string }
  | { kind: "diverge"; factId: string; replacement: string };

export interface PlayAction {
  id: string;
  label: string;
  /** Availability gates; effects still undergo independent validation. */
  requiresItems?: { id: string; count: number }[];
  requiresFacts?: string[];
  once?: boolean;
  effects: PlayEffect[];
  check?: PlayCheckOptions & {
    statId: string;
    difficulty: number;
    /** Libris text v1: deterministic d20 + stat >= difficulty. */
    success: PlayEffect[];
    failure: PlayEffect[];
  };
}

/** Trusted, engine-approved content, not a raw model proposal. */
export interface PlayScenario {
  mechanics?: PlayMechanics;
  rpgSystem?: PlaySystemId;
  id: string;
  version: string;
  sourceBookId: string;
  facts: { id: string; text: string; sourceChapterIndex: number }[];
  items: { id: string; name: string; initialCount: number; weightLb?: number; category?: "gear" | "weapon" | "armor" | "consumable" }[];
  stats: { id: string; name: string; initial: number; min: number; max: number }[];
  quests: { id: string; title: string }[];
  scenes: { id: string; text: string; actions: PlayAction[] }[];
  startingSceneId: string;
  initialDiscoveredFacts: string[];
}

export interface PlayState {
  gameId: string;
  sourceBookId: string;
  scenarioId: string;
  scenarioVersion: string;
  rulesetId: "libris-text" | PlaySystemId;
  rulesetVersion: "1" | "2";
  canonMode: "canon" | "remix";
  initialSeed: number;
  randomState: number;
  turn: number;
  sceneId: string;
  inventory: { id: string; count: number }[];
  stats: { id: string; value: number }[];
  quests: { id: string; status: PlayQuestStatus }[];
  discoveredFacts: string[];
  branchHistory: { turn: number; factId: string; replacement: string }[];
  history: { sceneId: string; actionId: string; roll?: number; success?: boolean }[];
}

function requireValue(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Libris Play: ${message}`);
}

function byId<T extends { id: string }>(entries: T[], id: string): T {
  const entry = entries.find((value) => value.id === id);
  requireValue(entry, `Unknown id: ${id}`);
  return entry;
}

function uniqueIds(entries: { id: string }[]): void {
  requireValue(entries.every((entry) => typeof entry.id === "string" && entry.id.trim()), "Empty id");
  requireValue(new Set(entries.map((entry) => entry.id)).size === entries.length, "Duplicate id");
}

function validateScenario(scenario: PlayScenario): void {
  validatePlayMechanics(scenario);
  if (scenario.rpgSystem !== undefined) {
    const profile = playSystem(scenario.rpgSystem);
    requireValue(scenario.stats.length === profile.stats.length && profile.stats.every(id => scenario.stats.some(stat => stat.id === id && stat.min === profile.min && stat.max === profile.max)), "RPG character does not match system attributes");
  }
  requireValue(scenario.id.trim() && scenario.version.trim() && scenario.sourceBookId.trim(), "Missing scenario identity");
  for (const entries of [scenario.facts, scenario.items, scenario.stats, scenario.quests, scenario.scenes]) uniqueIds(entries);
  byId(scenario.scenes, scenario.startingSceneId);
  requireValue(new Set(scenario.initialDiscoveredFacts).size === scenario.initialDiscoveredFacts.length, "Duplicate discovered fact");
  scenario.initialDiscoveredFacts.forEach((id) => byId(scenario.facts, id));
  for (const fact of scenario.facts) requireValue(Number.isSafeInteger(fact.sourceChapterIndex) && fact.sourceChapterIndex >= 0 && fact.text.trim(), "Invalid source fact");
  for (const item of scenario.items) {
    requireValue(Number.isSafeInteger(item.initialCount) && item.initialCount >= 0, "Invalid item count");
    requireValue(item.weightLb === undefined || (Number.isFinite(item.weightLb) && item.weightLb >= 0 && item.weightLb <= 1_000_000), "Invalid item weight");
    requireValue(item.category === undefined || ["gear", "weapon", "armor", "consumable"].includes(item.category), "Invalid item category");
  }
  for (const stat of scenario.stats) requireValue([stat.initial, stat.min, stat.max].every(Number.isSafeInteger) && stat.min <= stat.initial && stat.initial <= stat.max, "Invalid stat bounds");
  const validateEffect = (effect: PlayEffect) => {
    switch (effect.kind) {
      case "item": case "stat":
        if (effect.kind === "item") byId(scenario.items, effect.id);
        else byId(scenario.stats, effect.id);
        requireValue(Number.isSafeInteger(effect.delta), "Invalid delta");
        break;
      case "discover": case "diverge":
        byId(scenario.facts, effect.factId);
        if (effect.kind === "diverge") requireValue(effect.replacement.trim(), "Empty branch fact");
        break;
      case "quest":
        byId(scenario.quests, effect.id);
        requireValue(["available", "active", "completed", "failed"].includes(effect.status), "Invalid quest status");
        break;
      case "move": byId(scenario.scenes, effect.sceneId); break;
      default: throw new Error("Libris Play: Unsupported effect");
    }
  };
  for (const scene of scenario.scenes) {
    uniqueIds(scene.actions);
    for (const action of scene.actions) {
      for (const item of action.requiresItems ?? []) {
        byId(scenario.items, item.id);
        requireValue(Number.isSafeInteger(item.count) && item.count > 0, "Invalid item requirement");
      }
      (action.requiresFacts ?? []).forEach((id) => byId(scenario.facts, id));
      action.effects.forEach(validateEffect);
      if (action.check) {
        byId(scenario.stats, action.check.statId);
        requireValue(Number.isSafeInteger(action.check.difficulty), "Invalid difficulty");
        action.check.success.forEach(validateEffect);
        action.check.failure.forEach(validateEffect);
      }
    }
  }
}

export function createPlayGame(scenario: PlayScenario, options: {
  gameId: string; canonMode: "canon" | "remix"; seed: number;
}): PlayState {
  validateScenario(scenario);
  requireValue(options.gameId.trim(), "Missing game id");
  requireValue(options.canonMode === "canon" || options.canonMode === "remix", "Unsupported canon mode");
  requireValue(Number.isInteger(options.seed) && options.seed > 0 && options.seed <= 0xffffffff, "Seed must be a nonzero uint32");
  return {
    gameId: options.gameId, sourceBookId: scenario.sourceBookId,
    scenarioId: scenario.id, scenarioVersion: scenario.version,
    rulesetId: scenario.rpgSystem ?? "libris-text", rulesetVersion: scenario.mechanics?.version ?? "1", canonMode: options.canonMode,
    initialSeed: options.seed, randomState: options.seed, turn: 0,
    sceneId: scenario.startingSceneId,
    inventory: scenario.items.map((item) => ({ id: item.id, count: item.initialCount })),
    stats: scenario.stats.map((stat) => ({ id: stat.id, value: stat.initial })),
    quests: scenario.quests.map((quest) => ({ id: quest.id, status: "available" })),
    discoveredFacts: [...scenario.initialDiscoveredFacts], branchHistory: [], history: [],
  };
}

function applyEffect(scenario: PlayScenario, state: PlayState, effect: PlayEffect): void {
  switch (effect.kind) {
    case "item": {
      const item = byId(state.inventory, effect.id);
      const next = item.count + effect.delta;
      requireValue(Number.isSafeInteger(next) && next >= 0, "Insufficient items or invalid count");
      item.count = next;
      break;
    }
    case "stat": {
      const bounds = byId(scenario.stats, effect.id);
      const stat = byId(state.stats, effect.id);
      const next = stat.value + effect.delta;
      requireValue(Number.isSafeInteger(next) && next >= bounds.min && next <= bounds.max, "Stat outside bounds");
      stat.value = next;
      break;
    }
    case "discover":
      if (!state.discoveredFacts.includes(effect.factId)) state.discoveredFacts.push(effect.factId);
      break;
    case "quest": {
      const quest = byId(state.quests, effect.id);
      const allowed = quest.status === "available" ? ["active"] : quest.status === "active" ? ["completed", "failed"] : [];
      requireValue(allowed.includes(effect.status), "Illegal quest transition");
      quest.status = effect.status;
      break;
    }
    case "move": state.sceneId = effect.sceneId; break;
    case "diverge":
      requireValue(state.canonMode === "remix", "Canon divergence requires Remix");
      state.branchHistory.push({ turn: state.turn + 1, factId: effect.factId, replacement: effect.replacement });
      break;
    default: throw new Error("Libris Play: Unsupported effect");
  }
}

/** Accept only an approved action id and expected revision, never model-authored mutations.
 * Caller owns state. Failures are atomic, including rolls and history.
 */
export function performPlayAction(scenario: PlayScenario, state: PlayState, actionId: string, expectedTurn: number): PlayState {
  requireValue(state.turn === expectedTurn, "Stale turn");
  const action = validateAvailableAction(scenario, state, actionId, false);
  const next = structuredClone(state);
  const event: PlayState["history"][number] = { sceneId: state.sceneId, actionId };
  // Checks read the pre-action state; costs/effects cannot buff their own roll.
  if (action.check) {
    const rolled = rollScenarioCheck(scenario, state, action.check);
    next.randomState = rolled.randomState;
    event.roll = rolled.roll;
    event.success = rolled.success;
  }
  action.effects.forEach((effect) => applyEffect(scenario, next, effect));
  if (action.check) (event.success ? action.check.success : action.check.failure).forEach((effect) => applyEffect(scenario, next, effect));
  next.turn += 1;
  next.history.push(event);
  return next;
}

/** Availability must never depend on the next random value. Both authored outcomes
 * must be legal before an action is offered. Direct execution retains v1 replay
 * semantics, validating the actual rolled outcome atomically.
 */
function validateAvailableAction(scenario: PlayScenario, state: PlayState, actionId: string, validateOutcomes = true): PlayAction {
  requireValue(state.sourceBookId === scenario.sourceBookId && state.scenarioId === scenario.id && state.scenarioVersion === scenario.version, "Scenario mismatch");
  requireValue(state.rulesetId === (scenario.rpgSystem ?? "libris-text") && state.rulesetVersion === (scenario.mechanics?.version ?? "1"), "Unsupported ruleset version");
  const action = byId(byId(scenario.scenes, state.sceneId).actions, actionId);
  requireValue(!action.once || !state.history.some((entry) => entry.sceneId === state.sceneId && entry.actionId === actionId), "Action already used");
  requireValue((action.requiresItems ?? []).every((item) => byId(state.inventory, item.id).count >= item.count), "Missing required item");
  requireValue((action.requiresFacts ?? []).every((id) => state.discoveredFacts.includes(id)), "Missing player knowledge");
  const next = structuredClone(state);
  action.effects.forEach((effect) => applyEffect(scenario, next, effect));
  if (action.check && validateOutcomes) {
    for (const effects of [action.check.success, action.check.failure]) {
      const outcome = structuredClone(next);
      effects.forEach((effect) => applyEffect(scenario, outcome, effect));
    }
  }
  return action;
}

/** Analysis only: enumerate feasible check outcomes without consulting/advancing RNG.
 * Returned states are hypothetical and must never be saved as a played turn.
 */
export function previewPlayActionOutcomes(scenario: PlayScenario, state: PlayState, actionId: string): PlayState[] {
  const action = validateAvailableAction(scenario, state, actionId);
  const outcomes: (boolean | undefined)[] = [];
  if (action.check) {
    const check = describeScenarioCheck(scenario, state, action.check);
    if (check.successfulCombinations > 0) outcomes.push(true);
    if (check.successfulCombinations < check.totalCombinations) outcomes.push(false);
  } else outcomes.push(undefined);
  return outcomes.map((success) => {
    const next = structuredClone(state);
    action.effects.forEach((effect) => applyEffect(scenario, next, effect));
    if (action.check) (success ? action.check.success : action.check.failure).forEach((effect) => applyEffect(scenario, next, effect));
    next.turn++;
    next.history.push({ sceneId: state.sceneId, actionId, ...(success === undefined ? {} : { success }) });
    return next;
  });
}

/** Only this projection is suitable for a player-facing narrator. Scene text must
 * separately be approved as player-safe; this is not a natural-language spoiler filter.
 */
export function getPlayPlayerView(scenario: PlayScenario, state: PlayState) {
  const scene = byId(scenario.scenes, state.sceneId);
  return structuredClone({
    turn: state.turn, scene: { id: scene.id, text: scene.text },
    inventory: state.inventory.filter((item) => item.count > 0).map((item) => ({ ...item, name: byId(scenario.items, item.id).name })),
    stats: state.stats.map((stat) => ({ ...stat, name: byId(scenario.stats, stat.id).name })),
    quests: state.quests.filter((quest) => quest.status !== "available").map((quest) => ({ ...quest, title: byId(scenario.quests, quest.id).title })),
    facts: state.discoveredFacts.map((id) => {
      const source = byId(scenario.facts, id);
      const branch = [...state.branchHistory].reverse().find((entry) => entry.factId === id);
      return { id, text: branch?.replacement ?? source.text, sourceChapterIndex: source.sourceChapterIndex, remixed: Boolean(branch) };
    }),
    choices: scene.actions.filter((action) => {
      try { validateAvailableAction(scenario, state, action.id); return true; } catch { return false; }
    }).map((action) => ({ id: action.id, label: action.label })),
  });
}

/** Portable save codec; the app supplies durable storage in the next wave.
 * Replay against the exact trusted scenario restores state, rather than trusting JSON stats.
 */
export function serializePlaySave(state: PlayState): string {
  return JSON.stringify({
    format: "libris-play", version: 1, rulesetId: state.rulesetId, rulesetVersion: state.rulesetVersion,
    sourceBookId: state.sourceBookId, scenarioId: state.scenarioId, scenarioVersion: state.scenarioVersion,
    gameId: state.gameId, canonMode: state.canonMode, seed: state.initialSeed,
    actions: state.history.map((entry) => entry.actionId),
  });
}

export function restorePlaySave(scenario: PlayScenario, json: string): PlayState {
  requireValue(json.length <= 2_000_000, "Save too large");
  const raw: unknown = JSON.parse(json);
  requireValue(raw && typeof raw === "object" && !Array.isArray(raw), "Invalid save");
  const save = raw as Record<string, unknown>;
  const keys = ["format", "version", "rulesetId", "rulesetVersion", "sourceBookId", "scenarioId", "scenarioVersion", "gameId", "canonMode", "seed", "actions"];
  requireValue(Object.keys(save).length === keys.length && Object.keys(save).every((key) => keys.includes(key)), "Unexpected save fields");
  requireValue(save.format === "libris-play" && save.version === 1 && save.rulesetId === (scenario.rpgSystem ?? "libris-text") && save.rulesetVersion === (scenario.mechanics?.version ?? "1"), "Unsupported save or ruleset version");
  requireValue(save.sourceBookId === scenario.sourceBookId && save.scenarioId === scenario.id && save.scenarioVersion === scenario.version, "Save belongs to another scenario/version");
  requireValue(typeof save.gameId === "string" && typeof save.seed === "number" && (save.canonMode === "canon" || save.canonMode === "remix"), "Invalid save identity");
  requireValue(Array.isArray(save.actions) && save.actions.length <= 10_000 && save.actions.every((id) => typeof id === "string" && id.length <= 256), "Invalid action history");
  let state = createPlayGame(scenario, { gameId: save.gameId, canonMode: save.canonMode, seed: save.seed });
  for (const actionId of save.actions) state = performPlayAction(scenario, state, actionId, state.turn);
  return state;
}
