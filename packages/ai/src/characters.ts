import type { ReadingContext, SpoilerMode } from "@libris/core";
import { buildReadingContext, spoilerBoundChapterIndex } from "./context.js";
import type { AiProvider } from "./types.js";

export interface CharacterExtractProposal {
  name: string;
  aliases: string[];
  /** 0-based chapter index of first appearance within the spoiler-safe range. */
  firstSeenChapter: number;
}

export interface ExtractCharactersInput {
  bookId: string;
  bookTitle: string;
  authors?: string[];
  chapterOutline: string[];
  /** Condensed text already “read” (within spoiler bound). */
  corpus: string;
  spoilerMode: SpoilerMode;
  /** Current reader chapter index (0-based). */
  chapterIndex: number;
  chapterCount: number;
  preferredLanguage?: string;
}

export interface CharacterDossierInput {
  bookTitle: string;
  characterName: string;
  aliases: string[];
  firstSeenChapter: number;
  chapterOutline: string[];
  corpus: string;
  spoilerMode: SpoilerMode;
  chapterIndex: number;
  chapterCount: number;
  preferredLanguage?: string;
  existingSummary?: string;
}

function languageLabel(preferredLanguage?: string): string {
  if (preferredLanguage === "ru") return "Russian";
  if (preferredLanguage === "en") return "English";
  return "the same language as the book material when clear, else English";
}

function clip(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1).trim()}…`;
}

function parseJsonArray(raw: string): unknown[] {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1] : trimmed).trim();
  const start = body.indexOf("[");
  const end = body.lastIndexOf("]");
  if (start < 0 || end <= start) {
    throw new Error("AI did not return a JSON array of characters");
  }
  const parsed = JSON.parse(body.slice(start, end + 1)) as unknown;
  if (!Array.isArray(parsed)) throw new Error("AI character payload is not an array");
  return parsed;
}

function normalizeProposal(raw: unknown, maxChapter: number): CharacterExtractProposal | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const name = String(o.name ?? "").trim();
  if (!name || name.length < 2) return null;
  let aliases: string[] = [];
  if (Array.isArray(o.aliases)) {
    aliases = o.aliases.map((a) => String(a).trim()).filter((a) => a && a !== name);
  }
  let firstSeenChapter = Number(o.firstSeenChapter);
  if (!Number.isFinite(firstSeenChapter) || firstSeenChapter < 0) firstSeenChapter = 0;
  firstSeenChapter = Math.min(Math.floor(firstSeenChapter), Math.max(0, maxChapter));
  return { name, aliases: [...new Set(aliases)].slice(0, 8), firstSeenChapter };
}

/** AI-assisted cast extraction within the spoiler shield. Caller confirms & persists. */
export async function extractCharacters(
  provider: AiProvider,
  input: ExtractCharactersInput,
): Promise<CharacterExtractProposal[]> {
  const chapterCount = Math.max(1, input.chapterCount);
  const context = buildReadingContext({
    bookId: input.bookId,
    bookTitle: input.bookTitle,
    authors: input.authors,
    chapterId: "cast-extract",
    chapterIndex: input.chapterIndex,
    chapterTitle: input.chapterOutline[input.chapterIndex] ?? "Current",
    chapterCount,
    percent: Math.round(((input.chapterIndex + 1) / chapterCount) * 100),
    paragraphs: [],
    spoilerMode: input.spoilerMode,
    preferredLanguage: input.preferredLanguage,
    chapterOutline: input.chapterOutline,
    priorDigest: clip(input.corpus, 12_000),
  });
  const bound = spoilerBoundChapterIndex(context);

  const systemPrompt = `You extract named characters from a book for a reading app.
Rules:
- Use ONLY the provided text / outline. Never invent later-plot characters.
- Only include people or named beings already introduced by chapter ${bound + 1}.
- Prefer major / recurring figures over fleeting crowd names.
- Output a JSON array only — no markdown prose outside the array.
- Each item: {"name":"…","aliases":["…"],"firstSeenChapter":0}
- firstSeenChapter is 0-based (chapter 1 → 0). Must be ≤ ${bound}.
- aliases: nicknames / last names / other spellings that appear in the text.
- Write names as in the book. Reply language for names stays as in the source.
- At most 24 characters.`;

  const outline =
    input.chapterOutline.length > 0
      ? input.chapterOutline
          .slice(0, bound + 1)
          .map((t, i) => `${i + 1}. ${t}`)
          .join("\n")
      : "(none)";

  const userPrompt = `Book: “${input.bookTitle}”
Spoiler shield: through chapter ${bound + 1} / ${chapterCount}.

Chapter outline so far:
${outline}

Text absorbed so far:
"""
${clip(input.corpus, 14_000) || "(thin corpus — use outline + any names you can justify)"}
"""

Return JSON array of characters.`;

  const res = await provider.chat({
    context,
    systemPrompt,
    messages: [{ role: "user", content: userPrompt }],
  });

  const items = parseJsonArray(res.content);
  const out: CharacterExtractProposal[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const p = normalizeProposal(item, bound);
    if (!p) continue;
    const key = p.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

/** Spoiler-safe dossier: “what we know so far” about one character. */
export async function generateCharacterDossier(
  provider: AiProvider,
  input: CharacterDossierInput,
): Promise<string> {
  const chapterCount = Math.max(1, input.chapterCount);
  const context = buildReadingContext({
    bookId: "dossier",
    bookTitle: input.bookTitle,
    chapterId: "dossier",
    chapterIndex: input.chapterIndex,
    chapterTitle: input.chapterOutline[input.chapterIndex] ?? "Current",
    chapterCount,
    percent: Math.round(((input.chapterIndex + 1) / chapterCount) * 100),
    paragraphs: [],
    spoilerMode: input.spoilerMode,
    preferredLanguage: input.preferredLanguage,
    chapterOutline: input.chapterOutline,
    priorDigest: clip(input.corpus, 12_000),
  });
  const bound = spoilerBoundChapterIndex(context);
  const aliases =
    input.aliases.length > 0 ? input.aliases.join(", ") : "(none listed)";

  const systemPrompt = `You write a short spoiler-safe character dossier for a reading companion.
Voice: warm, precise, literary — like a sharp friend who read the same pages.
Rules:
- Write in ${languageLabel(input.preferredLanguage)}.
- Only use facts supported by the provided text through chapter ${bound + 1}.
- Never spoil later chapters.
- 2–5 short paragraphs (or tight bullets). No title line. No “As an AI”.
- Cover: who they are so far, role in the story, relationships hinted, open questions.`;

  const userPrompt = `Character: ${input.characterName}
Aliases: ${aliases}
First seen: chapter ${input.firstSeenChapter + 1}
${input.existingSummary ? `Prior note:\n${input.existingSummary}\n` : ""}
Book: “${input.bookTitle}”

Outline so far:
${input.chapterOutline
  .slice(0, bound + 1)
  .map((t, i) => `${i + 1}. ${t}`)
  .join("\n") || "(none)"}

Text absorbed so far:
"""
${clip(input.corpus, 14_000)}
"""

Write what we know about this character so far.`;

  const res = await provider.chat({
    context,
    systemPrompt,
    messages: [{ role: "user", content: userPrompt }],
  });
  const text = res.content.trim();
  if (!text) throw new Error("Empty dossier from AI");
  return text;
}

/** Format cast for system prompt injection (Context Engine lite). */
export function formatKnownCast(
  cast: NonNullable<ReadingContext["knownCast"]> | undefined,
): string {
  if (!cast?.length) return "";
  return cast
    .map((c) => {
      const aliases = c.aliases?.length ? ` (also: ${c.aliases.join(", ")})` : "";
      return `- ${c.name}${aliases}`;
    })
    .join("\n");
}
