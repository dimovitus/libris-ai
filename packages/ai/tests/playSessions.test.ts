import { test } from "node:test";
import { systemStats } from "@libris/core";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { SqliteLibrisDatabase } from "../../db/src/sqlite.js";
import { playSessionStorage } from "../../db/src/play.js";
import { SCHEMA_SQL } from "../../db/src/schema.js";
import { parseLibraryBackupPayload, LIBRARY_BACKUP_VERSION } from "../../db/src/libraryBackup.js";
import { commitPlaySessionIntent, savePlayDraft, restorePlayDraft, startReviewedPlaySession, commitPlaySessionAction, restorePlaySession } from "../../../apps/desktop/src/lib/playSessions.js";
import type { PlayAdaptationDraft } from "../src/play.js";

const draft: PlayAdaptationDraft = { status: "needs-content-review", role: "Traveler", canonMode: "canon",
  reviewRequired: ["canon-fidelity", "player-knowledge", "playability"], scenario: {
    id: "scenario", version: "1", sourceBookId: "book", facts: [], items: [], stats: [], quests: [],
    initialDiscoveredFacts: [], startingSceneId: "room", scenes: [
      { id: "room", text: "An open door", actions: [{ id: "leave", label: "Leave", effects: [{ kind: "move", sceneId: "end" }] }] },
      { id: "end", text: "Outside", actions: [] },
    ],
  } };
function storage(db: DatabaseSync) {
  const params = (values: (string | number)[]) => Object.fromEntries(values.map((value, index) => [`$${index + 1}`, value]));
  return playSessionStorage({
    select: async (sql, values) => db.prepare(sql).all(params(values)),
    execute: async (sql, values) => Number(db.prepare(sql).run(params(values)).changes),
  });
}
function seed(db: DatabaseSync) {
  db.exec(SCHEMA_SQL);
  db.exec("INSERT INTO books (id,title,authors_json,format,imported_at,updated_at) VALUES ('book','Book','[]','txt',0,0)");
}

test("v2 skills and rolled state survive SQLite reopen and backup validation", async () => {
  const dir = mkdtempSync(join(tmpdir(), "libris-v2-"));
  const path = join(dir, "session.db");
  let db = new DatabaseSync(path);
  try {
    seed(db);
    const v2 = structuredClone(draft);
    v2.scenario.rpgSystem = "dnd-2024-basic";
    v2.scenario.stats = systemStats("dnd-2024-basic");
    v2.scenario.stats.find(stat => stat.id === "INT")!.initial = 16;
    v2.scenario.mechanics = { version: "2", level: 5, size: "medium", skills: [{ id: "search", name: "Search", statIds: ["INT"], rating: 2 }] };
    v2.scenario.items = [{ id: "pack", name: "Pack", initialCount: 2, weightLb: 1.25, category: "gear" }];
    v2.scenario.scenes[0].actions[0].check = { statId: "INT", skillId: "search", advantage: true, difficulty: 15, success: [], failure: [] };
    const session = await startReviewedPlaySession(storage(db), v2);
    const next = await commitPlaySessionAction(storage(db), session, "leave");
    db.close(); db = new DatabaseSync(path);
    const row = await storage(db).getPlaySession(session.record.id);
    assert.ok(row);
    assert.deepEqual(restorePlaySession(row), next);
    const payload = { manifest: { format: "libris-library-backup", version: LIBRARY_BACKUP_VERSION }, books: [{ book: { id: "book", title: "Book" }, chapters: [], paragraphs: [], playSessions: [row] }] };
    assert.deepEqual(parseLibraryBackupPayload(payload).books[0].playSessions, [row]);
  } finally { db.close(); unlinkSync(path); rmdirSync(dir); }
});

test("draft survives file reopen before Start, restores for review and cascades with book", async () => {
  const dir = mkdtempSync(join(tmpdir(), "libris-draft-test-"));
  const path = join(dir, "drafts.db");
  let db = new DatabaseSync(path);
  try {
    seed(db);
    const record = await savePlayDraft(storage(db), draft);
    assert.equal((await storage(db).listPlaySessions("book")).length, 0);
    db.close(); db = new DatabaseSync(path);
    db.exec("PRAGMA foreign_keys = ON");
    const rows = await storage(db).listPlayDrafts("book");
    assert.deepEqual(rows, [record]);
    const restored = restorePlayDraft(rows[0]);
    assert.equal(restored.status, "needs-content-review");
    assert.deepEqual(restored.scenario, draft.scenario);
    assert.equal(restored.quality?.status, "passed");
    assert.equal((await startReviewedPlaySession(storage(db), restored)).state.turn, 0);
    await assert.rejects(savePlayDraft(storage(db), draft), /UNIQUE/);
    assert.equal((await storage(db).listPlayDrafts("other")).length, 0);
    db.exec("DELETE FROM books WHERE id='book'");
    assert.equal((await storage(db).listPlayDrafts("book")).length, 0);
  } finally { db.close(); unlinkSync(path); rmdirSync(dir); }
});

test("draft save failure permits retry; corrupt drafts and duplicate backup drafts are rejected", async () => {
  const db = new DatabaseSync(":memory:"); seed(db);
  try {
    const before = structuredClone(draft);
    await assert.rejects(savePlayDraft({ ...storage(db), createPlayDraft: async () => { throw new Error("Disk full"); } }, draft), /Disk full/);
    assert.deepEqual(draft, before);
    const record = await savePlayDraft(storage(db), draft);
    for (const change of [{ id: "other" }, { sourceBookId: "other" }, { scenarioJson: "{}" }, { canonMode: "wrong" }, { role: "" }]) {
      assert.throws(() => restorePlayDraft({ ...record, ...change } as typeof record));
    }
    const payload = { manifest: { format: "libris-library-backup", version: LIBRARY_BACKUP_VERSION },
      books: [{ book: { id: "book", title: "Book" }, chapters: [], paragraphs: [], playDrafts: [record] }] };
    assert.deepEqual(parseLibraryBackupPayload(payload).books[0].playDrafts, [record]);
    payload.books[0].playDrafts.push(record);
    assert.throws(() => parseLibraryBackupPayload(payload), /duplicate Play draft/);
    payload.books[0].playDrafts = [{ ...record, scenarioJson: "{}" }];
    assert.throws(() => parseLibraryBackupPayload(payload));
  } finally { db.close(); }
});

test("file SQLite persists exact scenario and turn across close/reopen; stale write cannot overwrite", async () => {
  const dir = mkdtempSync(join(tmpdir(), "libris-play-test-"));
  const path = join(dir, "sessions.db");
  let db = new DatabaseSync(path);
  try {
    seed(db);
    const original = await startReviewedPlaySession(storage(db), draft);
    const next = await commitPlaySessionAction(storage(db), original, "leave");
    await assert.rejects(commitPlaySessionAction(storage(db), original, "leave"), /Session changed/);
    assert.equal(original.state.turn, 0);
    db.close(); db = new DatabaseSync(path);
    db.exec("PRAGMA foreign_keys = ON");
    const saved = await storage(db).getPlaySession(original.record.id);
    assert.ok(saved);
    assert.deepEqual(restorePlaySession(saved), next);
    assert.equal((await storage(db).listPlaySessions("book")).length, 1);
    await assert.rejects(storage(db).createPlaySession(saved), /UNIQUE/);
    db.exec("DELETE FROM books WHERE id='book'");
    assert.equal(await storage(db).getPlaySession(saved.id), null);
  } finally { db.close(); unlinkSync(path); rmdirSync(dir); }
});

test("save failure leaves original session unchanged and retry advances once", async () => {
  const db = new DatabaseSync(":memory:"); seed(db);
  try {
    const original = await startReviewedPlaySession(storage(db), draft);
    const before = structuredClone(original);
    const broken = { ...storage(db), updatePlaySession: async () => { throw new Error("Disk full"); } };
    await assert.rejects(commitPlaySessionAction(broken, original, "leave"), /Disk full/);
    assert.deepEqual(original, before);
    assert.equal((await storage(db).getPlaySession(original.record.id))!.turn, 0);
    assert.equal((await commitPlaySessionAction(storage(db), original, "leave")).state.turn, 1);
  } finally { db.close(); }
});

test("corrupt session metadata and wrong scenario are rejected on restore", async () => {
  const db = new DatabaseSync(":memory:"); seed(db);
  try {
    const session = await startReviewedPlaySession(storage(db), draft);
    for (const change of [{ turn: 7 }, { sourceBookId: "wrong" }, { scenarioJson: "{}" }, { saveJson: "null" }]) {
      assert.throws(() => restorePlaySession({ ...session.record, ...change }));
    }
  } finally { db.close(); }
});

test("backup v3 validates Play before restore and preserves v1/v2 compatibility", async () => {
  const db = new DatabaseSync(":memory:"); seed(db);
  try {
    const session = await startReviewedPlaySession(storage(db), draft);
    const payload = { manifest: { format: "libris-library-backup", version: LIBRARY_BACKUP_VERSION },
      books: [{ book: { id: "book", title: "Book" }, chapters: [], paragraphs: [], playSessions: [session.record] }] };
    assert.equal(parseLibraryBackupPayload(payload).books[0].playSessions![0].id, session.record.id);
    const bad = structuredClone(payload); bad.books[0].playSessions[0].turn = 99;
    assert.throws(() => parseLibraryBackupPayload(bad), /metadata/);
    assert.equal(parseLibraryBackupPayload({ manifest: { ...payload.manifest, version: 1 },
      books: [{ book: { id: "book", title: "Book" }, chapters: [], paragraphs: [] }] }).manifest.version, 1);
    assert.equal(parseLibraryBackupPayload({ ...payload, manifest: { ...payload.manifest, version: 2 } }).manifest.version, 2);
  } finally { db.close(); }
});

test("browser SQLite rolls back its in-memory row when localStorage persistence fails", async () => {
  const require = createRequire(new URL("../../db/package.json", import.meta.url));
  const init = require("sql.js/dist/sql-wasm.js");
  const SQL = await init({ locateFile: () => require.resolve("sql.js/dist/sql-wasm.wasm") });
  const raw = new SQL.Database();
  raw.run(SCHEMA_SQL.slice(0, SCHEMA_SQL.indexOf("CREATE VIRTUAL TABLE")));
  raw.run("INSERT INTO books (id,title,authors_json,format,imported_at,updated_at) VALUES ('book','Book','[]','txt',0,0)");
  const db = new SqliteLibrisDatabase({ persist: true });
  // Inject the initialized database to isolate Play from the browser build's missing FTS5.
  (db as unknown as { db: unknown }).db = raw;
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let fail = false;
  let saved = "";
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: () => saved || null, setItem: (_key: string, value: string) => { if (fail) throw new Error("Quota"); saved = value; },
  } });
  try {
    const original = await startReviewedPlaySession(db, draft);
    const snapshot = saved;
    fail = true;
    await assert.rejects(savePlayDraft(db, draft), /Quota/);
    assert.equal((await db.listPlayDrafts("book")).length, 0);
    await assert.rejects(commitPlaySessionAction(db, original, "leave"), /Quota/);
    assert.equal((await db.getPlaySession(original.record.id))!.turn, 0);
    assert.equal(saved, snapshot);
    fail = false;
    await savePlayDraft(db, draft);
    assert.equal((await db.listPlayDrafts("book")).length, 1);
    assert.equal((await commitPlaySessionAction(db, original, "leave")).state.turn, 1);
  } finally {
    (db as unknown as { db: { close(): void } }).db.close();
    if (oldStorage) Object.defineProperty(globalThis, "localStorage", oldStorage);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});


test("confirmed intent persists once; stale identity and save failure cannot consume a turn", async () => {
  const db = new DatabaseSync(":memory:"); seed(db);
  try {
    const store = storage(db);
    const session = await startReviewedPlaySession(store, draft);
    const intent = { gameId: session.state.gameId, scenarioId: session.state.scenarioId,
      scenarioVersion: session.state.scenarioVersion, sceneId: session.state.sceneId, expectedTurn: 0, actionId: "leave" };
    const before = session.record.saveJson;
    for (const change of [{ gameId: "other" }, { sceneId: "other" }, { scenarioVersion: "2" }, { expectedTurn: 1 }]) {
      await assert.rejects(commitPlaySessionIntent(store, session, { ...intent, ...change }), /stale|different/);
    }
    await assert.rejects(commitPlaySessionIntent({ ...store, updatePlaySession: async () => { throw new Error("Disk full"); } }, session, intent), /Disk full/);
    assert.equal((await store.getPlaySession(session.record.id))!.saveJson, before);
    assert.equal(session.state.turn, 0);
    const next = await commitPlaySessionIntent(store, session, intent);
    assert.equal(next.state.turn, 1);
    assert.equal(next.state.sceneId, "end");
    await assert.rejects(commitPlaySessionIntent(store, next, intent), /stale|different/);
    await assert.rejects(commitPlaySessionIntent(store, session, intent), /Session changed/);
    assert.equal((await store.getPlaySession(session.record.id))!.turn, 1);
  } finally { db.close(); }
});
