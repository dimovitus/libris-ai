import { test } from "node:test";
import assert from "node:assert/strict";
import { createSerializedWriter } from "../src/lib/serializedWriter.ts";

test("slow writes cannot overwrite newer progress, and inputs are snapshotted", async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const calls = [];
  const write = createSerializedWriter(async value => {
    calls.push(value.position);
    if (value.position === 1) await gate;
  });
  const snapshot = { position: 1 };
  const first = write(snapshot);
  snapshot.position = 999;
  const second = write({ position: 2 });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, [1]);
  release(); await Promise.all([first, second]);
  assert.deepEqual(calls, [1, 2]);
});

test("failed save is observable and does not block the next retry", async () => {
  let attempts = 0;
  const saved = [];
  const write = createSerializedWriter(async value => {
    if (++attempts === 1) throw new Error("disk full");
    saved.push(value);
  });
  await assert.rejects(write({ position: 4 }), /disk full/);
  await write({ position: 5 });
  assert.deepEqual(saved, [{ position: 5 }]);
});
