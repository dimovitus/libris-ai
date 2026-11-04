import { test } from "node:test";
import assert from "node:assert/strict";
import { createPlayGame, getPlayPlayerView, serializePlaySave, restorePlaySave, performPlayAction, fatalModifier, fatalCoreAbilities, fatalGeneratedScore, checkPassed, systemStats, rollPlayDice, previewPlayActionOutcomes, type PlaySystemId } from "@libris/core";
import { proposePlayAdaptation, proposePlayCharacterStats, narratePlayTurn, interpretPlayIntent, applyPlayIntent, type PlayAdaptationInput } from "../src/play.js";
import type { AiChatRequest, AiProvider } from "../src/types.js";

const input: PlayAdaptationInput = {
  scenarioId: "adaptation", scenarioVersion: "1", role: "A traveler", canonMode: "canon", language: "en",
  initialDiscoveredFacts: [],
  knowledge: { sourceBookId: "book-1", characters: [], timeline: [], facts: [
    { id: "secret", bookId: "book-1", text: "HIDDEN: the host is the culprit", chapterIndex: 4,
      spoiler: true, confirmed: true, createdAt: 0, updatedAt: 0 },
  ] },
};
const proposal = {
  items: [{ id: "key", name: "Key", initialCount: 0 }], stats: [], quests: [], startingSceneId: "room",
  scenes: [
    { id: "room", text: "You see a desk and a door.", actions: [
      { id: "search", label: "Search the desk", once: true, effects: [
        { kind: "item", id: "key", delta: 1 }, { kind: "discover", factId: "secret" }, { kind: "move", sceneId: "hall" },
      ] },
    ] },
    { id: "hall", text: "A locked door leads outside.", actions: [
      { id: "unlock", label: "Unlock the door", requiresItems: [{ id: "key", count: 1 }],
        effects: [{ kind: "item", id: "key", delta: -1 }, { kind: "move", sceneId: "outside" }] },
    ] },
    { id: "outside", text: "You are outside.", actions: [] },
  ],
};

function provider(reply: unknown, requests: AiChatRequest[] = []): AiProvider {
  return { id: "test", label: "Test", async chat(request) {
    requests.push(request);
    return { content: typeof reply === "string" ? reply : JSON.stringify(reply), provider: "test" };
  } };
}

test("AI attribute assignment preserves each system sheet and host-owned metadata", async () => {
  for (const system of ["dnd-2024-basic", "gurps4-basic", "fuzion-basic", "fatal-2004-abilities", "custom-d100"] as const) {
    const character = { system, stats: systemStats(system), items: [{ id: "pack", name: "Pack", initialCount: 1, weightLb: 2 }],
      mechanics: { version: "2" as const, skills: [], ...(system === "dnd-2024-basic" ? { level: 3 } : {}) } };
    const scores = character.stats.map((s, i) => s.initial + i % 2);
    const assignments = character.stats.map((s, i) => ({ id: s.id, value: scores[scores.length - 1 - i] }));
    const before = structuredClone(character);
    const result = await proposePlayCharacterStats(provider({ assignments, explanation: "Role-based allocation" }), { character, scores, role: "Scout", language: "en" });
    assert.deepEqual(result.character.mechanics, character.mechanics);
    assert.deepEqual(result.character.items, character.items);
    assert.deepEqual(result.character.stats.map(s => s.initial), [...scores].reverse());
    assert.deepEqual(character, before);
  }
});

test("GURPS AI allocation cannot exceed the explicit basic-attribute ceiling", async () => {
  const character = {system: "gurps4-basic" as const, stats: systemStats("gurps4-basic"), items: []};
  const input = {character, scores:[12,11,10,10], role:"Scout", language:"en" as const, attributeBudget:30};
  const reply = (values: Record<string,number>) => ({explanation:"Scout", assignments:character.stats.map(s => ({id:s.id,value:values[s.id]}))});
  const requests: AiChatRequest[] = [];
  const result = await proposePlayCharacterStats(provider(reply({ST:12,DX:10,IQ:10,HT:11}), requests),input);
  assert.equal(result.attributeCost?.total,30);
  assert.match(requests[0].messages![0].content,/attributeBudget/);
  await assert.rejects(proposePlayCharacterStats(provider(reply({ST:10,DX:12,IQ:11,HT:10})),input),/exceeded the attribute budget/);
  await assert.rejects(proposePlayCharacterStats(provider({}), {...input,attributeBudget:NaN}),/Invalid attribute budget/);
});

test("rules-based creation purchases attributes instead of permuting a canned pool", async () => {
  for (const [system, values, budget] of [
    ["gurps4-basic", [11,12,10,10], 50],
    ["fuzion-basic", [4,4,4,4,4,4,4,4,4,4], 40],
  ] as const) {
    const character = {system, stats:systemStats(system), items:[]};
    const input = {character, scores:[], role:"Scout", language:"en" as const, attributeBudget:budget, rulesBased:true};
    const reply = {explanation:"Base attributes only", assignments:character.stats.map((s,i) => ({id:s.id,value:values[i]}))};
    const result = await proposePlayCharacterStats(provider(reply),input);
    assert.equal(result.attributeCost?.total,budget);
    await assert.rejects(proposePlayCharacterStats(provider({...reply,assignments:reply.assignments.map((s,i) => i ? s : {...s,value:s.value-1})}),input),/budget|limits/);
    await assert.rejects(proposePlayCharacterStats(provider({...reply,assignments:reply.assignments.map((s,i) => i ? s : {...s,value:30})}),input),/limits/);
  }
});

test("rules-based FATAL preserves individual rolls and D&D enforces its standard array", async () => {
  const system = "fatal-2004-abilities" as const;
  const character = {system,stats:systemStats(system),items:[]};
  const scores = character.stats.map((_,i) => 80+i);
  const input = {character,scores,role:"Scout",language:"en" as const,rulesBased:true};
  const assignments = character.stats.map((s,i) => ({id:s.id,value:scores[i]}));
  const result = await proposePlayCharacterStats(provider({assignments,explanation:"Fixed host rolls"}),input);
  assert.deepEqual(result.character.stats.map(s => s.initial),scores);
  const swapped = assignments.map((s,i) => ({...s,value:scores[scores.length-1-i]}));
  await assert.rejects(proposePlayCharacterStats(provider({assignments:swapped,explanation:"Better allocation"}),input),/fixed sub-ability roll/);
  const dnd = {system:"dnd-2024-basic" as const,stats:systemStats("dnd-2024-basic"),items:[]};
  const requests: AiChatRequest[] = [];
  await assert.rejects(proposePlayCharacterStats(provider({},requests),{...input,character:dnd,scores:[18,18,18,18,18,18]}),/standard array/);
  assert.equal(requests.length,0);
});

test("unsupported custom creation and infeasible budgets fail before contacting AI", async () => {
  const requests: AiChatRequest[] = [];
  for (const [system,attributeBudget] of [["custom-d100",undefined],["gurps4-basic",55],["fuzion-basic",9]] as const) {
    await assert.rejects(proposePlayCharacterStats(provider({},requests),{
      character:{system,stats:systemStats(system),items:[]}, scores:[], role:"Scout",language:"en",rulesBased:true,attributeBudget,
    }));
  }
  assert.equal(requests.length,0);
});

test("rules-based AI repairs a GURPS budget once with deterministic cost feedback", async () => {
  const character = {system:"gurps4-basic" as const,stats:systemStats("gurps4-basic"),items:[]};
  const request = {character,scores:[],role:"Scout",language:"en" as const,rulesBased:true,attributeBudget:50};
  const reply = (values:number[]) => JSON.stringify({assignments:character.stats.map((s,i) => ({id:s.id,value:values[i]})),explanation:"Scout"});
  const requests: AiChatRequest[] = [];
  let repairs = 0;
  const ai: AiProvider = {id:"test",label:"test",async chat(r) {
    requests.push(r); return {provider:"test",content:requests.length === 1 ? reply([10,12,11,10]) : reply([11,12,10,10])};
  }};
  const result = await proposePlayCharacterStats(ai,request,undefined,() => repairs++);
  assert.equal(result.repaired,true);
  assert.equal(result.attributeCost?.total,50);
  assert.equal(repairs,1);
  assert.equal(requests.length,2);
  assert.match(requests[1].messages!.at(-1)!.content,/actual 60, allowed 50/);
  assert.match(requests[1].messages!.at(-1)!.content,/DX=40/);
  const allocations = JSON.parse(requests[0].messages![0].content).legalAllocations as Record<string,number>[];
  assert.ok(allocations.length > 1);
  for (const row of allocations) assert.equal((row.ST-10)*10+(row.HT-10)*10+(row.DX-10)*20+(row.IQ-10)*20,50);
  assert.equal(new Set(allocations.map(row => JSON.stringify(row))).size,allocations.length);
  assert.equal(character.stats[0].initial,10);
  const badRequests: AiChatRequest[] = [];
  await assert.rejects(proposePlayCharacterStats(provider(JSON.parse(reply([10,12,11,10])),badRequests),request),/exceeded/);
  assert.equal(badRequests.length,2);
});

test("character repair never retries transport failure or cancelled work", async () => {
  const request = {character:{system:"gurps4-basic" as const,stats:systemStats("gurps4-basic"),items:[]},scores:[],role:"Scout",language:"en" as const,rulesBased:true,attributeBudget:50};
  let calls = 0;
  await assert.rejects(proposePlayCharacterStats({id:"test",label:"test",async chat() { calls++; throw new Error("429 quota"); }},request),/quota/);
  assert.equal(calls,1);
  const abort = new AbortController();
  const requests: AiChatRequest[] = [];
  await assert.rejects(proposePlayCharacterStats(provider({},requests),request,abort.signal,() => abort.abort()),{name:"AbortError"});
  assert.equal(requests.length,1);
});

test("GURPS legal allocation menu covers profile budget endpoints with reordered attributes", async () => {
  for (const budget of [0,240]) {
    const character = {system:"gurps4-basic" as const,stats:systemStats("gurps4-basic").reverse(),items:[]};
    const requests: AiChatRequest[] = [];
    const ai: AiProvider = {id:"test",label:"test",async chat(r) {
      requests.push(r);
      const menu = JSON.parse(r.messages![0].content).legalAllocations;
      assert.equal(menu.length,1);
      return {provider:"test",content:JSON.stringify({assignments:Object.entries(menu[0]).map(([id,value]) => ({id,value})),explanation:"Base attributes"})};
    }};
    const result = await proposePlayCharacterStats(ai,{character,scores:[],role:"Scout",language:"en",rulesBased:true,attributeBudget:budget});
    assert.equal(result.attributeCost?.total,budget);
    assert.equal(result.repaired,false);
    assert.equal(requests.length,1);
  }
});

test("AI attribute assignment rejects invented scores, duplicate ids, metadata injection and mock replies", async () => {
  const character = { system: "dnd-2024-basic" as const, stats: systemStats("dnd-2024-basic"), items: [], mechanics: { version: "2" as const, level: 1, skills: [] } };
  const scores = [15,14,13,12,10,8];
  const request = { character, scores, role: "Scout", language: "en" as const };
  const valid = { assignments: character.stats.map((s, i) => ({ id: s.id, value: scores[i] })), explanation: "Scout" };
  for (const reply of [
    { ...valid, assignments: valid.assignments.map((s, i) => i ? s : { ...s, value: 30 }) },
    { ...valid, assignments: valid.assignments.map(() => valid.assignments[0]) },
    { ...valid, mechanics: { level: 20 } },
    { ...valid, assignments: valid.assignments.slice(1) },
    { ...valid, explanation: "" },
  ]) await assert.rejects(proposePlayCharacterStats(provider(reply), request));
  await assert.rejects(proposePlayCharacterStats({ id: "mock", label: "Mock", async chat() { return { content: JSON.stringify(valid), provider: "mock", mocked: true }; } }, request));
  const abort = new AbortController();
  await assert.rejects(proposePlayCharacterStats({ id: "late", label: "Late", async chat() { abort.abort(); return { content: JSON.stringify(valid), provider: "late" }; } }, request, abort.signal), { name: "AbortError" });
});

test("v2 character skills are host-owned and survive generation and save replay", async () => {
  const character: NonNullable<PlayAdaptationInput["character"]> = {
    system: "dnd-2024-basic", stats: systemStats("dnd-2024-basic"), items: [{id:"host-gear",name:"Host pack",initialCount:1,weightLb:2,category:"gear"}],
    mechanics: { version: "2", level: 5, skills: [{ id: "searching", name: "Searching", statIds: ["INT"], rating: 2 }] },
  };
  const reply = { ...structuredClone(proposal), stats: character.stats };
  Object.assign(reply.scenes[0].actions[0], { check: { statId: "INT", skillId: "searching", advantage: true, difficulty: 12, success: [], failure: [] } });
  const { scenario } = await proposePlayAdaptation(provider(reply), { ...input, character });
  assert.deepEqual(scenario.mechanics, character.mechanics);
  assert.deepEqual(scenario.items.find(item => item.id === "host-gear"), character.items[0]);
  const state = performPlayAction(scenario, createPlayGame(scenario, { gameId: "v2", canonMode: "canon", seed: 123 }), "search", 0);
  assert.deepEqual(restorePlaySave(scenario, serializePlaySave(state)), state);
  await assert.rejects(proposePlayAdaptation(provider({ ...reply, mechanics: { ...character.mechanics, level: 20 } }), { ...input, character }));
});

test("cancelled generation rejects late proposals and never starts a repair", async () => {
  const controller = new AbortController();
  let requests = 0;
  const late: AiProvider = { id: "test", label: "Test", chat: async request => {
    requests++;
    assert.equal(request.signal, controller.signal);
    controller.abort();
    return { provider: "test", content: JSON.stringify(proposal) };
  } };
  await assert.rejects(proposePlayAdaptation(late, input, controller.signal), { name: "AbortError" });
  assert.equal(requests, 1);
  await assert.rejects(proposePlayAdaptation(late, input, controller.signal), { name: "AbortError" });
  assert.equal(requests, 1);
});

test("RPG checks use system dice and modifiers; old and new replay remain deterministic", () => {
  assert.equal(checkPassed("dnd-2024-basic", 10, 18, 15), false);
  assert.equal(checkPassed("dnd-2024-basic", 11, 18, 15), true);
  assert.equal(checkPassed("gurps4-basic", 12, 10, -2), true);
  assert.equal(checkPassed("gurps4-basic", 17, 30, 0), false);
  assert.equal(checkPassed("gurps4-basic", 4, 3, 0), true);
  assert.equal(checkPassed("gurps4-basic", 3, 2, 0), false);
  for (const id of ["fatal-2004-abilities", "dnd-2024-basic", "gurps4-basic", "fuzion-basic", "custom-d100", "fatal-custom"] as PlaySystemId[]) {
    const scenario = { ...structuredClone(proposal), id: "rpg", version: "1", sourceBookId: "book", facts: input.knowledge.facts.map(f => ({id:f.id,text:f.text,sourceChapterIndex:4})), initialDiscoveredFacts: [], rpgSystem: id, stats: systemStats(id) };
    Object.assign(scenario.scenes[0].actions[0], { check: {statId:scenario.stats[0].id,difficulty:5,success:[],failure:[]} });
    const state = createPlayGame(scenario, {gameId:"game",canonMode:"canon",seed:123456});
    const next = performPlayAction(scenario, state, "search", 0);
    assert.deepEqual(restorePlaySave(scenario, serializePlaySave(next)), next);
    assert.equal(next.rulesetId, id);
    assert.ok(previewPlayActionOutcomes(scenario,state,"search").length);
    assert.throws(() => restorePlaySave({...scenario,rpgSystem: id === "dnd-2024-basic" ? "gurps4-basic" : "dnd-2024-basic"},serializePlaySave(next)), /ruleset/);
  }
  const dice = rollPlayDice(123, 3, 6);
  assert.equal(dice.dice.length, 3);
  assert.ok(dice.total >= 3 && dice.total <= 18);
  assert.deepEqual(dice, rollPlayDice(123, 3, 6));
  assert.throws(() => rollPlayDice(0, 3, 6));
  assert.throws(() => rollPlayDice(1, 1000, 6));
});

test("FATAL 2004 ability generation, modifier bands and checks follow the supplied PDF", () => {
  assert.equal(fatalGeneratedScore(Array(10).fill(1)), 1);
  assert.equal(fatalGeneratedScore(Array(10).fill(100)), 199);
  assert.equal(fatalGeneratedScore([50,50,50,50,50,50,50,50,50,54]), 99);
  assert.throws(() => fatalGeneratedScore([100]));
  for (const [score, modifier] of [[1,-99],[6,-99],[7,-74],[96,-3],[97,0],[102,0],[103,3],[198,41],[199,43],[300,74]]) assert.equal(fatalModifier(score), modifier);
  assert.throws(() => fatalModifier(301));
  const stats = systemStats("fatal-2004-abilities");
  assert.equal(stats.length,20);
  stats[0].initial = 103;
  const core = fatalCoreAbilities(stats.map(s => ({id:s.id,value:s.initial})));
  assert.equal(core.length,5);
  assert.equal(core[0].value,100);
  assert.equal(checkPassed("fatal-2004-abilities",6,300,10),false);
  assert.equal(checkPassed("fatal-2004-abilities",17,103,20),true);
  assert.equal(checkPassed("fatal-2004-abilities",16,103,20),false);
});

test("AI cannot overwrite chosen RPG stats, starting inventory or system", async () => {
  const character = { system: "dnd-2024-basic" as const, stats: systemStats("dnd-2024-basic"), items: [{id:"pack",name:"Pack",initialCount:2}] };
  const result = await proposePlayAdaptation(provider(proposal), {...input,character});
  assert.deepEqual(result.scenario.stats, character.stats);
  assert.equal(result.scenario.items.find(i => i.id === "pack")?.initialCount, 2);
  assert.equal(result.scenario.rpgSystem,"dnd-2024-basic");
  await assert.rejects(proposePlayAdaptation(provider({...proposal,rpgSystem:"gurps4-basic"}),{...input,character}),/Unexpected/);
  const requests: AiChatRequest[] = [];
  await assert.rejects(proposePlayAdaptation(provider(proposal,requests),{...input,character:{...character,stats:[]}}),/attributes/);
  assert.equal(requests.length,0);
});

function withoutEnding() {
  const draft = structuredClone(proposal);
  draft.scenes[2].actions = [{ id: "return", label: "Return", effects: [{ kind: "move", sceneId: "hall" }] }];
  return draft;
}

test("missing ending is repaired once and the repaired draft remains playable", async () => {
  const requests: AiChatRequest[] = [];
  const ai: AiProvider = { id: "test", label: "Test", async chat(request) {
    requests.push(request);
    return { content: JSON.stringify(requests.length === 1 ? withoutEnding() : proposal), provider: "test" };
  } };
  const draft = await proposePlayAdaptation(ai, input);
  assert.equal(requests.length, 2);
  assert.match(requests[1].messages!.at(-1)!.content, /Draft needs an ending/);
  assert.equal(draft.scenario.scenes[2].actions.length, 0);
  assert.equal(draft.scenario.id, input.scenarioId);
  assert.deepEqual(draft.scenario.facts.map(fact => fact.id), ["secret"]);
});

test("ending repair is bounded and its output cannot override host identity", async () => {
  const requests: AiChatRequest[] = [];
  await assert.rejects(proposePlayAdaptation(provider(withoutEnding(), requests), input), /ending even after repair/);
  assert.equal(requests.length, 2);
  let calls = 0;
  const ai: AiProvider = { id: "test", label: "Test", async chat() {
    return { content: JSON.stringify(++calls === 1 ? withoutEnding() : { ...proposal, sourceBookId: "other" }), provider: "test" };
  } };
  await assert.rejects(proposePlayAdaptation(ai, input), /Unexpected/);
  assert.equal(calls, 2);
});

test("source -> draft -> freeform action -> ending -> save round trip", async () => {
  const draft = await proposePlayAdaptation(provider(proposal), input);
  assert.equal(draft.status, "needs-content-review");
  assert.equal(draft.scenario.sourceBookId, input.knowledge.sourceBookId);
  assert.deepEqual(draft.scenario.facts, [{ id: "secret", text: input.knowledge.facts[0].text, sourceChapterIndex: 4 }]);
  assert.deepEqual(draft.scenario.initialDiscoveredFacts, []);
  const original = createPlayGame(draft.scenario, { gameId: "g", canonMode: "canon", seed: 1 });
  const intent = await interpretPlayIntent(provider({ actionId: "search" }), draft.scenario, original, "I search the desk", "en");
  const next = applyPlayIntent(draft.scenario, original, intent);
  assert.equal(original.turn, 0);
  assert.equal(next.turn, 1);
  assert.equal(next.inventory[0].count, 1);
  assert.equal(getPlayPlayerView(draft.scenario, next).facts.length, 1);
  const ending = applyPlayIntent(draft.scenario, next,
    await interpretPlayIntent(provider({ actionId: "unlock" }), draft.scenario, next, "Unlock the door", "en"));
  assert.equal(ending.sceneId, "outside");
  assert.equal(ending.inventory[0].count, 0);
  assert.deepEqual(restorePlaySave(draft.scenario, serializePlaySave(ending)), ending);
});

test("model cannot override source identity, facts, initial knowledge or invent state fields", async () => {
  for (const extra of [{ sourceBookId: "other" }, { facts: [] }, { initialDiscoveredFacts: ["secret"] }, { state: { health: 999 } }]) {
    await assert.rejects(proposePlayAdaptation(provider({ ...proposal, ...extra }), input), /Unexpected/);
  }
  const bad = structuredClone(proposal);
  bad.scenes[0].actions[0].effects[1].factId = "invented";
  await assert.rejects(proposePlayAdaptation(provider(bad), input), /Unknown/);
});

test("bad drafts and invalid initial knowledge fail; source validation happens before a request", async () => {
  const requests: AiChatRequest[] = [];
  await assert.rejects(proposePlayAdaptation(provider(proposal, requests), { ...input, initialDiscoveredFacts: ["missing"] }));
  await assert.rejects(proposePlayAdaptation(provider(proposal, requests), { ...input, knowledge: { ...input.knowledge, facts: [] } }));
  assert.equal(requests.length, 0);
  await assert.rejects(proposePlayAdaptation(provider({ ...proposal, scenes: proposal.scenes.slice(1) }), input));
  await assert.rejects(proposePlayAdaptation(provider("Here is JSON: " + JSON.stringify(proposal)), input));
  await assert.rejects(proposePlayAdaptation(provider(" ".repeat(250001)), input), /too large/);
  const draft = await proposePlayAdaptation(provider("```json\n" + JSON.stringify(proposal) + "\n```"), input);
  assert.equal(draft.status, "needs-content-review");
});

test("Canon rejects divergence anywhere in the draft; Remix keeps it explicit", async () => {
  const changed = structuredClone(proposal) as any;
  changed.scenes[1].actions[0].effects.push({ kind: "diverge", factId: "secret", replacement: "The host is innocent" });
  await assert.rejects(proposePlayAdaptation(provider(changed), input), /divergence/);
  assert.equal((await proposePlayAdaptation(provider(changed), { ...input, canonMode: "remix" })).canonMode, "remix");
});

test("intent provider receives no hidden source knowledge, effects or random state", async () => {
  const draft = await proposePlayAdaptation(provider(proposal), input);
  const state = createPlayGame(draft.scenario, { gameId: "g", canonMode: "canon", seed: 1 });
  const requests: AiChatRequest[] = [];
  await interpretPlayIntent(provider({ actionId: "search" }, requests), draft.scenario, state, "Search", "en");
  const serialized = JSON.stringify(requests);
  for (const secret of ["HIDDEN", "culprit", "randomState", "sourceChapterIndex", '"effects":']) {
    assert.equal(serialized.includes(secret), false);
  }
  assert.equal(requests[0].context.bookTitle, "Libris Play");
  assert.equal(requests[0].context.chapterCorpus, undefined);
});

test("unsupported and malformed intents never mutate state", async () => {
  const { scenario } = await proposePlayAdaptation(provider(proposal), input);
  const state = createPlayGame(scenario, { gameId: "g", canonMode: "canon", seed: 1 });
  const before = structuredClone(state);
  const intent = await interpretPlayIntent(provider({ actionId: null }), scenario, state, "Fly to the moon", "en");
  assert.strictEqual(applyPlayIntent(scenario, state, intent), state);
  for (const response of [{ actionId: "unlock" }, { actionId: "invented" }, {}, { actionId: "search", effects: [] }]) {
    await assert.rejects(interpretPlayIntent(provider(response), scenario, state, "Search", "en"));
  }
  assert.deepEqual(state, before);
});

test("late AI intent cannot commit to a newer turn, another scene or another game", async () => {
  const { scenario } = await proposePlayAdaptation(provider(proposal), input);
  const state = createPlayGame(scenario, { gameId: "g", canonMode: "canon", seed: 1 });
  const intent = await interpretPlayIntent(provider({ actionId: "search" }), scenario, state, "Search", "en");
  const next = applyPlayIntent(scenario, state, intent);
  assert.throws(() => applyPlayIntent(scenario, next, intent), /stale/);
  assert.throws(() => applyPlayIntent(scenario, { ...state, gameId: "another" }, intent), /different/);
  assert.throws(() => applyPlayIntent(scenario, { ...state, sceneId: "hall" }, intent), /different/);
});

test("source input is snapshotted before asynchronous generation", async () => {
  const mutable = structuredClone(input);
  const delayed: AiProvider = { id: "test", label: "Test", async chat() {
    mutable.knowledge.facts[0].text = "tampered during request";
    mutable.initialDiscoveredFacts.push("secret");
    return { provider: "test", content: JSON.stringify(proposal) };
  } };
  const draft = await proposePlayAdaptation(delayed, mutable);
  assert.equal(draft.scenario.facts[0].text, input.knowledge.facts[0].text);
  assert.deepEqual(draft.scenario.initialDiscoveredFacts, []);
});

test("provider failures propagate; mocked replies cannot look like generated games", async () => {
  const failed: AiProvider = { id: "test", label: "Test", async chat() { throw new Error("offline"); } };
  await assert.rejects(proposePlayAdaptation(failed, input), /offline/);
  const mocked: AiProvider = { id: "mock", label: "Mock", async chat() {
    return { provider: "mock", mocked: true, content: JSON.stringify(proposal) };
  } };
  await assert.rejects(proposePlayAdaptation(mocked, input), /configured AI provider/);
});


test("intent and narration propagate cancellation and reject late replies without changing a turn", async () => {
  const { scenario } = await proposePlayAdaptation(provider(proposal), input);
  const initial = createPlayGame(scenario, { gameId: "cancel-game", canonMode: "canon", seed: 7 });
  const state = performPlayAction(scenario, initial, "search", 0);
  const before = serializePlaySave(state);
  for (const kind of ["intent", "narration"] as const) {
    const controller = new AbortController();
    let requests = 0;
    const late: AiProvider = { id: "test", label: "Test", async chat(request) {
      requests++;
      assert.equal(request.signal, controller.signal);
      controller.abort();
      return { provider: "test", content: JSON.stringify(kind === "intent" ? { actionId: "unlock" } : { narration: "The key rests in your hand." }) };
    } };
    const call = () => kind === "intent"
      ? interpretPlayIntent(late, scenario, state, "Open the door", "en", controller.signal)
      : narratePlayTurn(late, scenario, state, "en", controller.signal);
    await assert.rejects(call(), { name: "AbortError" });
    assert.equal(requests, 1);
    await assert.rejects(call(), { name: "AbortError" });
    assert.equal(requests, 1, "already cancelled calls never contact the provider");
    assert.equal(serializePlaySave(state), before);
  }
});
