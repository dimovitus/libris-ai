import { buildPlayBookKnowledge } from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import {
  createProviderFromSettings, loadAiSettings, proposePlayAdaptation,
  type PlayAdaptationDraft, type PlayAdaptationInput,
} from "@libris/ai";

export interface PlayBookDraftOptions extends Omit<PlayAdaptationInput, "knowledge"> {
  /** Explicit bounded selection; do not silently truncate the book's canon. */
  sourceFactIds: string[];
}

/** Preparation is read-only. The caller reviews the draft before starting a game.
 * Uses the configured local/cloud provider; never selects a separate Play backend.
 */
export async function proposePlayFromBook(db: LibrisDatabase, sourceBookId: string,
  options: PlayBookDraftOptions, signal?: AbortSignal,
): Promise<PlayAdaptationDraft> {
  const request = structuredClone(options);
  signal?.throwIfAborted();
  if (!await db.getBook(sourceBookId)) throw new Error("Libris Play: Source book no longer exists");
  const selected = new Set(request.sourceFactIds);
  if (!selected.size || selected.size !== request.sourceFactIds.length || selected.size > 200) {
    throw new Error("Libris Play: Select 1–200 unique confirmed canon facts");
  }
  // Sequential SQLite reads follow the desktop's connection-pool constraints.
  const facts = (await db.listCanonFacts(sourceBookId, { confirmedOnly: true }))
    .filter((fact) => selected.has(fact.id) && fact.confirmed);
  if (facts.length !== selected.size) throw new Error("Libris Play: Selected canon facts are missing or unconfirmed");
  const characters = await db.listCharacters(sourceBookId, { confirmedOnly: true });
  const timeline = await db.listTimelineEvents(sourceBookId, { confirmedOnly: true });
  const world = await db.getWorldBible(sourceBookId);
  const knowledge = buildPlayBookKnowledge({ sourceBookId, facts, characters, timeline, world: world ?? undefined });
  signal?.throwIfAborted();
  return proposePlayAdaptation(createProviderFromSettings(loadAiSettings()), { ...request, knowledge }, signal);
}
