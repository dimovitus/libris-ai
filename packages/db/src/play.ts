import { createPlayGame, parsePlayScenarioJson, restorePlaySave } from "@libris/core";

export interface PlayDraftRecord {
  id: string;
  sourceBookId: string;
  role: string;
  canonMode: "canon" | "remix";
  scenarioJson: string;
  updatedAt: number;
}

export function validatePlayDraftRecord(record: PlayDraftRecord): void {
  if (typeof record.role !== "string" || !record.role.trim() || record.role.length > 1000 ||
    !Number.isSafeInteger(record.updatedAt) || record.updatedAt < 0 ||
    (record.canonMode !== "canon" && record.canonMode !== "remix")) throw new Error("Libris Play: Invalid draft record");
  const scenario = parsePlayScenarioJson(record.scenarioJson);
  if (scenario.id !== record.id || scenario.sourceBookId !== record.sourceBookId) throw new Error("Libris Play: Draft metadata mismatch");
  createPlayGame(scenario, { gameId: "draft-validation", canonMode: record.canonMode, seed: 1 });
}

export interface PlaySessionRecord {
  id: string;
  sourceBookId: string;
  role: string;
  scenarioJson: string;
  saveJson: string;
  turn: number;
  updatedAt: number;
}

export function validatePlaySessionRecord(record: PlaySessionRecord): void {
  if (typeof record.scenarioJson !== "string" || typeof record.saveJson !== "string" ||
    typeof record.role !== "string" || !record.role.trim() || record.role.length > 1000 ||
    !Number.isSafeInteger(record.updatedAt) || record.updatedAt < 0) throw new Error("Libris Play: Invalid session record");
  const state = restorePlaySave(parsePlayScenarioJson(record.scenarioJson), record.saveJson);
  if (state.gameId !== record.id || state.sourceBookId !== record.sourceBookId || state.turn !== record.turn) {
    throw new Error("Libris Play: Session metadata mismatch");
  }
}

export interface PlaySessionStorage {
  listPlayDrafts(sourceBookId: string): Promise<PlayDraftRecord[]>;
  createPlayDraft(record: PlayDraftRecord): Promise<void>;
  listPlaySessions(sourceBookId: string): Promise<PlaySessionRecord[]>;
  getPlaySession(id: string): Promise<PlaySessionRecord | null>;
  createPlaySession(record: PlaySessionRecord): Promise<void>;
  /** Compare-and-swap; immutable scenario and role are never updated by a turn. */
  updatePlaySession(id: string, expectedTurn: number, saveJson: string, updatedAt: number): Promise<void>;
}

export interface PlaySqlDriver {
  select(sql: string, params: (string | number)[]): Promise<Record<string, unknown>[]>;
  execute(sql: string, params: (string | number)[]): Promise<number>;
}

function rowToSession(row: Record<string, unknown>): PlaySessionRecord {
  return { id: String(row.id), sourceBookId: String(row.source_book_id), role: String(row.role),
    scenarioJson: String(row.scenario_json), saveJson: String(row.save_json),
    turn: Number(row.turn), updatedAt: Number(row.updated_at) };
}

/** Shared SQL for file SQLite and browser sql.js. All mutations are one statement. */
export function playSessionStorage(driver: PlaySqlDriver): PlaySessionStorage {
  return {
    async listPlayDrafts(sourceBookId) {
      return (await driver.select("SELECT * FROM play_drafts WHERE source_book_id = $1 ORDER BY updated_at DESC", [sourceBookId])).map(row => ({
        id: String(row.id), sourceBookId: String(row.source_book_id), role: String(row.role),
        canonMode: String(row.canon_mode) as PlayDraftRecord["canonMode"], scenarioJson: String(row.scenario_json), updatedAt: Number(row.updated_at),
      }));
    },
    async createPlayDraft(record) {
      validatePlayDraftRecord(record);
      await driver.execute(`INSERT INTO play_drafts (id, source_book_id, role, canon_mode, scenario_json, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6)`, [record.id, record.sourceBookId, record.role, record.canonMode, record.scenarioJson, record.updatedAt]);
    },
    async listPlaySessions(sourceBookId) {
      return (await driver.select("SELECT * FROM play_sessions WHERE source_book_id = $1 ORDER BY updated_at DESC", [sourceBookId])).map(rowToSession);
    },
    async getPlaySession(id) {
      const rows = await driver.select("SELECT * FROM play_sessions WHERE id = $1", [id]);
      return rows[0] ? rowToSession(rows[0]) : null;
    },
    async createPlaySession(record) {
      validatePlaySessionRecord(record);
      await driver.execute(`INSERT INTO play_sessions (id, source_book_id, role, scenario_json, save_json, turn, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [record.id, record.sourceBookId, record.role, record.scenarioJson, record.saveJson, record.turn, record.updatedAt]);
    },
    async updatePlaySession(id, expectedTurn, saveJson, updatedAt) {
      if (!Number.isSafeInteger(expectedTurn) || expectedTurn < 0) throw new Error("Libris Play: Invalid turn");
      const changed = await driver.execute(`UPDATE play_sessions SET save_json = $1, turn = turn + 1, updated_at = $2
        WHERE id = $3 AND turn = $4`, [saveJson, updatedAt, id, expectedTurn]);
      if (changed !== 1) throw new Error("Libris Play: Session changed. Reload before continuing.");
    },
  };
}
