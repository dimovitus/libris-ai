import type { BookDna, BookPlot, WorldBible } from "@libris/core";
import type { AiProvider } from "@libris/ai";
import { formatBookDnaForPrompt } from "./book-dna.js";
import { formatWorldBibleForPrompt } from "./world-bible.js";
import { formatBookPlotForPrompt } from "./plot.js";
import { studioReadingContext } from "./context.js";
import { clip, parseJsonArray } from "./json.js";

export interface OutlineChapter {
  title: string;
  summary: string;
}

export interface GenerateOutlineInput {
  title: string;
  premise: string;
  dna: BookDna;
  preferredLanguage?: string;
  /** Optional continuity seed from an existing book. */
  continuityNotes?: string;
  /** Studio 4B World Bible constraints. */
  worldBible?: WorldBible | null;
  /** Studio 4C Plot (acts / scenes / beats). */
  bookPlot?: BookPlot | null;
}

function fallbackOutline(input: GenerateOutlineInput): OutlineChapter[] {
  const n = Math.max(2, Math.min(8, input.dna.targetChapters ?? 3));
  const premise = clip(input.premise || "A quiet beginning that grows into a choice.", 120);
  const chapters: OutlineChapter[] = [];
  for (let i = 0; i < n; i++) {
    if (i === 0) {
      chapters.push({
        title: "Arrival",
        summary: `Introduce the world and stakes. Premise: ${premise}`,
      });
    } else if (i === n - 1) {
      chapters.push({
        title: "Reckoning",
        summary: `Bring the story to a ${input.dna.ending ?? "bittersweet"} close.`,
      });
    } else {
      chapters.push({
        title: `Turn ${i}`,
        summary: `Escalate conflict and deepen character pressure.`,
      });
    }
  }
  return chapters;
}

function normalizeChapter(raw: unknown): OutlineChapter | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const title = String(o.title ?? "").trim();
  const summary = String(o.summary ?? o.beat ?? "").trim();
  if (!title) return null;
  return {
    title: clip(title, 80),
    summary: clip(summary || "Scene advances the story.", 280),
  };
}

/**
 * Outline → chapter list for short story / novella (Wave 4).
 * Never one-shot the whole book — this is the structure pass only.
 */
export async function generateOutline(
  provider: AiProvider,
  input: GenerateOutlineInput,
): Promise<OutlineChapter[]> {
  const chaptersWanted = Math.max(2, Math.min(8, input.dna.targetChapters ?? 3));
  const lang = input.preferredLanguage === "ru" ? "Russian" : "English";
  const continuity = input.continuityNotes?.trim()
    ? `\nContinuity seed (respect these):\n${clip(input.continuityNotes, 2500)}`
    : "";
  const world = formatWorldBibleForPrompt(input.worldBible);
  const worldBlock = world ? `\n${world}` : "";
  const plot = formatBookPlotForPrompt(input.bookPlot);
  const plotBlock = plot ? `\n${plot}` : "";

  const systemPrompt = `You are a fiction outline editor for Libris Book Studio.
Return JSON only: {"chapters":[{"title":"…","summary":"…"}]}
Rules:
- Exactly ${chaptersWanted} chapters for a ${input.dna.targetWords ?? 3500}-word target.
- Short story / novella scope — no epic multi-arc novel.
- Summaries are 1–2 sentences (beats), not full prose.
- Titles and summaries in ${lang}.
- Honor Book DNA (genre, tone, ending).
- Honor World Bible places, factions, and hard rules when present.
- Honor Plot acts/scenes/beats when present — chapter summaries should reflect mapped scenes.`;

  const userContent = [
    `Title: ${input.title || "Untitled"}`,
    `Premise: ${clip(input.premise, 800)}`,
    "",
    "Book DNA:",
    formatBookDnaForPrompt(input.dna),
    worldBlock,
    plotBlock,
    continuity,
  ].join("\n");

  const res = await provider.chat({
    systemPrompt,
    messages: [{ role: "user", content: userContent }],
    context: studioReadingContext(input.title, input.preferredLanguage),
  });

  if (res.mocked) return fallbackOutline(input);

  try {
    const rows = parseJsonArray(res.content, "chapters");
    const chapters = rows
      .map(normalizeChapter)
      .filter((c): c is OutlineChapter => c != null)
      .slice(0, chaptersWanted);
    while (chapters.length < chaptersWanted) {
      const fb = fallbackOutline(input);
      chapters.push(fb[chapters.length] ?? { title: `Chapter ${chapters.length + 1}`, summary: "Continue." });
    }
    return chapters.slice(0, chaptersWanted);
  } catch {
    return fallbackOutline(input);
  }
}
