import { test } from "node:test";
import assert from "node:assert/strict";
import { speedTokens, groupEnd, previousGroup, speedPosition, parseSpeedPosition, restoreSpeedPosition, exposureMs, focusParts } from "../src/lib/speedReading.ts";
test("token order and paragraph anchors survive whitespace and Unicode", () => {
  assert.deepEqual(speedTokens([{id:"a",text:"  Привет,\nмир! "},{id:"b",text:"🌍 hello"},{id:"c",text:" "}]), [{text:"Привет,",paragraphId:"a"},{text:"мир!",paragraphId:"a"},{text:"🌍",paragraphId:"b"},{text:"hello",paragraphId:"b"}]);
});
test("groups stop at paragraph and sentence boundaries without dropping words", () => {
  const tokens = speedTokens([{id:"a",text:'Один два!» Три четыре'},{id:"b",text:"Пять"}]);
  assert.equal(groupEnd(tokens,0,10),2); assert.equal(groupEnd(tokens,2,10),4); assert.equal(groupEnd(tokens,4,10),5); assert.equal(groupEnd(tokens,5,10),5);
  assert.equal(groupEnd(tokens,0,1),1);
});
test("timing scales with actual group size, punctuation and bounded WPM", () => {
  const tokens = speedTokens([{id:"a",text:"Один два."}]);
  assert.equal(exposureMs(tokens,0,2,300,false),400);
  assert.equal(exposureMs(tokens,0,2,300,true),600);
  assert.equal(exposureMs(tokens,0,1,0,false),1000);
});
test("focus split never loses Unicode characters", () => {
  for (const word of ["«Книга»","a","🌍hello","...", ""]) assert.equal(focusParts(word).join(""),word);
});

test("reverse navigation respects short sentences and paragraph groups", () => {
  const tokens = speedTokens([{ id: "a", text: "Один. Два три. Четыре пять шесть" }, { id: "b", text: "Семь" }]);
  const starts = [0];
  while (starts.at(-1) < tokens.length) starts.push(groupEnd(tokens, starts.at(-1), 4));
  for (let i = 1; i < starts.length; i++) assert.equal(previousGroup(tokens, starts[i], 4), starts[i - 1]);
  assert.equal(previousGroup(tokens, 0, 4), 0);
  assert.equal(previousGroup([], 0, 4), 0);
});

test("exact resume preserves words and completion, and safely handles changed text", () => {
  const tokens = speedTokens([{ id: "a", text: "Один два три" }, { id: "b", text: "Четыре пять" }]);
  for (let index = 0; index <= tokens.length; index++) {
    const point = speedPosition(tokens, index, "chapter", 123);
    assert.equal(restoreSpeedPosition(tokens, parseSpeedPosition(JSON.stringify(point))), index);
  }
  const point = speedPosition(tokens, 4, "chapter", 123);
  assert.equal(restoreSpeedPosition(speedTokens([{ id: "b", text: "Другой текст" }]), point), 0);
  assert.equal(restoreSpeedPosition([], point), 0);
  assert.equal(speedPosition([], 0, "chapter", 123), null);
});

test("corrupt exact positions are ignored", () => {
  for (const raw of [null, "{", "null", "[]", '{"chapterId":"c"}']) assert.equal(parseSpeedPosition(raw), null);
  const valid = speedPosition(speedTokens([{ id: "a", text: "текст" }]), 0, "c", 123);
  for (const patch of [{wordOffset:-1}, {wordOffset:1.5}, {updatedAt:"123"}, {completed:1}, {word:null}]) {
    assert.equal(parseSpeedPosition(JSON.stringify({...valid,...patch})), null);
  }
});
