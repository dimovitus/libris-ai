import { createPlayGame, type PlayScenario } from "./play.js";

type JsonObject = Record<string, unknown>;

function object(value: unknown, keys: string[], path: string): JsonObject {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(path, "expected object");
  const result = value as JsonObject;
  if (Object.keys(result).some((key) => !keys.includes(key))) fail(path, "unknown field");
  return result;
}
function fail(path: string, reason: string): never { throw new Error(`Libris Play: ${path}: ${reason}`); }
function text(value: unknown, path: string, max = 4000): asserts value is string {
  if (typeof value !== "string" || !value.trim() || value.length > max) fail(path, "invalid text");
}
function integer(value: unknown, path: string): void {
  if (!Number.isSafeInteger(value)) fail(path, "expected safe integer");
}
function list(value: unknown, path: string, max: number, check: (item: unknown, path: string) => void): void {
  if (!Array.isArray(value) || value.length > max) fail(path, "invalid list or limit exceeded");
  value.forEach((item, index) => check(item, `${path}[${index}]`));
}
function id(value: unknown, path: string): void { text(value, path, 256); }
function fields(o: JsonObject, names: string[], path: string, check: (value: unknown, path: string) => void): void {
  names.forEach((name) => check(o[name], `${path}.${name}`));
}
function effect(value: unknown, path: string): void {
  const raw = object(value, ["kind", "id", "delta", "factId", "sceneId", "status", "replacement"], path);
  const kinds: Record<string, string[]> = {
    item: ["kind", "id", "delta"], stat: ["kind", "id", "delta"],
    discover: ["kind", "factId"], quest: ["kind", "id", "status"],
    move: ["kind", "sceneId"], diverge: ["kind", "factId", "replacement"],
  };
  if (typeof raw.kind !== "string" || !Object.hasOwn(kinds, raw.kind)) fail(path, "unsupported effect");
  object(raw, kinds[raw.kind], path);
  switch (raw.kind) {
    case "item": case "stat": id(raw.id, path); integer(raw.delta, path); break;
    case "discover": id(raw.factId, path); break;
    case "diverge": id(raw.factId, path); text(raw.replacement, path); break;
    case "move": id(raw.sceneId, path); break;
    case "quest":
      id(raw.id, path);
      if (!["available", "active", "completed", "failed"].includes(String(raw.status))) fail(path, "invalid quest status");
      break;
  }
}
function action(value: unknown, path: string): void {
  const o = object(value, ["id", "label", "requiresItems", "requiresFacts", "once", "effects", "check"], path);
  id(o.id, path); text(o.label, path, 500);
  if (o.once !== undefined && typeof o.once !== "boolean") fail(path, "once must be boolean");
  if (o.requiresFacts !== undefined) list(o.requiresFacts, path, 100, id);
  if (o.requiresItems !== undefined) list(o.requiresItems, path, 100, (value, path) => {
    const item = object(value, ["id", "count"], path); id(item.id, path); integer(item.count, path);
  });
  list(o.effects, `${path}.effects`, 100, effect);
  if (o.check !== undefined) {
    const check = object(o.check, ["statId", "difficulty", "success", "failure", "skillId", "modifier", "advantage", "disadvantage"], `${path}.check`);
    id(check.statId, path); integer(check.difficulty, path);
    list(check.success, `${path}.check.success`, 100, effect);
    list(check.failure, `${path}.check.failure`, 100, effect);
  }
}

/** Strict runtime boundary for generated or imported scenarios. Reject rather than
 * silently fixing mechanics. This verifies structure/references, not prose/canon truth.
 */
export function parsePlayScenario(value: unknown): PlayScenario {
  const o = object(value, ["mechanics", "rpgSystem", "id", "version", "sourceBookId", "facts", "items", "stats", "quests", "scenes", "startingSceneId", "initialDiscoveredFacts"], "scenario");
  fields(o, ["id", "version", "sourceBookId", "startingSceneId"], "scenario", id);
  list(o.initialDiscoveredFacts, "initialDiscoveredFacts", 200, id);
  list(o.facts, "facts", 200, (value, path) => {
    const fact = object(value, ["id", "text", "sourceChapterIndex"], path);
    id(fact.id, path); text(fact.text, path); integer(fact.sourceChapterIndex, path);
  });
  list(o.items, "items", 100, (value, path) => {
    const item = object(value, ["id", "name", "initialCount", "weightLb", "category"], path);
    id(item.id, path); text(item.name, path, 500); integer(item.initialCount, path);
  });
  list(o.stats, "stats", 30, (value, path) => {
    const stat = object(value, ["id", "name", "initial", "min", "max"], path);
    id(stat.id, path); text(stat.name, path, 500); fields(stat, ["initial", "min", "max"], path, integer);
  });
  list(o.quests, "quests", 100, (value, path) => {
    const quest = object(value, ["id", "title"], path); id(quest.id, path); text(quest.title, path, 500);
  });
  list(o.scenes, "scenes", 40, (value, path) => {
    const scene = object(value, ["id", "text", "actions"], path);
    id(scene.id, path); text(scene.text, path, 8000); list(scene.actions, `${path}.actions`, 12, action);
  });
  const scenario = structuredClone(value) as PlayScenario;
  // Domain validation: unique IDs, references, ranges and initial knowledge.
  createPlayGame(scenario, { gameId: "validation", canonMode: "canon", seed: 1 });
  return scenario;
}

export function parsePlayScenarioJson(json: string): PlayScenario {
  if (json.length > 1_000_000) fail("scenario", "payload limit exceeded");
  return parsePlayScenario(JSON.parse(json));
}
