import { getPlayPlayerView, restorePlaySave, serializePlaySave, type PlayScenario, type PlayState } from "./play.js";
import { rollScenarioCheck } from "./playMechanics.js";

/** Only committed, replay-verified decisions. Never expose unchosen branches. */
export function getPlayJournal(scenario: PlayScenario, state: PlayState) {
  const verified = restorePlaySave(scenario, serializePlaySave(state));
  if (JSON.stringify(verified) !== JSON.stringify(state)) throw new Error("Libris Play: State does not match its action history");
  return verified.history.map((event, index) => ({
    turn: index + 1,
    action: scenario.scenes.find((scene) => scene.id === event.sceneId)!.actions.find((action) => action.id === event.actionId)!.label,
    check: event.roll === undefined ? null : { roll: event.roll, success: event.success },
  }));
}

/** Build evidence from the saved action log, not from freeform input/model claims.
 * No hidden facts, RNG state, future scenes or unchosen effects leave this boundary.
 */
export function getPlayTurnEvidence(scenario: PlayScenario, state: PlayState) {
  if (!state.turn) throw new Error("Libris Play: There is no completed turn to narrate");
  const save = serializePlaySave(state);
  const verified = restorePlaySave(scenario, save);
  if (JSON.stringify(verified) !== JSON.stringify(state)) throw new Error("Libris Play: State does not match its action history");
  const previousSave = JSON.parse(save);
  previousSave.actions.pop();
  const previous = restorePlaySave(scenario, JSON.stringify(previousSave));
  const before = getPlayPlayerView(scenario, previous);
  const after = getPlayPlayerView(scenario, verified);
  const event = verified.history[verified.history.length - 1];
  const action = scenario.scenes.find((scene) => scene.id === event.sceneId)!.actions.find((entry) => entry.id === event.actionId)!;
  const inventoryChanges = scenario.items.flatMap((item) => {
    const from = previous.inventory.find((entry) => entry.id === item.id)!.count;
    const to = verified.inventory.find((entry) => entry.id === item.id)!.count;
    return from === to ? [] : [{ name: item.name, before: from, after: to }];
  });
  const statChanges = scenario.stats.flatMap((stat) => {
    const from = previous.stats.find((entry) => entry.id === stat.id)!.value;
    const to = verified.stats.find((entry) => entry.id === stat.id)!.value;
    return from === to ? [] : [{ name: stat.name, before: from, after: to }];
  });
  function publicRoll() {
    const { randomState: _privateRandomState, ...details } = rollScenarioCheck(scenario, previous, action.check!);
    return details;
  }
  return {
    action: action.label,
    check: event.roll === undefined ? null : { roll: event.roll, success: event.success },
    checkDetails: action.check ? {
      statName: scenario.stats.find(stat => stat.id === action.check!.statId)!.name,
      ...publicRoll(),
    } : null,
    previousScene: before.scene.text,
    currentScene: after.scene.text,
    inventoryChanges, statChanges,
    currentInventory: after.inventory.map(({ name, count }) => ({ name, count })),
    currentStats: after.stats.map(({ name, value }) => ({ name, value })),
    questChanges: after.quests.filter((quest) => !before.quests.some((entry) => entry.id === quest.id && entry.status === quest.status))
      .map(({ title, status }) => ({ title, status })),
    discoveries: after.facts.filter((fact) => !before.facts.some((entry) => entry.id === fact.id && entry.text === fact.text))
      .map(({ text, remixed }) => ({ text, remixed })),
  };
}
