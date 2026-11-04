import type { ReadingContext, SpoilerMode } from "@libris/core";
import { buildReadingContext, spoilerBoundChapterIndex } from "./context.js";
import type { AiProvider } from "./types.js";

export interface CanonFactProposal {
  text: string;
  /** 0-based chapter where the fact is established. */
  chapterIndex: number;
  spoiler: boolean;
}

export interface TimelineEventProposal {
  summary: string;
  chapterIndex: number;
}

export interface ExtractCanonInput {
  bookId: string;
  bookTitle: string;
  authors?: string[];
  chapterOutline: string[];
  corpus: string;
  spoilerMode: SpoilerMode;
  chapterIndex: number;
  chapterCount: number;
  preferredLanguage?: string;
  /** Existing cast names to ground facts (optional). */
  knownCastNames?: string[];
}

export interface ExtractCanonResult {
  facts: CanonFactProposal[];
  events: TimelineEventProposal[];
}

function clip(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1).trim()}…`;
}

function parseJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1] : trimmed).trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("AI did not return a JSON object for Canon/Timeline");
  }
  const parsed = JSON.parse(body.slice(start, end + 1)) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("AI Canon payload is not an object");
  }
  return parsed as Record<string, unknown>;
}

function normalizeFact(raw: unknown, maxChapter: number): CanonFactProposal | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const text = String(o.text ?? "").trim();
  if (!text || text.length < 4) return null;
  let chapterIndex = Number(o.chapterIndex);
  if (!Number.isFinite(chapterIndex) || chapterIndex < 0) chapterIndex = 0;
  chapterIndex = Math.min(Math.floor(chapterIndex), Math.max(0, maxChapter));
  const spoiler = Boolean(o.spoiler);
  return { text: clip(text, 400), chapterIndex, spoiler };
}

function normalizeEvent(raw: unknown, maxChapter: number): TimelineEventProposal | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const summary = String(o.summary ?? "").trim();
  if (!summary || summary.length < 4) return null;
  let chapterIndex = Number(o.chapterIndex);
  if (!Number.isFinite(chapterIndex) || chapterIndex < 0) chapterIndex = 0;
  chapterIndex = Math.min(Math.floor(chapterIndex), Math.max(0, maxChapter));
  return { summary: clip(summary, 280), chapterIndex };
}

/**
 * AI-assisted thin Canon + Timeline extraction within the spoiler shield.
 * Caller confirms & persists. Not a full knowledge graph.
 */
export async function extractCanonAndTimeline(
  provider: AiProvider,
  input: ExtractCanonInput,
): Promise<ExtractCanonResult> {
  const chapterCount = Math.max(1, input.chapterCount);
  const context = buildReadingContext({
    bookId: input.bookId,
    bookTitle: input.bookTitle,
    authors: input.authors,
    chapterId: "canon-extract",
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
  const castHint =
    input.knownCastNames && input.knownCastNames.length
      ? `Known cast: ${input.knownCastNames.slice(0, 24).join(", ")}.`
      : "Known cast: (none confirmed).";

  const systemPrompt = `You extract a THIN book canon and timeline for a reading app.
Rules:
- Use ONLY the provided text / outline. Never invent later-plot material.
- Only include what is established by chapter ${bound + 1}.
- Keep it sparse: durable facts and chapter beats — not a knowledge graph.
- Output a JSON object only — no markdown prose outside the object.
- Shape: {"facts":[...],"events":[...]}
- facts item: {"text":"…","chapterIndex":0,"spoiler":false}
  - chapterIndex is 0-based (chapter 1 → 0), must be ≤ ${bound}.
  - spoiler:true for secrets / reveals the reader might not want in Safe mode.
- events item: {"summary":"…","chapterIndex":0}
  - One short beat per notable plot step, ordered by story time.
- At most 16 facts and 16 events.
- Write fact/event text in ${
    input.preferredLanguage === "ru"
      ? "Russian"
      : input.preferredLanguage === "en"
        ? "English"
        : "the book’s language when clear, else English"
  }.`;

  const outline =
    input.chapterOutline.length > 0
      ? input.chapterOutline
          .slice(0, bound + 1)
          .map((t, i) => `${i + 1}. ${t}`)
          .join("\n")
      : "(none)";

  const userPrompt = `Book: “${input.bookTitle}”
Spoiler shield: through chapter ${bound + 1} / ${chapterCount}.
${castHint}

Chapter outline so far:
${outline}

Text absorbed so far:
"""
${clip(input.corpus, 14_000) || "(thin corpus — use outline carefully)"}
"""

Return JSON {"facts":[...],"events":[...]}.`;

  const res = await provider.chat({
    context,
    systemPrompt,
    messages: [{ role: "user", content: userPrompt }],
  });

  const obj = parseJsonObject(res.content);
  const factsRaw = Array.isArray(obj.facts) ? obj.facts : [];
  const eventsRaw = Array.isArray(obj.events) ? obj.events : [];

  const facts: CanonFactProposal[] = [];
  const seenFacts = new Set<string>();
  for (const item of factsRaw) {
    const p = normalizeFact(item, bound);
    if (!p) continue;
    const key = p.text.toLowerCase();
    if (seenFacts.has(key)) continue;
    seenFacts.add(key);
    facts.push(p);
    if (facts.length >= 16) break;
  }

  const events: TimelineEventProposal[] = [];
  const seenEvents = new Set<string>();
  for (const item of eventsRaw) {
    const p = normalizeEvent(item, bound);
    if (!p) continue;
    const key = `${p.chapterIndex}:${p.summary.toLowerCase()}`;
    if (seenEvents.has(key)) continue;
    seenEvents.add(key);
    events.push(p);
    if (events.length >= 16) break;
  }

  events.sort((a, b) => a.chapterIndex - b.chapterIndex);
  return { facts, events };
}

/** Format Canon facts for system prompt injection. */
export function formatKnownCanon(
  facts: NonNullable<ReadingContext["knownCanon"]> | undefined,
): string {
  if (!facts?.length) return "";
  return facts
    .map((f) => {
      const tag = f.spoiler ? " [secret]" : "";
      return `- (ch ${f.chapterIndex + 1})${tag} ${f.text}`;
    })
    .join("\n");
}

/** Format timeline beats for system prompt injection. */
export function formatKnownTimeline(
  events: NonNullable<ReadingContext["knownTimeline"]> | undefined,
): string {
  if (!events?.length) return "";
  return events.map((e) => `- Ch ${e.chapterIndex + 1}: ${e.summary}`).join("\n");
}
