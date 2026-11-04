import { test } from "node:test";
import assert from "node:assert/strict";
import { createPlayGame, performPlayAction, restorePlaySave, serializePlaySave, previewPlayActionOutcomes } from "../dist/play.js";
import { systemStats, rollPlayDice } from "../dist/playSystems.js";
import { describeScenarioCheck, rollScenarioCheck } from "../dist/playMechanics.js";
import { parsePlayScenario } from "../dist/playScenario.js";
import { getPlayTurnEvidence } from "../dist/playNarration.js";
import { describePlayEquipment } from "../dist/playEquipment.js";
import { playCharacterAttributeCost } from "../dist/playCharacterCost.js";

test("creation costs respect D&D nonlinear purchase and distinguish later increases", () => {
  const stats = systemStats("dnd-2024-basic");
  [15,14,13,12,10,8].forEach((n,i) => stats[i].initial = n);
  assert.equal(playCharacterAttributeCost("dnd-2024-basic",stats).total,27);
  for (const [score, cost] of [[8,0],[9,1],[10,2],[11,3],[12,4],[13,5],[14,7],[15,9]]) {
    stats.forEach(s => s.initial = score);
    assert.equal(playCharacterAttributeCost("dnd-2024-basic",stats).total,6*cost);
  }
  stats[0].initial = 16;
  assert.equal(playCharacterAttributeCost("dnd-2024-basic",stats),null);
  stats[0].initial = NaN;
  assert.throws(() => playCharacterAttributeCost("dnd-2024-basic",stats));
});

test("GURPS allocation changes cost, while Fuzion counts primary CP only", () => {
  const stats = systemStats("gurps4-basic");
  const set = values => stats.forEach(s => s.initial = values[s.id]);
  set({ST:12,DX:10,IQ:10,HT:11});
  assert.equal(playCharacterAttributeCost("gurps4-basic",stats).total,30);
  set({ST:10,DX:12,IQ:11,HT:10});
  assert.equal(playCharacterAttributeCost("gurps4-basic",stats).total,60);
  set({ST:9,DX:9,IQ:9,HT:9});
  assert.equal(playCharacterAttributeCost("gurps4-basic",stats).total,-60);
  const fuzion = systemStats("fuzion-basic");
  [6,5,5,4,4,4,3,3,3,3].forEach((n,i) => fuzion[i].initial = n);
  assert.equal(playCharacterAttributeCost("fuzion-basic",fuzion).total,40);
  assert.throws(() => playCharacterAttributeCost("gurps4-basic",stats.slice(1)));
  assert.throws(() => playCharacterAttributeCost("gurps4-basic",stats.map(() => stats[0])));
  assert.equal(playCharacterAttributeCost("fatal-2004-abilities",systemStats("fatal-2004-abilities")),null);
});

test("equipment distinguishes missing weight, zero weight and overload at size boundaries", () => {
  const {s,state}=fixture("dnd-2024-basic", {size:"medium"});
  s.items=[{id:"gear",name:"Gear",initialCount:2,weightLb:75},{id:"unknown",name:"Unknown",initialCount:0}];
  const initial=state();
  assert.equal(describePlayEquipment(s,initial).overloaded,false);
  assert.equal(describePlayEquipment(s,initial).capacityLb,150);
  initial.inventory[1].count=1;
  assert.equal(describePlayEquipment(s,initial).overloaded,undefined);
  s.items[1].weightLb=0;
  assert.equal(describePlayEquipment(s,initial).overloaded,false);
  initial.inventory[0].count=3;
  assert.equal(describePlayEquipment(s,initial).overloaded,true);
  for(const [size,capacity] of [["tiny",75],["small",150],["medium",150],["large",300],["huge",600],["gargantuan",1200]]) {
    s.mechanics.size=size;
    const result=describePlayEquipment(s,initial);
    assert.equal(result.capacityLb,capacity);assert.equal(result.pushDragLiftLb,capacity*2);
  }
  delete s.mechanics.size;
  assert.equal(describePlayEquipment(s,initial).capacityLb,undefined);
});

test("weight metadata survives replay; malformed weights and wrong-system size are rejected", () => {
  const {s,state}=fixture("dnd-2024-basic", {size:"small"});
  s.items=[{id:"gear",name:"Gear",initialCount:3,weightLb:0.25}];
  const parsed=parsePlayScenario(s), saved=restorePlaySave(parsed,serializePlaySave(state()));
  assert.equal(describePlayEquipment(parsed,saved).knownWeightLb,0.75);
  for(const weight of [-1,NaN,Infinity,null,"2",1000001]) {
    const bad=structuredClone(s);bad.items[0].weightLb=weight;assert.throws(()=>parsePlayScenario(bad));
  }
  const other=fixture("gurps4-basic",{size:"small"});assert.throws(other.state);
  s.items[0].category="consumable";
  const withType=parsePlayScenario(s);
  assert.deepEqual(restorePlaySave(withType,serializePlaySave(state())),state());
  for(const category of [null,"spell",1,{}]) {
    const bad=structuredClone(s);bad.items[0].category=category;assert.throws(()=>parsePlayScenario(bad));
  }
});
function fixture(system, options = {}) {
  const s = { id: "rules", version: "2", sourceBookId: "b", rpgSystem: system, stats: systemStats(system),
    mechanics: { version: "2", skills: [], ...(system === "dnd-2024-basic" ? {level: 1} : {}), ...options },
    items: [], quests: [], facts: [], initialDiscoveredFacts: [], startingSceneId: "start",
    scenes: [{id: "start", text: "Test", actions: [{id: "check", label: "Check", effects: [],
      check: {statId: systemStats(system)[0].id, difficulty: 10, success: [{kind:"move",sceneId:"end"}], failure: [{kind:"move",sceneId:"end"}]} }]}, {id:"end",text:"End",actions:[]}] };
  const c = s.scenes[0].actions[0].check;
  return { s, c, state: () => createPlayGame(s, {gameId:"g",canonMode:"canon",seed:7}) };
}

test("GURPS encumbrance covers inclusive thresholds, rounding and incomplete inventory", () => {
  const {s,state}=fixture("gurps4-basic");
  s.items=[{id:"pack",name:"Pack",initialCount:1,weightLb:20}];
  for(const [weight,level,move,dodge] of [[20,0,5,8],[20.001,1,4,7],[40,1,4,7],[40.001,2,3,6],[60,2,3,6],[60.001,3,2,5],[120,3,2,5],[120.001,4,1,4],[200,4,1,4]]) {
    s.items[0].weightLb=weight;
    const g=describePlayEquipment(s,state()).gurps;
    assert.equal(g.level,level);assert.equal(g.move,move);assert.equal(g.dodge,dodge);
  }
  s.items[0].weightLb=201;
  assert.equal(describePlayEquipment(s,state()).gurps.aboveTable,true);
  assert.equal(describePlayEquipment(s,state()).gurps.move,undefined);
  delete s.items[0].weightLb;
  assert.equal(describePlayEquipment(s,state()).gurps.level,undefined);
  s.stats.find(x=>x.id==="ST").initial=11;
  assert.equal(describePlayEquipment(s,state()).gurps.basicLiftLb,24);
  s.stats.find(x=>x.id==="ST").initial=6;
  assert.equal(describePlayEquipment(s,state()).gurps.basicLiftLb,7.2);
  s.stats.find(x=>x.id==="DX").initial=11;
  assert.equal(describePlayEquipment(s,state()).gurps.basicSpeed,5.25);
  const initial=state(),before=serializePlaySave(initial);
  describePlayEquipment(s,initial);
  assert.equal(serializePlaySave(initial),before);
});
function seedFor(count, sides, total) {
  for (let i = 1; i < 50000; i++) { const seed = Math.imul(i, 2654435761) >>> 0; if (rollPlayDice(seed, count, sides).total === total) return seed; }
  throw new Error("Seed missing");
}

test("GURPS bought Speed affects Dodge; bought Move does not; metadata survives replay", () => {
  const {s,state}=fixture("gurps4-basic",{gurpsSecondary:{speedAdjustment:1,moveAdjustment:2}});
  s.items=[{id:"load",name:"Load",initialCount:1,weightLb:40}];
  const parsed=parsePlayScenario(s);
  const g=describePlayEquipment(parsed,restorePlaySave(parsed,serializePlaySave(state()))).gurps;
  assert.equal(g.basicSpeed,6);assert.equal(g.basicMove,8);assert.equal(g.basicDodge,9);
  assert.equal(g.move,6);assert.equal(g.dodge,8);assert.equal(g.secondaryPointCost,30);
  s.mechanics.gurpsSecondary={speedAdjustment:0.25,moveAdjustment:0};
  assert.equal(describePlayEquipment(s,state()).gurps.basicDodge,8);
  assert.equal(describePlayEquipment(s,state()).gurps.secondaryPointCost,5);
  for(const adjustment of [{speedAdjustment:"1",moveAdjustment:0},{speedAdjustment:0.1,moveAdjustment:0},{speedAdjustment:-6,moveAdjustment:0},{speedAdjustment:0,moveAdjustment:-6},{speedAdjustment:0,moveAdjustment:0.5},null,{speedAdjustment:0,moveAdjustment:0,extra:1}]) {
    const bad=structuredClone(s);bad.mechanics.gurpsSecondary=adjustment;assert.throws(()=>parsePlayScenario(bad));
  }
  const wrong=fixture("dnd-2024-basic",{gurpsSecondary:{speedAdjustment:0,moveAdjustment:0}});assert.throws(wrong.state);
});
test("D&D v2 proficiency, expertise, advantage cancellation and no automatic ability-check 1/20", () => {
  const {s,c,state} = fixture("dnd-2024-basic", {level:5});
  s.stats[0].initial = 16;
  s.mechanics.skills = [{id:"athletics",name:"Athletics",statIds:["STR"],rating:2}]; c.skillId="athletics"; c.difficulty=20;
  assert.equal(describeScenarioCheck(s,state(),c).modifier,9);
  assert.equal(describeScenarioCheck(s,state(),c).probability,0.5);
  c.advantage=true; assert.equal(describeScenarioCheck(s,state(),c).probability,0.75);
  c.disadvantage=true; assert.equal(describeScenarioCheck(s,state(),c).probability,0.5);
  c.advantage=false; assert.equal(describeScenarioCheck(s,state(),c).probability,0.25);
  c.disadvantage=false; c.difficulty=10; assert.equal(describeScenarioCheck(s,state(),c).probability,1);
  c.difficulty=30; assert.equal(describeScenarioCheck(s,state(),c).probability,0);
});
test("GURPS v2 uses final skill level and exact critical boundaries", () => {
  const {s,c,state}=fixture("gurps4-basic");
  s.mechanics.skills=[{id:"skill",name:"Skill",statIds:["ST"],rating:16}]; c.skillId="skill"; c.difficulty=0;
  assert.equal(describeScenarioCheck(s,state(),c).successfulCombinations,212);
  for (const [level,total,success,critical] of [[16,6,true,"success"],[15,6,true,undefined],[15,5,true,"success"],[16,17,false,undefined],[15,17,false,"failure"],[20,18,false,"failure"],[6,16,false,"failure"],[2,3,false,undefined]]) {
    s.mechanics.skills[0].rating=level;
    const r=rollScenarioCheck(s,{...state(),randomState:seedFor(3,6,total)},c);
    assert.equal(r.success,success); assert.equal(r.critical,critical);
  }
  s.mechanics.skills[0].rating=12; c.modifier=2;c.difficulty=4;
  assert.equal(describeScenarioCheck(s,state(),c).target,10);
});
test("Fuzion v2 open-ending uses one extra die or two d6, advances RNG and has exact odds", () => {
  for (const dice of ["d10","3d6"]) {
    const {s,c,state}=fixture("fuzion-basic",{dice});
    s.mechanics.skills=[{id:"skill",name:"Skill",statIds:["INT"],rating:2}];c.skillId="skill";
    const count=dice==="d10"?1:3,sides=dice==="d10"?10:6;
    for (const natural of [count,count*sides]) {
      const seed=seedFor(count,sides,natural),base=rollPlayDice(seed,count,sides),extra=rollPlayDice(base.randomState,count===1?1:2,sides);
      const r=rollScenarioCheck(s,{...state(),randomState:seed},c);
      assert.deepEqual(r.extraDice,extra.dice);assert.equal(r.randomState,extra.randomState);
      assert.equal(r.roll,natural+(natural===count?-extra.total:extra.total));
      assert.equal(r.total,r.roll+5);
    }
    c.difficulty=100;assert.equal(describeScenarioCheck(s,state(),c).probability,0);
    c.difficulty=-100;assert.equal(describeScenarioCheck(s,state(),c).probability,1);
    if(dice==="d10") { c.difficulty=20;assert.equal(describeScenarioCheck(s,state(),c).successfulCombinations,6);assert.equal(describeScenarioCheck(s,state(),c).totalCombinations,100); }
  }
});
test("FATAL v2 averages SMs before invested points and creation learning penalty", () => {
  const {s,c,state}=fixture("fatal-2004-abilities");
  [102,92,116].forEach((v,i)=>s.stats[i].initial=v);
  s.mechanics.skills=[{id:"skill",name:"Skill",statIds:s.stats.slice(0,3).map(x=>x.id),rating:4,learningPenalty:2}];c.skillId="skill";
  assert.equal(describeScenarioCheck(s,state(),c).modifier,4);
  s.mechanics.skills[0].rating=5;
  assert.equal(describeScenarioCheck(s,state(),c).modifier,7);
  const r=rollScenarioCheck(s,{...state(),randomState:seedFor(3,10,6)}, {...c,difficulty:-100});
  assert.equal(r.success,false);assert.equal(r.critical,"failure");
});
test("all v2 profiles restore deterministic next rolls and expose no RNG to narration", () => {
  for(const system of ["dnd-2024-basic","gurps4-basic","fuzion-basic","fatal-2004-abilities","custom-d100","fatal-custom"]) {
    const {s,state}=fixture(system);
    const original=state(), next=performPlayAction(s,original,"check",0);
    assert.equal(original.turn,0);assert.equal(next.rulesetVersion,"2");
    assert.deepEqual(restorePlaySave(s,serializePlaySave(next)),next);
    assert.equal(JSON.stringify(getPlayTurnEvidence(s,next)).includes("randomState"),false);
    assert(previewPlayActionOutcomes(s,original,"check").length>0);
    const bad=JSON.parse(serializePlaySave(next));bad.rulesetVersion="1";
    assert.throws(()=>restorePlaySave(s,JSON.stringify(bad)),/version/);
  }
});
test("legacy profiles reject new options, v2 rejects wrong-system settings and injected fields", () => {
  const {s,c}=fixture("gurps4-basic");
  const invalid=[x=>x.mechanics.version="3",x=>x.mechanics.level=5,x=>x.mechanics.dice="d10",x=>x.mechanics.extra=1,
    x=>x.scenes[0].actions[0].check.skillId="missing",x=>x.scenes[0].actions[0].check.advantage=true,
    x=>x.scenes[0].actions[0].check.modifier=Infinity,x=>x.mechanics.skills=[{id:"s",name:"S",statIds:["missing"],rating:1}]];
  for(const mutate of invalid) {const copy=structuredClone(s);mutate(copy);assert.throws(()=>parsePlayScenario(copy));}
  delete s.mechanics;c.modifier=1;assert.throws(()=>parsePlayScenario(s),/v2/);
  delete c.modifier;const old=parsePlayScenario(s);assert.equal(createPlayGame(old,{gameId:"old",canonMode:"canon",seed:7}).rulesetVersion,"1");
});
