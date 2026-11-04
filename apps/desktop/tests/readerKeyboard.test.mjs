import { test } from "node:test";
import assert from "node:assert/strict";
import { readerKeyAction as action } from "../src/lib/readerKeyboard.ts";

test("page keys, reverse Space and fine scroll", () => {
  for (const key of ["ArrowRight", "ArrowDown", "PageDown", " "]) assert.equal(action({key}, false), "next");
  for (const key of ["ArrowLeft", "ArrowUp", "PageUp"]) assert.equal(action({key}, false), "previous");
  assert.equal(action({key: " ", shiftKey: true}, false), "previous");
  assert.equal(action({key: "ArrowDown"}, true), "down");
  assert.equal(action({key: "ArrowUp"}, true), "up");
});
test("chapter and book shortcuts, including Russian keyboard search", () => {
  assert.equal(action({key:"Home"},false),"start");
  assert.equal(action({key:"End"},false),"end");
  assert.equal(action({key:"Home",ctrlKey:true},false),"bookStart");
  assert.equal(action({key:"End",ctrlKey:true},false),"bookEnd");
  assert.equal(action({key:"ArrowRight",ctrlKey:true},false),"chapterNext");
  assert.equal(action({key:"PageUp",ctrlKey:true},false),"chapterPrevious");
  assert.equal(action({key:"а",code:"KeyF",ctrlKey:true},false),"search");
});
test("preserves selection, OS shortcuts and composition", () => {
  assert.equal(action({key:"ArrowRight",shiftKey:true},false),null);
  assert.equal(action({key:"ArrowLeft",altKey:true},false),null);
  assert.equal(action({key:"ArrowDown",ctrlKey:true},false),null);
  assert.equal(action({key:" ",isComposing:true},false),null);
});
