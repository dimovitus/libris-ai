import {
  analyzePlayScenario, createPlayGame, parsePlayScenarioJson, performPlayAction, restorePlaySave, serializePlaySave,
  type PlayScenario, type PlayState,
} from "@libris/core";
import { applyPlayIntent, type PlayIntent, type PlayAdaptationDraft } from "@libris/ai";
import { validatePlayDraftRecord, type PlayDraftRecord, type PlaySessionRecord, type PlaySessionStorage } from "@libris/db";

export function restorePlayDraft(record: PlayDraftRecord): PlayAdaptationDraft {
  validatePlayDraftRecord(record);
  const scenario = parsePlayScenarioJson(record.scenarioJson);
  return { status: "needs-content-review", role: record.role, canonMode: record.canonMode, scenario,
    quality: analyzePlayScenario(scenario, record.canonMode),
    reviewRequired: ["canon-fidelity", "player-knowledge", "playability"] };
}

export async function savePlayDraft(storage: PlaySessionStorage, draft: PlayAdaptationDraft): Promise<PlayDraftRecord> {
  const record: PlayDraftRecord = { id: draft.scenario.id, sourceBookId: draft.scenario.sourceBookId,
    role: draft.role, canonMode: draft.canonMode, scenarioJson: JSON.stringify(draft.scenario), updatedAt: Date.now() };
  await storage.createPlayDraft(record);
  return record;
}

export interface ActivePlaySession {
  record: PlaySessionRecord;
  scenario: PlayScenario;
  state: PlayState;
}

export function restorePlaySession(record: PlaySessionRecord): ActivePlaySession {
  const scenario = parsePlayScenarioJson(record.scenarioJson);
  const state = restorePlaySave(scenario, record.saveJson);
  if (state.gameId !== record.id || state.sourceBookId !== record.sourceBookId || state.turn !== record.turn) {
    throw new Error("Libris Play: Session metadata does not match its saved game");
  }
  return { record, scenario, state };
}

/** Call only after the player reviews the draft. Publish to UI only after persistence. */
export async function startReviewedPlaySession(storage: PlaySessionStorage, draft: PlayAdaptationDraft): Promise<ActivePlaySession> {
  const scenarioJson = JSON.stringify(draft.scenario);
  const scenario = parsePlayScenarioJson(scenarioJson);
  if (analyzePlayScenario(scenario, draft.canonMode).status !== "passed") {
    throw new Error("Libris Play: Scenario has dead ends, unreachable scenes or an incomplete playability check. Generate a new draft.");
  }
  const id = crypto.randomUUID();
  const seed = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
  const state = createPlayGame(scenario, { gameId: id, canonMode: draft.canonMode, seed });
  const record: PlaySessionRecord = { id, sourceBookId: scenario.sourceBookId, role: draft.role,
    scenarioJson, saveJson: serializePlaySave(state), turn: 0, updatedAt: Date.now() };
  await storage.createPlaySession(record);
  return { record, scenario, state };
}

export async function commitPlaySessionAction(storage: PlaySessionStorage, session: ActivePlaySession, actionId: string): Promise<ActivePlaySession> {
  const state = performPlayAction(session.scenario, session.state, actionId, session.state.turn);
  return persistPlayTurn(storage, session, state);
}

/** Confirmation must still belong to the same game and saved turn. */
export async function commitPlaySessionIntent(storage: PlaySessionStorage, session: ActivePlaySession, intent: PlayIntent): Promise<ActivePlaySession> {
  const state = applyPlayIntent(session.scenario, session.state, intent);
  if (state === session.state) return session;
  return persistPlayTurn(storage, session, state);
}

async function persistPlayTurn(storage: PlaySessionStorage, session: ActivePlaySession, state: PlayState): Promise<ActivePlaySession> {
  const saveJson = serializePlaySave(state);
  const updatedAt = Date.now();
  await storage.updatePlaySession(session.record.id, session.state.turn, saveJson, updatedAt);
  return { scenario: session.scenario, state, record: { ...session.record, saveJson, turn: state.turn, updatedAt } };
}
