/** DEV-only visual fixture. Never opens or changes the user's library/AI settings. */
import { createRoot } from "react-dom/client";
import { createPlayGame, serializePlaySave, PLAY_SYSTEMS, systemStats, type PlaySystemId, type PlayScenario, type Book } from "@libris/core";
import type { LibrisDatabase, PlaySessionRecord } from "@libris/db";
import { PlayView } from "./components/PlayView";
import "@libris/ui/styles.css";
import "./fonts.css";
import "./app.css";
import "./ice-app.css";
import "./literary-concept.css";
import { applyUiChrome } from "./lib/uiChrome";

if (!import.meta.env.DEV) throw new Error("QA fixture is development-only");
const book: Book = { id: "play-qa-book", title: "Дом у тихой пристани", authors: ["Тестовая история"], format: "txt", importedAt: 0, updatedAt: 0 };
const scenario: PlayScenario = { id: "play-qa-scenario", version: "1", sourceBookId: book.id,
  facts: [{ id: "key", text: "Ключ от пристани спрятан под фонарём.", sourceChapterIndex: 0 }],
  items: [{ id: "key", name: "Медный ключ", initialCount: 0 }], stats: [{ id: "resolve", name: "Решимость", min: 0, max: 10, initial: 8 }],
  quests: [], initialDiscoveredFacts: [], startingSceneId: "porch", scenes: [
    { id: "porch", text: "Вечерний туман стелется над водой. Под навесом покачивается фонарь; его свет выхватывает из темноты мокрые доски. Где-то внизу поскрипывает лодка.\n\nДверь на пристань заперта. Вы останавливаетесь у порога и прислушиваетесь.", actions: [
      { id: "search", label: "Осмотреть фонарь", effects: [{ kind: "item", id: "key", delta: 1 }, { kind: "discover", factId: "key" }, { kind: "move", sceneId: "door" }] },
    ] },
    { id: "door", text: "Под основанием фонаря лежит медный ключ. Он холодит ладонь. Теперь можно открыть дверь и спуститься к лодке.", actions: [
      { id: "unlock", label: "Открыть дверь на пристань", requiresItems: [{ id: "key", count: 1 }], effects: [{ kind: "item", id: "key", delta: -1 }, { kind: "move", sceneId: "end" }] },
    ] },
    { id: "end", text: "Дверь поддаётся. Вы выходите к воде — и впервые за этот вечер видите огни другого берега. Путь открыт.", actions: [] },
  ] };
const checkSystem = new URLSearchParams(location.search).get("checkSystem");
const intentQa = new URLSearchParams(location.search).has("intentQa");
const slowCreation = new URLSearchParams(location.search).has("slowCreation");
if (checkSystem && Object.hasOwn(PLAY_SYSTEMS, checkSystem)) {
  scenario.rpgSystem = checkSystem as PlaySystemId;
  scenario.stats = systemStats(scenario.rpgSystem);
  scenario.scenes[0].actions[0].check = { statId: scenario.stats[0].id, difficulty: 10, success: [], failure: [] };
}
const state = createPlayGame(scenario, { gameId: "play-qa-session", canonMode: "canon", seed: 7 });
const initial: PlaySessionRecord = { id: state.gameId, sourceBookId: book.id, role: "Гость старого дома", scenarioJson: JSON.stringify(scenario), saveJson: serializePlaySave(state), turn: 0, updatedAt: 0 };
const key = (intentQa ? "libris.play.qa.intent-confirmation.v1" : "libris.play.qa.isolated.v1") + (checkSystem ? `.checks.${checkSystem}` : "");
const read = (): PlaySessionRecord => JSON.parse(localStorage.getItem(key) ?? JSON.stringify(initial));
const db = {
  listPlayDrafts: async () => JSON.parse(localStorage.getItem(key + ".drafts") ?? "[]"),
  createPlayDraft: async (record: { id: string }) => {
    const rows = JSON.parse(localStorage.getItem(key + ".drafts") ?? "[]");
    if (rows.some((row: { id: string }) => row.id === record.id)) throw new Error("Duplicate draft");
    localStorage.setItem(key + ".drafts", JSON.stringify([record, ...rows]));
  },
  listPlaySessions: async () => [read()], getPlaySession: async () => read(),
  getChapters: async () => [{ id: "play-qa-chapter", bookId: book.id, index: 0, title: "Пристань" }],
  getProgress: async () => null,
  listTimelineEvents: async () => [],
  listCanonFacts: async (_bookId: string, options?: { confirmedOnly?: boolean }) => {
    const rows = JSON.parse(localStorage.getItem(key + ".facts") ?? JSON.stringify(slowCreation ? [{ id: "key", bookId: book.id, text: "Ключ от пристани спрятан под фонарём.", chapterIndex: 0, confirmed: true, spoiler: false, createdAt: 0, updatedAt: 0 }] : []));
    return options?.confirmedOnly ? rows.filter((row: { confirmed: boolean }) => row.confirmed) : rows;
  },
  upsertCanonFact: async (fact: { id: string }) => {
    const rows = JSON.parse(localStorage.getItem(key + ".facts") ?? "[]").filter((row: { id: string }) => row.id !== fact.id);
    localStorage.setItem(key + ".facts", JSON.stringify([...rows, fact]));
  },
  createPlaySession: async (record: PlaySessionRecord) => { localStorage.setItem(key, JSON.stringify(record)); },
  updatePlaySession: async (_id: string, turn: number, saveJson: string, updatedAt: number) => {
    const previous = read();
    if (previous.turn !== turn) throw new Error("Stale turn");
    localStorage.setItem(key, JSON.stringify({ ...previous, saveJson, updatedAt, turn: turn + 1 }));
  },
} as unknown as LibrisDatabase;
document.documentElement.dataset.theme = "light";
applyUiChrome("classic");
createRoot(document.getElementById("root")!).render(<div style={{ height: "100vh" }}><PlayView db={db} books={[book]} locale="ru" onSettings={() => {}} onRead={() => {}}
  interpretIntent={async (_provider, scenario, state, input, _language, signal) => {
    if (input.includes("ждать")) await new Promise<void>((resolve, reject) => {
      const cancel = () => { clearTimeout(timer); reject(new DOMException("Cancelled", "AbortError")); };
      const timer = setTimeout(() => { signal?.removeEventListener("abort", cancel); resolve(); }, 30_000);
      if (signal?.aborted) cancel(); else signal?.addEventListener("abort", cancel, { once: true });
    });
    return { gameId: state.gameId, scenarioId: scenario.id, scenarioVersion: scenario.version,
      sceneId: state.sceneId, expectedTurn: state.turn, actionId: state.turn === 0 ? "search" : "unlock" };
  }}
  proposeDraft={async (_db, _bookId, options, signal) => {
    if (slowCreation) await new Promise<void>((resolve, reject) => {
      const cancel = () => { clearTimeout(timer); reject(new DOMException("Cancelled", "AbortError")); };
      const timer = setTimeout(() => { signal?.removeEventListener("abort", cancel); resolve(); }, 30_000);
      if (signal?.aborted) cancel(); else signal?.addEventListener("abort", cancel, { once: true });
    });
    return { status: "needs-content-review", role: options.role, canonMode: options.canonMode,
    reviewRequired: ["canon-fidelity", "player-knowledge", "playability"], scenario: {
      ...scenario, id: options.scenarioId, initialDiscoveredFacts: options.initialDiscoveredFacts,
      ...(options.character ? {
        rpgSystem: options.character.system,
        stats: options.character.stats,
        mechanics: options.character.mechanics,
        items: [...scenario.items, ...options.character.items],
      } : {}),
    } }; }}
 /></div>);
