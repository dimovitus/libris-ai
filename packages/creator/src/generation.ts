import type { BookDna, BookPlot, WorldBible } from "@libris/core";
import type { AiProvider } from "@libris/ai";
import { formatBookDnaForPrompt } from "./book-dna.js";
import { formatWorldBibleForPrompt } from "./world-bible.js";
import { formatChapterPlotForPrompt } from "./plot.js";
import { studioReadingContext } from "./context.js";
import { clip, parseJsonObject } from "./json.js";
import type { OutlineChapter } from "./outline.js";

export type CoAuthorLabel = "A" | "B" | "C";

export interface CoAuthorChoice {
  id: CoAuthorLabel;
  text: string;
}

export interface ChapterDraft {
  title: string;
  summary: string;
  /** Chosen co-author beat (once per chapter/scene). */
  coAuthorBeat?: string;
  prose: string;
}

export interface CoAuthorInput {
  title: string;
  premise: string;
  dna: BookDna;
  chapter: OutlineChapter;
  chapterIndex: number;
  priorDigest?: string;
  continuityNotes?: string;
  preferredLanguage?: string;
  worldBible?: WorldBible | null;
  bookPlot?: BookPlot | null;
}

export interface GenerateChapterInput extends CoAuthorInput {
  /** Required once-per-scene co-author choice text. */
  coAuthorBeat: string;
}

function fallbackChoices(chapter: OutlineChapter): CoAuthorChoice[] {
  const beat = clip(chapter.summary, 100);
  return [
    { id: "A", text: `Lean into the beat: ${beat}` },
    { id: "B", text: "Reveal a quiet cost the character hoped to avoid." },
    { id: "C", text: "A stranger (or ally) forces an irreversible choice." },
  ];
}

function fallbackProse(input: GenerateChapterInput): string {
  const beat = input.coAuthorBeat || input.chapter.summary;
  return [
    `${input.chapter.title}`,
    "",
    `The chapter opens on the pressure already in motion. ${clip(input.premise, 160)}`,
    "",
    `${beat}`,
    "",
    "By the end of the scene, something small has changed — enough that the next chapter cannot pretend otherwise.",
    "",
    "(Connect a Book AI provider in Settings for a full generated draft.)",
  ].join("\n");
}

/**
 * Co-Author A/B/C — once per scene/chapter (Wave 4).
 */
export async function proposeCoAuthorChoices(
  provider: AiProvider,
  input: CoAuthorInput,
): Promise<CoAuthorChoice[]> {
  const lang = input.preferredLanguage === "ru" ? "Russian" : "English";
  const systemPrompt = `You are a fiction co-author for Libris Book Studio.
Propose exactly three distinct next-beat options for ONE scene.
Return JSON only: {"choices":[{"id":"A","text":"…"},{"id":"B","text":"…"},{"id":"C","text":"…"}]}
Rules:
- Each text is 1–2 sentences in ${lang}.
- Options must diverge meaningfully (not paraphrases).
- Respect Book DNA, World Bible, Plot, and any continuity notes.
- Do not write the full chapter — only the beat fork.`;

  const world = formatWorldBibleForPrompt(input.worldBible);
  const plot = formatChapterPlotForPrompt(input.bookPlot, input.chapterIndex);

  const userContent = [
    `Book: ${input.title}`,
    `Premise: ${clip(input.premise, 500)}`,
    `Chapter ${input.chapterIndex + 1}: ${input.chapter.title}`,
    `Outline beat: ${input.chapter.summary}`,
    input.priorDigest ? `Prior so far:\n${clip(input.priorDigest, 2000)}` : "",
    input.continuityNotes ? `Canon/continuity:\n${clip(input.continuityNotes, 2000)}` : "",
    world,
    plot,
    "",
    "Book DNA:",
    formatBookDnaForPrompt(input.dna),
  ]
    .filter(Boolean)
    .join("\n");

  const res = await provider.chat({
    systemPrompt,
    messages: [{ role: "user", content: userContent }],
    context: studioReadingContext(input.title, input.preferredLanguage),
  });

  if (res.mocked) return fallbackChoices(input.chapter);

  try {
    const obj = parseJsonObject(res.content);
    const raw = Array.isArray(obj.choices) ? obj.choices : [];
    const labels: CoAuthorLabel[] = ["A", "B", "C"];
    const out: CoAuthorChoice[] = [];
    for (let i = 0; i < 3; i++) {
      const row = raw[i];
      const text =
        row && typeof row === "object"
          ? String((row as Record<string, unknown>).text ?? "").trim()
          : "";
      out.push({
        id: labels[i]!,
        text: clip(text || fallbackChoices(input.chapter)[i]!.text, 220),
      });
    }
    return out;
  } catch {
    return fallbackChoices(input.chapter);
  }
}

/**
 * Generate one chapter of prose after the co-author beat is chosen.
 */
export async function generateChapterProse(
  provider: AiProvider,
  input: GenerateChapterInput,
): Promise<string> {
  const lang = input.preferredLanguage === "ru" ? "Russian" : "English";
  const wordsPerChapter = Math.round(
    (input.dna.targetWords ?? 3500) / Math.max(1, input.dna.targetChapters ?? 3),
  );
  const target = Math.max(400, Math.min(1800, wordsPerChapter));

  const systemPrompt = `You are a fiction writer for Libris Book Studio.
Write ONE chapter of literary prose (not an outline).
Rules:
- Language: ${lang}.
- Roughly ${target} words.
- Follow Book DNA (tone, POV, genre).
- Honor World Bible places, factions, and locked rules.
- Honor Plot acts/scenes/beats for this chapter.
- Honor the chosen co-author beat and continuity notes.
- No meta commentary, no markdown headings except optional chapter title line.
- Do not spoil later outline chapters.`;

  const world = formatWorldBibleForPrompt(input.worldBible);
  const plot = formatChapterPlotForPrompt(input.bookPlot, input.chapterIndex);

  const userContent = [
    `Book: ${input.title}`,
    `Premise: ${clip(input.premise, 500)}`,
    `Chapter ${input.chapterIndex + 1}: ${input.chapter.title}`,
    `Outline: ${input.chapter.summary}`,
    `Chosen beat: ${clip(input.coAuthorBeat, 400)}`,
    input.priorDigest ? `Prior chapters (digest):\n${clip(input.priorDigest, 3500)}` : "",
    input.continuityNotes ? `Canon to respect:\n${clip(input.continuityNotes, 2500)}` : "",
    world,
    plot,
    "",
    "Book DNA:",
    formatBookDnaForPrompt(input.dna),
  ]
    .filter(Boolean)
    .join("\n");

  const res = await provider.chat({
    systemPrompt,
    messages: [{ role: "user", content: userContent }],
    context: studioReadingContext(input.title, input.preferredLanguage),
  });

  if (res.mocked) return fallbackProse(input);
  const prose = res.content.trim();
  if (prose.length < 80) return fallbackProse(input);
  return prose;
}
