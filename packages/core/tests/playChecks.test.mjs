import { test } from "node:test";
import assert from "node:assert/strict";
import { describePlayCheck, explainPlayRoll } from "../dist/playChecks.js";
import { PLAY_SYSTEMS, systemStats, checkPassed } from "../dist/playSystems.js";
import { createPlayGame, performPlayAction, restorePlaySave, serializePlaySave } from "../dist/play.js";
import { getPlayTurnEvidence } from "../dist/playNarration.js";

test("probabilities count combinations, including automatic exceptions", () => {
  for (const [system, stat, dc, successes, total] of [
    ["dnd-2024-basic", 10, 10, 11, 20],
    ["dnd-2024-basic", 10, 1, 20, 20],
    ["dnd-2024-basic", 10, 21, 0, 20],
    ["gurps4-basic", 10, 0, 108, 216],
    ["gurps4-basic", 16, 0, 212, 216],
    ["gurps4-basic", 3, 0, 4, 216],
    ["gurps4-basic", 2, 0, 0, 216],
    ["fatal-2004-abilities", 100, 0, 980, 1000],
    ["fuzion-basic", 3, 10, 4, 10],
    ["custom-d100", 50, 0, 50, 100],
    ["fatal-custom", 50, -10, 60, 100],
    [undefined, 5, 15, 11, 20],
  ]) {
    const result = describePlayCheck(system, stat, dc);
    assert.equal(result.successfulCombinations, successes, `${system} ${stat} ${dc}`);
    assert.equal(result.totalCombinations, total);
  }
});

test("preview agrees with exhaustive die outcomes for every profile at boundaries", () => {
  for (const [system, profile] of Object.entries(PLAY_SYSTEMS)) {
    for (const stat of [profile.min, profile.initial, profile.max]) {
      for (const dc of [-10, 0, 10, 20, 100]) {
        let successes = 0;
        const visit = (left, sum) => {
          if (!left) { if (checkPassed(system, sum, stat, dc)) successes++; return; }
          for (let face = 1; face <= profile.sides; face++) visit(left - 1, sum + face);
        };
        visit(profile.count, 0);
        assert.equal(describePlayCheck(system, stat, dc).successfulCombinations, successes);
      }
    }
  }
});

test("completed dice use pre-action values, survive restore, and expose no RNG or branches", () => {
  for (const system of Object.keys(PLAY_SYSTEMS)) {
    const stats = systemStats(system);
    const scenario = {
      id: "checks", version: "1", sourceBookId: "book", rpgSystem: system,
      facts: [], items: [], stats, quests: [], initialDiscoveredFacts: [], startingSceneId: "s",
      scenes: [{ id: "s", text: "Room", actions: [{ id: "a", label: "Try", effects: [{ kind: "stat", id: stats[0].id, delta: -1 }],
        check: { statId: stats[0].id, difficulty: 10, success: [], failure: [] } }] }],
    };
    const before = createPlayGame(scenario, { gameId: "g", canonMode: "canon", seed: 12345 });
    const original = structuredClone(before);
    const first = describePlayCheck(system, stats[0].initial, 10);
    assert.deepEqual(describePlayCheck(system, stats[0].initial, 10), first);
    assert.deepEqual(before, original);
    const after = performPlayAction(scenario, before, "a", 0);
    const evidence = getPlayTurnEvidence(scenario, after);
    const details = evidence.checkDetails;
    assert.equal(details.stat, stats[0].initial);
    assert.equal(details.roll, after.history[0].roll);
    assert.equal(details.success, after.history[0].success);
    assert.equal(details.diceValues.reduce((a, b) => a + b), details.roll);
    assert.deepEqual(getPlayTurnEvidence(scenario, restorePlaySave(scenario, serializePlaySave(after))), evidence);
    for (const field of ["randomState", "initialSeed", "effects", "failure"]) assert.ok(!Object.hasOwn(details, field));
    const forged = structuredClone(after); forged.history[0].roll++;
    assert.throws(() => getPlayTurnEvidence(scenario, forged), /history/);
  }
});

test("invalid calculator inputs fail without producing misleading odds", () => {
  for (const value of [NaN, Infinity, 2.5]) {
    assert.throws(() => describePlayCheck("gurps4-basic", value, 0));
    assert.throws(() => describePlayCheck("gurps4-basic", 10, value));
  }
  assert.throws(() => describePlayCheck("unknown", 10, 0));
  assert.throws(() => describePlayCheck("fatal-2004-abilities", 0, 0));
  assert.throws(() => explainPlayRoll("dnd-2024-basic", 10, 10, 0));
});
