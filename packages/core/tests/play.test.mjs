import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPlayBookKnowledge, createPlayGame, performPlayAction, getPlayPlayerView, serializePlaySave, restorePlaySave } from "../dist/play.js";
import { parsePlayScenario, parsePlayScenarioJson } from "../dist/playScenario.js";
import { analyzePlayScenario } from "../dist/playAnalysis.js";
import { getPlayTurnEvidence, getPlayJournal } from "../dist/playNarration.js";

const scenario = {
  id: "hotel", version: "1", sourceBookId: "book-1",
  facts: [{ id: "secret", text: "The host is the culprit", sourceChapterIndex: 4 }],
  items: [{ id: "bullet", name: "Bullet", initialCount: 3 }],
  stats: [{ id: "health", name: "Health", min: 0, max: 10, initial: 10 }],
  quests: [{ id: "escape", title: "Escape" }],
  startingSceneId: "room", initialDiscoveredFacts: [],
  scenes: [{ id: "room", text: "Someone knocks.", actions: [
    { id: "shoot", label: "Fire", effects: [{ kind: "item", id: "bullet", delta: -1 }] },
    { id: "six", label: "Fire six shots", effects: [{ kind: "item", id: "bullet", delta: -6 }] },
    { id: "invalid", label: "Invalid", effects: [{ kind: "item", id: "bullet", delta: -1 }, { kind: "stat", id: "health", delta: 1 }] },
    { id: "search", label: "Search", once: true, effects: [{ kind: "discover", factId: "secret" }] },
    { id: "confront", label: "Confront host", requiresFacts: ["secret"], effects: [] },
    { id: "remix", label: "Change history", effects: [{ kind: "diverge", factId: "secret", replacement: "The host is innocent" }] },
    { id: "start", label: "Start escape", effects: [{ kind: "quest", id: "escape", status: "active" }] },
    { id: "finish", label: "Finish escape", effects: [{ kind: "quest", id: "escape", status: "completed" }] },
    { id: "check", label: "Try the lock", effects: [], check: { statId: "health", difficulty: 20, success: [{ kind: "move", sceneId: "outside" }], failure: [{ kind: "stat", id: "health", delta: -1 }] } },
  ] }, { id: "outside", text: "You escaped.", actions: [] }],
};
const start = (canonMode = "canon") => createPlayGame(scenario, { gameId: "game", canonMode, seed: 12345 });
const act = (state, id) => performPlayAction(scenario, state, id, state.turn);

test("journal survives restore, preserves repeated actions and excludes future branches", () => {
  assert.deepEqual(getPlayJournal(scenario, start()), []);
  const state = act(act(start(), "shoot"), "shoot");
  const expected = [{ turn: 1, action: "Fire", check: null }, { turn: 2, action: "Fire", check: null }];
  assert.deepEqual(getPlayJournal(scenario, state), expected);
  assert.deepEqual(getPlayJournal(scenario, restorePlaySave(scenario, serializePlaySave(state))), expected);
  const journal = JSON.stringify(getPlayJournal(scenario, state));
  for (const hidden of ["The host is the culprit", "Confront host", "You escaped", "seed", "effects"]) assert.ok(!journal.includes(hidden));
  const forged = structuredClone(state); forged.history[0].actionId = "search";
  assert.throws(() => getPlayJournal(scenario, forged));
});

test("journal records the actual deterministic check and outcome evidence", () => {
  const state = act(start(), "check");
  const event = state.history[0];
  assert.deepEqual(getPlayJournal(scenario, state)[0].check, {roll: event.roll, success: event.success});
  assert.deepEqual(getPlayTurnEvidence(scenario, state).check, getPlayJournal(scenario, state)[0].check);
});

test("mechanical analysis checks endings, trapped roll outcomes and incomplete bounds", () => {
  const simple = structuredClone(scenario);
  simple.scenes[0].actions = [{ id: "exit", label: "Exit", effects: [{ kind: "move", sceneId: "outside" }] }];
  assert.equal(analyzePlayScenario(simple, "canon").status, "passed");
  assert.equal(analyzePlayScenario(simple, "canon", { maxStates: 1 }).status, "incomplete");
  simple.scenes.push({ id: "trap", text: "Locked", actions: [{ id: "locked", label: "Locked", requiresFacts: ["secret"], effects: [] }] });
  simple.scenes[0].actions = [{ id: "risk", label: "Risk", effects: [], check: { statId: "health", difficulty: 20, success: [{ kind: "move", sceneId: "outside" }], failure: [{ kind: "move", sceneId: "trap" }] } }];
  const result = analyzePlayScenario(simple, "canon");
  assert.equal(result.status, "failed");
  assert.ok(result.problems.some((problem) => problem.sceneId === "trap"));
});

test("narration evidence contains actual costs and rejects forged history state", () => {
  const state = act(start(), "shoot");
  const evidence = getPlayTurnEvidence(scenario, state);
  assert.deepEqual(evidence.inventoryChanges, [{ name: "Bullet", before: 3, after: 2 }]);
  assert.ok(!JSON.stringify(evidence).includes("The host is the culprit"));
  state.inventory[0].count = 999;
  assert.throws(() => getPlayTurnEvidence(scenario, state), /history/);
});

test("scenario boundary rejects malformed and extra nested fields without coercion", () => {
  for (const mutate of [
    (s) => { s.items = {}; },
    (s) => { s.scenes[0].actions[0].once = "false"; },
    (s) => { s.scenes[0].actions[0].effects[0].delta = "-1"; },
    (s) => { s.scenes[0].actions[0].effects[0].health = 999; },
    (s) => { s.scenes[0].actions[0].effects[0].kind = "__proto__"; },
    (s) => { s.scenes[0].text = null; },
    (s) => { s.scenes[0].actions[0].label = " "; },
    (s) => { s.stats[0].initial = Infinity; },
    (s) => { s.scenes[0].actions[0].check = []; },
    (s) => { s.items = Array(101).fill(s.items[0]); },
    (s) => { s.scenes[0].actions[0].id = "a".repeat(257); },
  ]) {
    const bad = structuredClone(scenario); mutate(bad);
    assert.throws(() => parsePlayScenario(bad));
  }
  for (const value of [null, [], {}, "scenario"]) assert.throws(() => parsePlayScenario(value));
  assert.throws(() => parsePlayScenarioJson(" ".repeat(1_000_001)), /limit/);
  const parsed = parsePlayScenarioJson(JSON.stringify(scenario));
  assert.deepEqual(parsed, scenario);
  parsed.scenes[0].text = "changed";
  assert.equal(scenario.scenes[0].text, "Someone knocks.");
});

test("offered choices do not depend on seed or peek at the roll", () => {
  const source = structuredClone(scenario);
  source.scenes[0].actions = [{ id: "risk", label: "Risk", effects: [], check: {
    statId: "health", difficulty: 20,
    success: [], failure: [{ kind: "stat", id: "health", delta: 1 }],
  } }];
  for (const seed of [1, 12345, 4000000000]) {
    const state = createPlayGame(source, { gameId: "g", canonMode: "canon", seed });
    const before = structuredClone(state);
    assert.deepEqual(getPlayPlayerView(source, state).choices, []);
    assert.deepEqual(state, before);
  }
  // Preserve ruleset v1: historical direct actions still replay if their rolled outcome is legal.
  const successful = createPlayGame(source, { gameId: "g", canonMode: "canon", seed: 12345 });
  const next = performPlayAction(source, successful, "risk", 0);
  assert.equal(next.history[0].success, true);
  assert.deepEqual(restorePlaySave(source, serializePlaySave(next)), next);
});

test("inventory cannot go negative; failed multi-effect actions are atomic", () => {
  const state = start();
  const before = structuredClone(state);
  assert.throws(() => act(state, "six"), /Insufficient/);
  assert.throws(() => act(state, "invalid"), /bounds/);
  assert.deepEqual(state, before);
  let next = state;
  for (let i = 0; i < 3; i++) next = act(next, "shoot");
  assert.throws(() => act(next, "shoot"), /Insufficient/);
  assert.equal(next.inventory[0].count, 0);
});

test("unknown actions and stale requests cannot commit", () => {
  assert.throws(() => act(start(), "invented"), /Unknown/);
  assert.throws(() => performPlayAction(scenario, start(), "shoot", 1), /Stale/);
  assert.throws(() => act(act(start(), "search"), "search"), /already used/);
});

test("hidden knowledge and effect payloads stay outside player view", () => {
  const state = start();
  const view = getPlayPlayerView(scenario, state);
  assert.equal(JSON.stringify(view).includes("culprit"), false);
  assert.equal(JSON.stringify(view).includes("effects"), false);
  assert.equal(view.choices.some((choice) => choice.id === "confront"), false);
  assert.equal(view.choices.some((choice) => choice.id === "six"), false);
  assert.throws(() => act(state, "confront"), /knowledge/);
  const discovered = getPlayPlayerView(scenario, act(state, "search"));
  assert.equal(discovered.facts[0].text, scenario.facts[0].text);
  assert.equal(discovered.choices.some((choice) => choice.id === "confront"), true);
  discovered.facts[0].text = "tampered";
  assert.equal(scenario.facts[0].text, "The host is the culprit");
});

test("Canon rejects divergences; Remix retains branch truth without premature discovery", () => {
  assert.throws(() => act(start(), "remix"), /Remix/);
  const branch = act(start("remix"), "remix");
  assert.deepEqual(getPlayPlayerView(scenario, branch).facts, []);
  const view = getPlayPlayerView(scenario, act(branch, "search"));
  assert.equal(view.facts[0].text, "The host is innocent");
  assert.equal(view.facts[0].remixed, true);
  assert.equal(scenario.facts[0].text, "The host is the culprit");
});

test("quest transitions cannot skip activation or reopen a terminal quest", () => {
  assert.throws(() => act(start(), "finish"), /quest transition/);
  const completed = act(act(start(), "start"), "finish");
  assert.equal(completed.quests[0].status, "completed");
  assert.throws(() => act(completed, "start"), /quest transition/);
});

test("checks and restored games are deterministic, including subsequent turns", () => {
  const checked = act(start(), "check");
  assert.deepEqual(checked, act(start(), "check"));
  assert.ok(checked.history[0].roll >= 1 && checked.history[0].roll <= 20);
  const saved = act(act(start("remix"), "remix"), "shoot");
  const restored = restorePlaySave(scenario, serializePlaySave(saved));
  assert.deepEqual(restored, saved);
  assert.deepEqual(act(restored, "check"), act(saved, "check"));
  assert.deepEqual(restorePlaySave(scenario, serializePlaySave(checked)), checked);
});

test("invalid outcome rolls back random state as well as costs", () => {
  const bad = structuredClone(scenario);
  bad.scenes[0].actions = [{ id: "check", label: "Check", effects: [{ kind: "item", id: "bullet", delta: -1 }], check: {
    statId: "health", difficulty: 0, success: [{ kind: "stat", id: "health", delta: 1 }], failure: [],
  } }];
  const state = createPlayGame(bad, { gameId: "g", canonMode: "canon", seed: 1 });
  const before = structuredClone(state);
  assert.throws(() => performPlayAction(bad, state, "check", 0), /bounds/);
  assert.deepEqual(state, before);
});

test("save import rejects mismatched versions, injected state and impossible history", () => {
  const save = JSON.parse(serializePlaySave(start()));
  for (const patch of [{ version: 2 }, { rulesetVersion: "2" }, { sourceBookId: "other" }, { scenarioVersion: "2" }, { stats: [] }, { actions: ["six"] }, { seed: 0 }, { actions: [null] }]) {
    assert.throws(() => restorePlaySave(scenario, JSON.stringify({ ...save, ...patch })));
  }
  assert.throws(() => restorePlaySave(scenario, "null"));
  assert.throws(() => restorePlaySave(scenario, "{"));
});

test("scenario validation rejects duplicate IDs, missing targets and invalid numbers", () => {
  for (const mutate of [
    (s) => s.items.push(s.items[0]),
    (s) => { s.items[0].initialCount = -1; },
    (s) => { s.stats[0].initial = NaN; },
    (s) => { s.startingSceneId = "missing"; },
    (s) => { s.scenes[0].actions[0].effects[0].delta = 0.5; },
    (s) => { s.initialDiscoveredFacts = ["missing"]; },
  ]) {
    const bad = structuredClone(scenario); mutate(bad);
    assert.throws(() => createPlayGame(bad, { gameId: "g", canonMode: "canon", seed: 1 }));
  }
});

test("book knowledge reuses only confirmed entities from the same source", () => {
  const source = { sourceBookId: "book-1", characters: [], timeline: [], facts: [
    { id: "f1", bookId: "book-1", confirmed: true, text: "Fact" },
    { id: "f2", bookId: "book-1", confirmed: false, text: "Proposal" },
  ] };
  const result = buildPlayBookKnowledge(source);
  assert.equal(result.facts.length, 1);
  result.facts[0].text = "changed";
  assert.equal(source.facts[0].text, "Fact");
  assert.throws(() => buildPlayBookKnowledge({ ...source, sourceBookId: "other" }), /Mixed/);
});
