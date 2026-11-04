import { createPlayGame, previewPlayActionOutcomes, type PlayScenario, type PlayState } from "./play.js";

export interface PlayScenarioAnalysis {
  status: "passed" | "failed" | "incomplete";
  complete: boolean;
  exploredStates: number;
  reachableEndingIds: string[];
  /** Only conclusive when complete=true. */
  unreachableSceneIds: string[];
  problems: { sceneId: string; reason: "no-actions" | "no-ending-path"; actionPath: string[] }[];
}

/** Exact logical-state key for text ruleset v1. RNG is deliberately abstracted to
 * both feasible outcomes; only once-actions depend on history, not its full order.
 */
function stateKey(scenario: PlayScenario, state: PlayState): string {
  const usedOnce = scenario.scenes.flatMap((scene) => scene.actions
    .filter((action) => action.once && state.history.some((event) => event.sceneId === scene.id && event.actionId === action.id))
    .map((action) => [scene.id, action.id]));
  const branches = new Map<string, string>();
  state.branchHistory.forEach((entry) => branches.set(entry.factId, entry.replacement));
  return JSON.stringify([state.sceneId, state.inventory, state.stats, state.quests,
    [...state.discoveredFacts].sort(), [...branches].sort(([a], [b]) => a.localeCompare(b)), usedOnce]);
}

/** Bounded exhaustive analysis of resources, knowledge gates, once-actions and quests.
 * Checks treat each feasible roll outcome as possible, independent of the seed.
 * This is mechanical validation, not semantic/spoiler validation of prose.
 */
export function analyzePlayScenario(scenario: PlayScenario, canonMode: "canon" | "remix",
  limits: { maxStates?: number; maxDepth?: number } = {},
): PlayScenarioAnalysis {
  const maxStates = limits.maxStates ?? 2000;
  const maxDepth = limits.maxDepth ?? 80;
  if (!Number.isSafeInteger(maxStates) || maxStates < 1 || maxStates > 5000 ||
      !Number.isSafeInteger(maxDepth) || maxDepth < 1 || maxDepth > 100) throw new Error("Libris Play: Invalid analysis limits");
  const initial = createPlayGame(scenario, { gameId: "analysis", canonMode, seed: 1 });
  const nodes = [{ state: initial, parents: [] as number[], depth: 0 }];
  const seen = new Map([[stateKey(scenario, initial), 0]]);
  const endings = new Set<string>();
  const reachableScenes = new Set<string>();
  const terminalNodes: number[] = [];
  const stalled: number[] = [];
  let complete = true;
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index];
    const scene = scenario.scenes.find((entry) => entry.id === node.state.sceneId)!;
    reachableScenes.add(scene.id);
    if (!scene.actions.length) { endings.add(scene.id); terminalNodes.push(index); continue; }
    let hasOutcome = false;
    for (const action of scene.actions) {
      let outcomes: PlayState[];
      try { outcomes = previewPlayActionOutcomes(scenario, node.state, action.id); }
      catch { continue; }
      for (const state of outcomes) {
        hasOutcome = true;
        const key = stateKey(scenario, state);
        const existing = seen.get(key);
        if (existing !== undefined) { nodes[existing].parents.push(index); continue; }
        if (nodes.length >= maxStates || node.depth >= maxDepth) { complete = false; continue; }
        seen.set(key, nodes.length);
        nodes.push({ state, parents: [index], depth: node.depth + 1 });
      }
    }
    if (!hasOutcome) stalled.push(index);
  }
  const canEnd = new Set(terminalNodes);
  const reverseQueue = [...terminalNodes];
  for (let index = 0; index < reverseQueue.length; index++) {
    for (const parent of nodes[reverseQueue[index]].parents) {
      if (!canEnd.has(parent)) { canEnd.add(parent); reverseQueue.push(parent); }
    }
  }
  const problems: PlayScenarioAnalysis["problems"] = [];
  const reported = new Set<string>();
  const addProblem = (index: number, reason: "no-actions" | "no-ending-path") => {
    const state = nodes[index].state;
    const key = `${state.sceneId}:${reason}`;
    if (reported.has(key) || problems.length >= 20) return;
    reported.add(key);
    problems.push({ sceneId: state.sceneId, reason, actionPath: state.history.map((entry) => entry.actionId) });
  };
  stalled.forEach((index) => addProblem(index, "no-actions"));
  if (complete) nodes.forEach((_, index) => { if (!canEnd.has(index)) addProblem(index, "no-ending-path"); });
  const unreachableSceneIds = complete ? scenario.scenes.filter((scene) => !reachableScenes.has(scene.id)).map((scene) => scene.id) : [];
  return {
    status: problems.length || (complete && (!endings.size || unreachableSceneIds.length)) ? "failed" : complete ? "passed" : "incomplete",
    complete, exploredStates: nodes.length, reachableEndingIds: [...endings], unreachableSceneIds, problems,
  };
}
