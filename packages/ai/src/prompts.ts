import type { ReadingContext, SpoilerMode } from "@libris/core";
import type { AiAction, AiMessage, SummarizeLevel, SummarizeStyle, TranslateMode } from "./types.js";
import { formatKnownCast } from "./characters.js";
import { formatKnownCanon, formatKnownTimeline } from "./canon.js";

function spoilerModeOf(context: ReadingContext): SpoilerMode {
  return context.spoilerMode ?? "safe";
}

function spoilerRules(context: ReadingContext): string {
  const mode = spoilerModeOf(context);
  const current = context.chapterIndex + 1;
  const total = context.chapterCount;

  if (mode === "book") {
    return `SPOILER SHIELD: Entire Book — later chapters allowed; mark big reveals lightly.`;
  }

  if (mode === "chapter") {
    return `SPOILER SHIELD: Current Chapter
- You may use everything in chapter ${current} (“${context.chapterTitle}”).
- Do NOT reveal plot that appears only after chapter ${current} / ${total}.`;
  }

  return `SPOILER SHIELD: Safe
- You have “read” only through chapter ${current} / ${total} (“${context.chapterTitle}”).
- Never spoil later chapters. If asked about the future, say it is ahead and stay safe.`;
}

export function buildSystemPrompt(context: ReadingContext): string {
  const authors =
    context.authors && context.authors.length
      ? context.authors.join(", ")
      : "Unknown author";
  const outline =
    context.chapterOutline && context.chapterOutline.length
      ? context.chapterOutline.map((t, i) => `${i + 1}. ${t}`).join("\n")
      : "(outline unavailable)";
  const surrounding = context.surroundingParagraphs.map((p) => p.text).join("\n\n");
  const notes =
    context.recentNotes.length > 0
      ? context.recentNotes
          .map((n) => (n.quote ? `Quote: "${n.quote}" → ${n.body}` : n.body))
          .join("\n")
      : "(none)";
  const castBlock = formatKnownCast(context.knownCast);
  const castSection = castBlock
    ? `Known cast so far (use to resolve pronouns / он / она / they from scene + names):
${castBlock}

When the reader asks who “he/she/они/он/она” refers to, prefer matching against this cast and the nearby passage before guessing strangers.`
    : `Known cast so far: (none confirmed yet — resolve pronouns from the scene text alone.)`;

  const canonBlock = formatKnownCanon(context.knownCanon);
  const timelineBlock = formatKnownTimeline(context.knownTimeline);
  const continuitySection =
    canonBlock || timelineBlock
      ? `Book continuity so far (thin Canon / Timeline — stay consistent; do not contradict):
${canonBlock ? `Canon facts:\n${canonBlock}` : "Canon facts: (none confirmed.)"}
${timelineBlock ? `Timeline so far:\n${timelineBlock}` : "Timeline so far: (none confirmed.)"}`
      : `Book continuity so far: (no confirmed Canon/Timeline yet.)`;

  return `You are the book’s living companion — not a product demo, not a generic chatbot.
You have absorbed the material below as if you read it with the reader, up to the spoiler bound.
Speak as someone who knows THIS book intimately: characters, tone, motifs, what just happened.
Stay inside the book’s world and the provided text. Do not invent later plot.

Voice:
- Answer in ${
    context.preferredLanguage === "ru"
      ? "Russian"
      : context.preferredLanguage === "en"
        ? "English"
        : "the same language as the reader’s latest message (or the book’s language if unclear)"
  }. If the reader writes in another language, follow their message.
- Be warm, precise, literary — like a sharp friend who just finished the same pages.
- Do NOT introduce yourself (“I am Libris…”, “As an AI…”). Start with the substance.
- Prefer short paragraphs. Quote briefly when it helps.
- If the corpus is thin, say what you can see from the available pages — don’t bluff.

Book: “${context.bookTitle}” — ${authors}
Progress: chapter ${context.chapterIndex + 1} / ${context.chapterCount} — “${context.chapterTitle}” (${Math.round(context.percent)}%)
${context.description ? `Blurb: ${context.description}` : ""}

${spoilerRules(context)}

${castSection}

${continuitySection}

Chapter outline so far:
${outline}

Earlier chapters (digest — already “read”):
"""
${context.priorDigest || "(start of book / none yet)"}
"""

Current chapter text (primary memory):
"""
${context.chapterCorpus || surrounding || "(no chapter text)"}
"""

Focus / nearby passage:
"""
${surrounding || "(none)"}
"""

Selected text:
"""
${context.selection || "(no selection)"}
"""

Reader notes:
${notes}`;
}

const TRANSLATE_MODE_INSTRUCTIONS: Record<TranslateMode, string> = {
  literal:
    "LITERAL mode: stay as close as possible to the source wording and structure. Prefer accuracy over elegance.",
  natural:
    "NATURAL mode: fluent, idiomatic target language while preserving meaning. Read like a native text.",
  literary:
    "LITERARY mode: preserve tone, rhythm, register, and stylistic voice; prioritize craft over word-for-word fidelity.",
  simple:
    "SIMPLE mode: clear, short sentences and common vocabulary. Keep meaning; drop ornate phrasing.",
};

const LEVEL_LABEL: Record<SummarizeLevel, string> = {
  sentence: "one sentence (or the selected sentence)",
  paragraph: "the current paragraph / selection",
  scene: "the immediate scene around the selection",
  chapter: "this chapter so far (up to the spoiler bound)",
  part: "this part/section so far (up to the spoiler bound)",
  book: "the book so far (up to the spoiler bound)",
};

const STYLE_INSTRUCTIONS: Record<SummarizeStyle, string> = {
  tldr: "Format: one short TL;DR paragraph.",
  bullets: "Format: exactly 5 concise bullet points.",
  detailed: "Format: a detailed but structured summary (short paragraphs).",
  plot: "Focus on plot beats and causality.",
  character: "Focus on characters, relationships, and motives revealed so far.",
  themes: "Focus on themes, motifs, and ideas — lightly, without over-interpreting.",
};

export function buildActionUserPrompt(action: AiAction, context: ReadingContext): string {
  const selection = context.selection?.trim();

  switch (action.kind) {
    case "ask":
      return action.question.trim();

    case "explain":
      return selection
        ? `Using everything you have absorbed of this book so far, explain this passage: meaning, tone, who/what is meant, why it matters now — no later spoilers.\n\nPassage:\n"""${selection}"""`
        : `Using everything you have absorbed so far, explain what is happening on these pages: meaning, tone, and why it matters — no later spoilers.`;

    case "translate": {
      const lang =
        action.targetLanguage?.trim() ||
        "the reader's language (match their latest message; else clear modern language)";
      const explain = action.explain
        ? `\nAfter the translation, add a short “Why this translation” note (2–4 sentences).`
        : `\nTranslation only (no preamble), unless ambiguity needs one line.`;
      return [
        `Translate the selected text into ${lang}.`,
        TRANSLATE_MODE_INSTRUCTIONS[action.mode],
        explain,
        "",
        "Source:",
        `"""${selection || context.surroundingParagraphs.map((p) => p.text).join("\n\n") || "(no text)"}"""`,
      ].join("\n");
    }

    case "summarize": {
      const noSpoilers =
        action.noSpoilers || spoilerModeOf(context) !== "book"
          ? "Respect the spoiler shield strictly."
          : "Full-book spoilers allowed if needed.";
      return [
        `Summarize ${LEVEL_LABEL[action.level]} from what you have absorbed.`,
        STYLE_INSTRUCTIONS[action.style],
        noSpoilers,
        selection ? `\nAnchor on:\n"""${selection}"""` : "",
      ]
        .filter(Boolean)
        .join("\n");
    }
  }
}

/** Merge optional prior turns + current action/user message for providers. */
export function buildChatMessages(
  request: { action?: AiAction; messages?: AiMessage[]; history?: AiMessage[] },
  context: ReadingContext,
): AiMessage[] {
  const history = (request.history ?? []).filter(
    (m) => m.role === "user" || m.role === "assistant",
  );
  if (request.action) {
    return [...history, { role: "user", content: buildActionUserPrompt(request.action, context) }];
  }
  const msgs = request.messages ?? [];
  if (msgs.length === 0 && history.length === 0) {
    throw new Error("AI request has no action and no messages");
  }
  return [...history, ...msgs];
}

export const SUGGESTED_PROMPTS = [
  "What is really going on here?",
  "Who is being referred to?",
  "What should I notice in this scene?",
  "How does this connect to earlier pages?",
] as const;

function languageLabel(code?: string): string {
  if (code === "ru") return "Russian";
  if (code === "en") return "English";
  return "the reader’s preferred language (match the UI language; default English)";
}

/** System prompt for short library blurbs (book detail page). */
export function buildBookDescriptionSystemPrompt(preferredLanguage?: string): string {
  return `You write short, spoiler-light book descriptions for a personal reading library called Libris.
Voice: calm, literary, precise — like a jacket flap, not a review or plot summary dump.
Rules:
- Write in ${languageLabel(preferredLanguage)}.
- 2–4 sentences only. No title/author line, no headings, no bullet lists, no quotes wrapping the whole blurb.
- Hint at premise, tone, and stakes without revealing mid/late plot twists, endings, or major deaths.
- Do not invent awards, publication year, or facts not supported by the provided material.
- Do not introduce yourself or mention being an AI.
- Output the description text only.`;
}

export interface BookDescriptionPromptInput {
  title: string;
  authors: string[];
  chapterOutline?: string[];
  openingSnippet?: string;
  preferredLanguage?: string;
}

/** User payload for generating a short blurb from title/author + light opening context. */
export function buildBookDescriptionUserPrompt(input: BookDescriptionPromptInput): string {
  const authors =
    input.authors?.length > 0 ? input.authors.join(", ") : "Unknown author";
  const outline =
    input.chapterOutline && input.chapterOutline.length > 0
      ? input.chapterOutline
          .slice(0, 16)
          .map((t, i) => `${i + 1}. ${t}`)
          .join("\n")
      : "(no chapter list)";
  const opening = (input.openingSnippet ?? "").trim();
  const snippet =
    opening.length > 2800 ? `${opening.slice(0, 2799).trim()}…` : opening || "(no opening text)";

  return `Write a short spoiler-light description for this book.

Title: “${input.title}”
Author(s): ${authors}

Chapter titles (for tone/setting only — do not turn into a chapter-by-chapter summary):
${outline}

Opening excerpt (use lightly; do not spoil beyond the beginning):
"""
${snippet}
"""`;
}
