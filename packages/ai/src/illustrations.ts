import type { AiProvider } from "./types.js";

export interface ChapterMomentCandidate {
  paragraphId: string;
  paragraphIndex: number;
  text: string;
  score: number;
}

export interface ChapterIllustrationMoment {
  paragraphId: string;
  paragraphIndex: number;
  excerpt: string;
  reason?: string;
}

export interface ProposeChapterMomentsInput {
  bookTitle: string;
  chapterTitle: string;
  chapterIndex: number;
  /** Paragraphs already loaded for this chapter (id + text + index). */
  paragraphs: Array<{ id: string; index: number; text: string }>;
  preferredLanguage?: string;
  /** Max moments to return (Dynamic Illustrations default = 1). */
  maxMoments?: number;
}

const SENSORY =
  /\b(light|dark|shadow|door|forest|moon|sun|wind|rain|fire|blood|eyes|voice|silence|night|sky|sea|sword|hand|face|look|stood|opened|closed|whisper|scream|свет|тень|дверь|лес|лун|солнц|ветр|дожд|огонь|глаз|голос|тишин|ночь|неб|мор|меч|руки|лиц|шепот|крик)\b/i;

function clip(text: string, max: number): string {
  const t = text.trim().replace(/\s+/g, " ");
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1).trim()}…`;
}

function languageLabel(preferredLanguage?: string): string {
  if (preferredLanguage === "ru") return "Russian";
  if (preferredLanguage === "en") return "English";
  return "the same language as the chapter when clear, else English";
}

/**
 * Roguelite map: sparse chapter indices that grow an illustrated book
 * (e.g. 1 → 4 → 7 → 12) without illustrating every chapter.
 */
export function suggestKeyChapterIndices(chapterCount: number, maxKeys = 6): number[] {
  const n = Math.max(0, Math.floor(chapterCount));
  if (n <= 0) return [];
  const target = Math.min(maxKeys, Math.max(1, Math.ceil(n / 3)));
  if (n === 1) return [0];
  if (target === 1) return [0];
  const out: number[] = [];
  for (let i = 0; i < target; i++) {
    const idx = Math.round((i * (n - 1)) / (target - 1));
    if (!out.includes(idx)) out.push(idx);
  }
  return out;
}

/** Score paragraphs for illustration-worthiness (offline, deterministic). */
export function scoreChapterMoments(
  paragraphs: Array<{ id: string; index: number; text: string }>,
): ChapterMomentCandidate[] {
  const usable = paragraphs.filter((p) => p.text.trim().length >= 40);
  if (!usable.length) {
    return paragraphs
      .filter((p) => p.text.trim().length > 0)
      .map((p) => ({
        paragraphId: p.id,
        paragraphIndex: p.index,
        text: p.text.trim(),
        score: p.text.trim().length,
      }));
  }
  const mid = (usable.length - 1) / 2;
  return usable
    .map((p, i) => {
      const text = p.text.trim();
      const len = Math.min(text.length, 800);
      const sensory = SENSORY.test(text) ? 80 : 0;
      const dialogue = /[«"„].{8,}[»"“]/.test(text) ? 25 : 0;
      const midBias = 40 - Math.abs(i - mid) * 4;
      const score = len * 0.15 + sensory + dialogue + midBias;
      return { paragraphId: p.id, paragraphIndex: p.index, text, score };
    })
    .sort((a, b) => b.score - a.score);
}

export function pickHeuristicChapterMoments(
  paragraphs: Array<{ id: string; index: number; text: string }>,
  maxMoments = 1,
): ChapterIllustrationMoment[] {
  const ranked = scoreChapterMoments(paragraphs);
  return ranked.slice(0, Math.max(1, maxMoments)).map((m) => ({
    paragraphId: m.paragraphId,
    paragraphIndex: m.paragraphIndex,
    excerpt: clip(m.text, 480),
    reason: "heuristic",
  }));
}

function parseMomentsJson(
  raw: string,
  paragraphs: Array<{ id: string; index: number; text: string }>,
  maxMoments: number,
): ChapterIllustrationMoment[] | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1] : trimmed).trim();
  const start = body.indexOf("[");
  const end = body.lastIndexOf("]");
  if (start < 0 || end <= start) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const byIndex = new Map(paragraphs.map((p) => [p.index, p]));
  const byId = new Map(paragraphs.map((p) => [p.id, p]));
  const out: ChapterIllustrationMoment[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    let para =
      (o.paragraphId != null ? byId.get(String(o.paragraphId)) : undefined) ??
      (Number.isFinite(Number(o.paragraphIndex))
        ? byIndex.get(Math.floor(Number(o.paragraphIndex)))
        : undefined);
    if (!para) continue;
    const excerpt =
      typeof o.excerpt === "string" && o.excerpt.trim()
        ? clip(o.excerpt, 480)
        : clip(para.text, 480);
    out.push({
      paragraphId: para.id,
      paragraphIndex: para.index,
      excerpt,
      reason: typeof o.reason === "string" ? o.reason.trim().slice(0, 120) : "ai",
    });
    if (out.length >= maxMoments) break;
  }
  return out.length ? out : null;
}

/**
 * Pick 1–N key moments in a chapter for Dynamic Illustrations.
 * Always succeeds offline via heuristic; AI used when provider returns valid JSON.
 */
export async function proposeChapterIllustrationMoments(
  provider: AiProvider,
  input: ProposeChapterMomentsInput,
): Promise<ChapterIllustrationMoment[]> {
  const maxMoments = Math.min(3, Math.max(1, input.maxMoments ?? 1));
  const paras = input.paragraphs.filter((p) => p.text.trim().length > 0).slice(0, 80);
  const fallback = pickHeuristicChapterMoments(paras, maxMoments);
  if (!paras.length) return fallback;

  if (provider.id === "mock") {
    return fallback;
  }

  const catalog = paras
    .slice(0, 40)
    .map((p) => `[${p.index}] id=${p.id}\n${clip(p.text, 220)}`)
    .join("\n\n");

  const systemPrompt = [
    "You pick the most visually striking moment(s) in a book chapter for illustration.",
    "Return ONLY a JSON array. No markdown.",
    `Each item: {"paragraphIndex":number,"paragraphId":string,"excerpt":string,"reason":string}`,
    `Pick at most ${maxMoments} moment(s). Prefer concrete imagery over abstract talk.`,
    `Write excerpt/reason in ${languageLabel(input.preferredLanguage)}.`,
  ].join(" ");

  const userContent = [
    `Book: ${input.bookTitle}`,
    `Chapter ${input.chapterIndex + 1}: ${input.chapterTitle}`,
    "",
    "Paragraphs:",
    catalog,
  ].join("\n");

  try {
    const res = await provider.chat({
      messages: [{ role: "user", content: userContent }],
      systemPrompt,
      context: {
        bookId: "illustrate",
        bookTitle: input.bookTitle,
        chapterId: "illustrate",
        chapterIndex: input.chapterIndex,
        chapterTitle: input.chapterTitle,
        chapterCount: Math.max(1, input.chapterIndex + 1),
        percent: 0,
        surroundingParagraphs: [],
        recentNotes: [],
        spoilerMode: "chapter",
        preferredLanguage: input.preferredLanguage,
      },
    });
    const parsed = parseMomentsJson(res.content, paras, maxMoments);
    if (parsed?.length) return parsed;
  } catch {
    // soft fallback
  }
  return fallback;
}
