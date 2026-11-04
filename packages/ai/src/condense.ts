/**
 * Libris Condense — hierarchical abridgment pipeline.
 * Does NOT reuse Summarize actions. Global budget → section condensation →
 * continuity (thin) → assemble with source map. Pause/resume via checkpoints.
 */

import type {
  Book,
  Chapter,
  CondenseChapterMapEntry,
  CondenseSectionMapEntry,
  CondenseSourceMap,
  NormalizedBook,
  Paragraph,
  ReadingContext,
} from "@libris/core";
import {
  createBookId,
  createChapterId,
  createParagraphId,
} from "@libris/core";
import type { AiProvider } from "./types.js";

/**
 * RESEARCH — provisional Libris Reference Page → words mapping.
 * Not a final product constant; EPUB/FB2 are reflowable. Recalibrate later.
 * ~250–300 words/page is a common paperback estimate; we pick mid for budgeting.
 */
export const LIBRIS_REFERENCE_PAGE_WORDS_RESEARCH = 275;

export type CondenseMode =
  | "balanced"
  | "plot_focus"
  | "preserve_detail"
  | "core_ideas";

/** Fiction vs nonfiction strategy — drives importance weights + prompts. */
export type CondenseContentKind = "fiction" | "nonfiction" | "auto";

export type CondenseResolvedContentKind = "fiction" | "nonfiction";

/** Job phases for progress UX (includes pause + thin continuity). */
export type CondenseJobPhase =
  | "ANALYZING"
  | "ALLOCATING"
  | "CONDENSING"
  | "CONTINUITY"
  | "ASSEMBLING"
  | "PAUSED"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export type CondenseTarget =
  | { kind: "pages"; pages: number }
  | { kind: "percent"; percent: number };

export interface CondenseChapterInput {
  index: number;
  title: string;
  text: string;
  wordCount: number;
}

export interface CondenseBudgetAllocation {
  chapterIndex: number;
  title: string;
  originalWords: number;
  targetWords: number;
}

export interface CondenseJobProgress {
  phase: CondenseJobPhase;
  /** 0–100 overall. */
  percent: number;
  message?: string;
  chapterIndex?: number;
  chapterCount?: number;
  error?: string;
}

/** Soft pause — cooperative between sections/chapters (not hard kill). */
export interface CondensePauseHandle {
  requestPause: () => void;
  isPauseRequested: () => boolean;
  clearPause?: () => void;
}

export function createCondensePauseHandle(): CondensePauseHandle {
  let paused = false;
  return {
    requestPause: () => {
      paused = true;
    },
    isPauseRequested: () => paused,
    clearPause: () => {
      paused = false;
    },
  };
}

/** Durable mid-job snapshot (section-level resume). Persist in DB (+ localStorage cache). */
export interface CondenseCheckpoint {
  version: 1;
  sourceBookId: string;
  target: CondenseTarget;
  mode: CondenseMode;
  /** Resolved strategy used for this job (fiction | nonfiction). */
  contentKind?: CondenseResolvedContentKind;
  preferredLanguage?: string;
  targetWords: number;
  allocations: CondenseBudgetAllocation[];
  /** Fully finished chapter drafts (pipeline order). */
  condensedChapters: Array<{
    title: string;
    prose: string;
    sourceChapterIndex: number;
    sourceChapterTitle: string;
    sections?: CondenseSectionMapEntry[];
  }>;
  /** In-progress chapter at section granularity. */
  partial?: {
    chapterListIndex: number;
    sourceChapterIndex: number;
    title: string;
    sectionParts: string[];
    sectionMaps: CondenseSectionMapEntry[];
    nextSectionIndex: number;
    sectionCount: number;
    sectionTargets: number[];
  };
  percent: number;
  updatedAt: number;
}

export interface CondensePipelineInput {
  sourceBook: Book;
  chapters: CondenseChapterInput[];
  target: CondenseTarget;
  mode: CondenseMode;
  /** Auto detects from title/description; fiction/nonfiction force strategy. */
  contentKind?: CondenseContentKind;
  preferredLanguage?: string;
  signal?: AbortSignal;
  pause?: CondensePauseHandle;
  /** Resume from a saved checkpoint (same source + target/mode/kind). */
  resumeFrom?: CondenseCheckpoint | null;
  onProgress?: (p: CondenseJobProgress) => void;
  onCheckpoint?: (cp: CondenseCheckpoint) => void;
}

export interface CondensePipelineResult {
  normalized: NormalizedBook;
  targetWords: number;
  resultWords: number;
  allocations: CondenseBudgetAllocation[];
  modeUsed: CondenseMode;
  contentKindUsed: CondenseResolvedContentKind;
  sourceMap: CondenseSourceMap;
  continuityNotes: string[];
}

export class CondensePausedError extends Error {
  readonly checkpoint: CondenseCheckpoint;
  constructor(checkpoint: CondenseCheckpoint) {
    super("paused");
    this.name = "CondensePausedError";
    this.checkpoint = checkpoint;
  }
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const err = new Error("cancelled");
    err.name = "AbortError";
    throw err;
  }
}

function assertRunnable(
  signal?: AbortSignal,
  pause?: CondensePauseHandle,
): void {
  assertNotAborted(signal);
  if (pause?.isPauseRequested()) {
    const err = new Error("pause_requested");
    err.name = "CondensePauseRequest";
    throw err;
  }
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

/** Resolve user target (pages | %) into a global word budget. */
export function resolveTargetWordBudget(
  totalOriginalWords: number,
  target: CondenseTarget,
): number {
  if (totalOriginalWords <= 0) return 0;
  let raw: number;
  if (target.kind === "pages") {
    const pages = Math.max(1, Math.round(target.pages));
    raw = pages * LIBRIS_REFERENCE_PAGE_WORDS_RESEARCH;
  } else {
    const pct = Math.min(95, Math.max(5, target.percent));
    raw = Math.round((totalOriginalWords * pct) / 100);
  }
  // Never expand beyond original; keep a small floor so short books still produce something.
  const capped = Math.min(raw, Math.max(1, totalOriginalWords - 1));
  return Math.max(80, capped);
}

/**
 * Global budget allocation — weighted by chapter length × thin importance map.
 * Fiction/plot boosts setup + payoff; nonfiction/core_ideas boosts mid-body chapters.
 */
export function allocateChapterBudgets(
  chapters: CondenseChapterInput[],
  targetWords: number,
  opts?: {
    contentKind?: CondenseResolvedContentKind;
    mode?: CondenseMode;
  },
): CondenseBudgetAllocation[] {
  const total = chapters.reduce((s, c) => s + Math.max(0, c.wordCount), 0);
  if (total <= 0 || chapters.length === 0) return [];

  const contentKind = opts?.contentKind ?? "fiction";
  const mode = opts?.mode ?? "balanced";
  const weights = chapterImportanceWeights(chapters.length, contentKind, mode);
  const weightedTotals = chapters.map(
    (c, i) => Math.max(0, c.wordCount) * (weights[i] ?? 1),
  );
  const weightedSum = weightedTotals.reduce((s, w) => s + w, 0) || 1;

  // preserve_detail asks for a slightly richer book within the same user target cap.
  const effectiveTarget =
    mode === "preserve_detail"
      ? Math.min(total - 1, Math.round(targetWords * 1.06))
      : targetWords;

  // Floor must shrink when the user asks for a tiny book vs many chapters
  // (e.g. 10 pages ≈ 2750 words across 100+ chapters). A fixed floor of 20
  // made scale-down impossible and blew past the global budget.
  const dynamicFloor = Math.max(
    4,
    Math.min(40, Math.floor(effectiveTarget / chapters.length) || 4),
  );

  const raw = chapters.map((c, i) => {
    const share = weightedTotals[i]! / weightedSum;
    const tw = Math.max(dynamicFloor, Math.round(effectiveTarget * share));
    return {
      chapterIndex: c.index,
      title: c.title,
      originalWords: c.wordCount,
      targetWords: Math.min(c.wordCount, tw),
    };
  });

  // Rebalance to hit global target (within chapter caps).
  let sum = raw.reduce((s, a) => s + a.targetWords, 0);
  if (sum === 0) return raw;
  if (sum > effectiveTarget) {
    const scale = effectiveTarget / sum;
    for (const a of raw) {
      a.targetWords = Math.max(
        Math.min(dynamicFloor, a.originalWords),
        Math.min(a.originalWords, Math.round(a.targetWords * scale)),
      );
    }
    // Peel surplus from lowest-importance chapters when floors still overshoot.
    sum = raw.reduce((s, a) => s + a.targetWords, 0);
    if (sum > effectiveTarget) {
      const order = chapters
        .map((_, i) => ({ i, w: weights[i] ?? 1 }))
        .sort((a, b) => a.w - b.w || raw[a.i]!.targetWords - raw[b.i]!.targetWords);
      let excess = sum - effectiveTarget;
      for (const { i } of order) {
        if (excess <= 0) break;
        const a = raw[i]!;
        const reducible = Math.max(0, a.targetWords - Math.min(4, a.originalWords));
        if (reducible <= 0) continue;
        const cut = Math.min(reducible, excess);
        a.targetWords -= cut;
        excess -= cut;
      }
    }
  } else if (sum < effectiveTarget * 0.92) {
    let deficit = effectiveTarget - sum;
    for (const a of raw) {
      if (deficit <= 0) break;
      const room = a.originalWords - a.targetWords;
      if (room <= 0) continue;
      const add = Math.min(room, Math.ceil(deficit / 2));
      a.targetWords += add;
      deficit -= add;
    }
  }
  return raw;
}

/** Per-chapter relative importance (thin fiction / nonfiction map). */
export function chapterImportanceWeights(
  chapterCount: number,
  contentKind: CondenseResolvedContentKind,
  mode: CondenseMode,
): number[] {
  const n = Math.max(0, chapterCount);
  const weights = Array.from({ length: n }, () => 1);
  if (n <= 1) return weights;

  if (contentKind === "fiction") {
    weights[0] = mode === "plot_focus" ? 1.2 : 1.1;
    const payoffStart = Math.floor(n * (mode === "plot_focus" ? 0.55 : 0.65));
    for (let i = payoffStart; i < n; i++) {
      weights[i] = mode === "plot_focus" ? 1.35 : 1.2;
    }
    if (mode === "core_ideas") {
      // Fiction + core ideas: slightly flatten plot boost.
      for (let i = 0; i < n; i++) weights[i] = 1 + (weights[i]! - 1) * 0.5;
    }
  } else {
    // Nonfiction: boost argument body; de-emphasize front/back matter slightly.
    const midStart = Math.max(1, Math.floor(n * 0.15));
    const midEnd = Math.min(n - 1, Math.ceil(n * 0.85));
    for (let i = midStart; i < midEnd; i++) {
      weights[i] = mode === "core_ideas" ? 1.28 : 1.12;
    }
    if (mode === "plot_focus") {
      // Odd combo — treat like mild narrative emphasis on early chapters.
      weights[0] = 1.15;
    }
  }

  if (mode === "preserve_detail") {
    for (let i = 0; i < n; i++) weights[i] = (weights[i] ?? 1) * 1.05;
  }
  return weights;
}

/** Effective mode — all modes are active (no longer stubbed to balanced). */
export function resolveCondenseMode(mode: CondenseMode): CondenseMode {
  return mode;
}

const FICTION_HINT_RE =
  /\b(novel|fiction|story|tale|romance|fantasy|thriller|mystery|detective|saga|повесть|роман|рассказ|фэнтези|детектив|триллер)\b/i;
const NONFICTION_HINT_RE =
  /\b(non[- ]?fiction|guide|manual|textbook|history|biography|memoir|essay|handbook|reference|учебник|биограф|мемуар|справочник|научн|nonfiction)\b/i;

/** Resolve auto / forced content strategy from book metadata (+ mode bias). */
export function resolveContentKind(
  kind: CondenseContentKind | undefined,
  book: Pick<Book, "title" | "description">,
  mode: CondenseMode = "balanced",
): CondenseResolvedContentKind {
  if (kind === "fiction" || kind === "nonfiction") return kind;
  const blob = `${book.title ?? ""}\n${book.description ?? ""}`;
  const fictionHit = FICTION_HINT_RE.test(blob);
  const nonfictionHit = NONFICTION_HINT_RE.test(blob);
  if (fictionHit && !nonfictionHit) return "fiction";
  if (nonfictionHit && !fictionHit) return "nonfiction";
  if (mode === "core_ideas") return "nonfiction";
  if (mode === "plot_focus") return "fiction";
  return "fiction";
}

const MAX_SECTION_CHARS = 12_000;

/** Split long chapter text into hierarchical sections for local / small context windows. */
export function splitIntoSections(text: string, maxChars = MAX_SECTION_CHARS): string[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const paras = normalized.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const sections: string[] = [];
  let buf = "";
  for (const p of paras) {
    const next = buf ? `${buf}\n\n${p}` : p;
    if (next.length > maxChars && buf) {
      sections.push(buf);
      buf = p;
    } else {
      buf = next;
    }
  }
  if (buf) sections.push(buf);
  return sections.length ? sections : [normalized.slice(0, maxChars)];
}

/** Build section char spans for source mapping (aligned with splitIntoSections). */
export function mapSectionSpans(
  text: string,
  sections: string[],
): CondenseSectionMapEntry[] {
  const normalized = text.replace(/\r\n/g, "\n");
  const out: CondenseSectionMapEntry[] = [];
  let cursor = 0;
  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i]!;
    const idx = normalized.indexOf(sec, cursor);
    const start = idx >= 0 ? idx : cursor;
    const end = start + sec.length;
    out.push({ sectionIndex: i, sourceCharStart: start, sourceCharEnd: end });
    cursor = end;
  }
  return out;
}

/** Extractive fallback for mock / failed AI — strategy-aware sentence picking. */
export function extractiveCondense(
  text: string,
  targetWords: number,
  opts?: {
    contentKind?: CondenseResolvedContentKind;
    mode?: CondenseMode;
  },
): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const mode = opts?.mode ?? "balanced";
  const contentKind = opts?.contentKind ?? "fiction";
  const budget =
    mode === "preserve_detail"
      ? Math.max(8, Math.round(targetWords * 1.12))
      : Math.max(8, targetWords);
  if (words.length <= budget) return text.trim();

  if (contentKind === "nonfiction" || mode === "core_ideas") {
    return hardCapWords(extractiveTopicSentences(text, budget), budget);
  }
  if (contentKind === "fiction" && mode === "plot_focus") {
    return hardCapWords(extractivePlotPrefer(text, budget), budget);
  }
  // Balanced / preserve_detail fiction — early narrative mass.
  let slice = words.slice(0, budget).join(" ");
  const m = slice.match(/^[\s\S]*[.!?](?=\s|$)/);
  if (m && countWords(m[0]) >= Math.floor(budget * 0.55)) {
    slice = m[0].trim();
  }
  return hardCapWords(slice.trim(), budget);
}

/** Enforce a soft upper bound so long sentences cannot explode tiny page targets. */
function hardCapWords(text: string, budget: number): string {
  const cap = Math.max(budget, Math.round(budget * 1.35));
  const parts = text.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= cap) return text.trim();
  let slice = parts.slice(0, cap).join(" ");
  const m = slice.match(/^[\s\S]*[.!?](?=\s|$)/);
  if (m && countWords(m[0]) >= Math.floor(budget * 0.5)) {
    slice = m[0].trim();
  }
  return slice.trim();
}

function splitSentences(text: string): string[] {
  const parts = text.match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g) ?? [text];
  return parts.map((s) => s.trim()).filter(Boolean);
}

/** Prefer paragraph-leading / thesis-like sentences (nonfiction). */
function extractiveTopicSentences(text: string, targetWords: number): string {
  const paras = text
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const picked: string[] = [];
  let used = 0;
  for (const p of paras) {
    const sentences = splitSentences(p);
    if (!sentences.length) continue;
    // First sentence of each paragraph first, then rest if budget remains.
    for (const s of sentences) {
      const w = countWords(s);
      if (used + w > targetWords && used >= Math.floor(targetWords * 0.55)) break;
      picked.push(s);
      used += w;
      if (used >= targetWords) break;
    }
    if (used >= targetWords) break;
  }
  if (!picked.length) {
    return text.trim().split(/\s+/).slice(0, targetWords).join(" ");
  }
  return picked.join(" ").trim();
}

/** Prefer dialogue / named-actor sentences (fiction plot focus). */
function extractivePlotPrefer(text: string, targetWords: number): string {
  const nameRe =
    /\b([A-ZА-ЯЁ][a-zа-яё]{2,}(?:-[A-ZА-ЯЁ][a-zа-яё]{2,})?)\b/g;
  const sentences = splitSentences(text);
  if (!sentences.length) {
    return text.trim().split(/\s+/).slice(0, targetWords).join(" ");
  }
  const scored = sentences.map((s, i) => {
    let score = 1;
    if (/[«"„].+[»"“]/.test(s) || /—\s*[A-ZА-ЯЁ]/.test(s)) score += 2;
    nameRe.lastIndex = 0;
    if (nameRe.test(s)) score += 1.5;
    // Mild preference for later sentences (payoff) without dropping openings entirely.
    score += (i / Math.max(1, sentences.length)) * 0.6;
    return { s, score, i };
  });
  scored.sort((a, b) => b.score - a.score || a.i - b.i);
  const chosen = new Set<number>();
  let used = 0;
  for (const item of scored) {
    const w = countWords(item.s);
    if (used + w > targetWords && used >= Math.floor(targetWords * 0.55)) continue;
    chosen.add(item.i);
    used += w;
    if (used >= targetWords) break;
  }
  const ordered = sentences.filter((_, i) => chosen.has(i));
  if (!ordered.length) {
    return sentences.slice(0, 3).join(" ").trim();
  }
  return ordered.join(" ").trim();
}

function condenseReadingContext(
  title: string,
  preferredLanguage?: string,
): ReadingContext {
  return {
    bookId: "condense-job",
    bookTitle: title || "Untitled",
    chapterId: "condense",
    chapterIndex: 0,
    chapterTitle: "Condense",
    chapterCount: 1,
    percent: 0,
    surroundingParagraphs: [],
    recentNotes: [],
    preferredLanguage,
  };
}

function modeInstruction(
  mode: CondenseMode,
  contentKind: CondenseResolvedContentKind,
): string {
  const domain =
    contentKind === "fiction"
      ? "This is fiction — prioritize plot causality, character agency, and essential dialogue."
      : "This is nonfiction — prioritize claims, evidence, definitions, and logical structure.";

  switch (mode) {
    case "plot_focus":
      return `${domain} Mode: Plot Focus — keep turning points, conflicts, and outcomes; compress scenery and minor asides.`;
    case "preserve_detail":
      return `${domain} Mode: Preserve Detail — compress gently; retain distinctive facts, names, and texture when budget allows.`;
    case "core_ideas":
      return `${domain} Mode: Core Ideas — keep thesis, key arguments / themes, and conclusions; cut repetition and examples that do not change meaning.`;
    case "balanced":
    default:
      return `${domain} Mode: Balanced — preserve main plot / arguments, essential dialogue, cause-and-effect; compress repetition and minor asides.`;
  }
}

async function condenseSectionText(
  provider: AiProvider,
  opts: {
    bookTitle: string;
    chapterTitle: string;
    sectionText: string;
    targetWords: number;
    preferredLanguage?: string;
    mode: CondenseMode;
    contentKind: CondenseResolvedContentKind;
  },
): Promise<string> {
  const fallback = () =>
    extractiveCondense(opts.sectionText, opts.targetWords, {
      contentKind: opts.contentKind,
      mode: opts.mode,
    });

  const lang =
    opts.preferredLanguage === "ru"
      ? "Russian"
      : opts.preferredLanguage === "en"
        ? "English"
        : "the same language as the source";

  const systemPrompt = `You are Libris Condense. Rewrite the given book section as readable abridged prose (NOT a summary about the book).
Rules:
- Output continuous narrative / argument prose suitable to read as a book chapter section.
- Aim for about ${opts.targetWords} words (±15%). Prefer compression over deletion of meaning.
- Keep character names, facts, chronology, and cause/effect consistent.
- Do NOT invent events, quotes, or spoilers beyond the source.
- Do NOT use meta language ("In this chapter…", "The author explains…", bullet plot lists).
- Write in ${lang}.
- ${modeInstruction(opts.mode, opts.contentKind)}`;

  const userContent = [
    `Book: ${opts.bookTitle}`,
    `Chapter: ${opts.chapterTitle}`,
    `Strategy: ${opts.contentKind} / ${opts.mode}`,
    `Target length: ~${opts.targetWords} words`,
    "",
    "SOURCE SECTION:",
    opts.sectionText,
  ].join("\n");

  let res;
  try {
    res = await provider.chat({
      systemPrompt,
      messages: [{ role: "user", content: userContent }],
      context: condenseReadingContext(opts.bookTitle, opts.preferredLanguage),
    });
  } catch {
    // Misconfigured / flaky provider must not kill the whole abridged job.
    return fallback();
  }

  if (res.mocked) {
    return fallback();
  }

  const out = res.content?.trim() ?? "";
  if (!out || out.length < 40) {
    return fallback();
  }
  // Strip accidental markdown fences.
  return out.replace(/^```[\s\S]*?\n/, "").replace(/\n```$/, "").trim();
}

function splitProseToParagraphs(prose: string): string[] {
  const normalized = prose.replace(/\r\n/g, "\n").trim();
  if (!normalized) return ["(empty chapter)"];
  const blocks = normalized
    .split(/\n\s*\n/)
    .map((b) => b.replace(/\n/g, " ").trim())
    .filter(Boolean);
  if (blocks.length > 0) return blocks;
  const sentences = normalized.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [normalized];
  const out: string[] = [];
  let buf = "";
  for (const s of sentences) {
    const piece = s.trim();
    if (!piece) continue;
    if ((buf + " " + piece).trim().length > 420 && buf) {
      out.push(buf.trim());
      buf = piece;
    } else {
      buf = buf ? `${buf} ${piece}` : piece;
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out.length ? out : [normalized];
}

/** Checkpoint identity — same source + target + mode + content strategy may resume. */
export function condenseCheckpointMatches(
  cp: CondenseCheckpoint,
  sourceBookId: string,
  target: CondenseTarget,
  mode: CondenseMode,
  contentKind?: CondenseResolvedContentKind,
): boolean {
  if (cp.sourceBookId !== sourceBookId) return false;
  if (resolveCondenseMode(cp.mode) !== resolveCondenseMode(mode)) return false;
  if (contentKind && cp.contentKind && cp.contentKind !== contentKind) return false;
  if (cp.target.kind !== target.kind) return false;
  if (cp.target.kind === "pages" && target.kind === "pages") {
    return Math.round(cp.target.pages) === Math.round(target.pages);
  }
  if (cp.target.kind === "percent" && target.kind === "percent") {
    return Math.round(cp.target.percent) === Math.round(target.percent);
  }
  return false;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prevDiag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = prev[j]!;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, prevDiag + cost);
      prevDiag = temp;
    }
  }
  return prev[b.length]!;
}

const NAME_TOKEN_RE =
  /\b([A-ZА-ЯЁ][a-zа-яё]{2,}(?:-[A-ZА-ЯЁ][a-zа-яё]{2,})?)\b/g;

/**
 * Thin continuity: canonicalize near-duplicate proper-name spellings across chapters.
 * Heuristic only — not a full novel continuity engine.
 */
export function heuristicNameConsistency(
  chapters: Array<{ title: string; prose: string }>,
): { chapters: Array<{ title: string; prose: string }>; notes: string[] } {
  const counts = new Map<string, Map<string, number>>();
  for (const ch of chapters) {
    const re = new RegExp(NAME_TOKEN_RE.source, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(ch.prose)) !== null) {
      const form = m[1]!;
      const key = form.toLowerCase();
      let forms = counts.get(key);
      if (!forms) {
        forms = new Map();
        counts.set(key, forms);
      }
      forms.set(form, (forms.get(form) ?? 0) + 1);
    }
  }

  const canonicalByLower = new Map<string, string>();
  for (const [key, forms] of counts) {
    let best = "";
    let bestN = -1;
    for (const [form, n] of forms) {
      if (n > bestN || (n === bestN && form.length > best.length)) {
        best = form;
        bestN = n;
      }
    }
    if (best) canonicalByLower.set(key, best);
  }

  // Merge near-miss keys (edit distance 1, shared prefix ≥3).
  const keys = [...canonicalByLower.keys()];
  const mergeInto = new Map<string, string>();
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      const a = keys[i]!;
      const b = keys[j]!;
      if (Math.abs(a.length - b.length) > 1) continue;
      if (a.slice(0, 3) !== b.slice(0, 3)) continue;
      if (levenshtein(a, b) !== 1) continue;
      const ca = canonicalByLower.get(a)!;
      const cb = canonicalByLower.get(b)!;
      const na = [...(counts.get(a)?.values() ?? [])].reduce((s, n) => s + n, 0);
      const nb = [...(counts.get(b)?.values() ?? [])].reduce((s, n) => s + n, 0);
      const winnerKey = na >= nb ? a : b;
      const loserKey = na >= nb ? b : a;
      const winnerForm = na >= nb ? ca : cb;
      mergeInto.set(loserKey, winnerKey);
      canonicalByLower.set(loserKey, winnerForm);
      canonicalByLower.set(winnerKey, winnerForm);
    }
  }

  const replacements: Array<[string, string]> = [];
  for (const [key, forms] of counts) {
    const canon = canonicalByLower.get(key);
    if (!canon) continue;
    for (const form of forms.keys()) {
      if (form !== canon) replacements.push([form, canon]);
    }
  }

  const notes: string[] = [];
  if (replacements.length) {
    notes.push(
      `Normalized ${replacements.length} name spelling variant(s)`,
    );
  }

  if (!replacements.length) {
    return { chapters: chapters.map((c) => ({ ...c })), notes };
  }

  // Longer forms first to avoid partial clobber.
  replacements.sort((a, b) => b[0].length - a[0].length);
  const next = chapters.map((ch) => {
    let prose = ch.prose;
    for (const [from, to] of replacements) {
      const re = new RegExp(`\\b${escapeRegExp(from)}\\b`, "g");
      prose = prose.replace(re, to);
    }
    return { title: ch.title, prose };
  });
  return { chapters: next, notes };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Soft-fix abrupt chapter joins: ensure prior chapter ends with sentence punctuation
 * and next does not start with a dangling connector without context.
 * Optional light AI polish when provider is not mocked.
 */
export async function applyContinuityPass(
  provider: AiProvider,
  chapters: Array<{ title: string; prose: string }>,
  opts: {
    bookTitle: string;
    preferredLanguage?: string;
    signal?: AbortSignal;
  },
): Promise<{ chapters: Array<{ title: string; prose: string }>; notes: string[] }> {
  const namePass = heuristicNameConsistency(chapters);
  let working = namePass.chapters;
  const notes = [...namePass.notes];

  // Punctuation glue at boundaries (always).
  for (let i = 0; i < working.length - 1; i++) {
    const cur = working[i]!;
    let prose = cur.prose.trim();
    if (prose && !/[.!?…»"']\s*$/.test(prose)) {
      prose = `${prose}.`;
      working[i] = { ...cur, prose };
      notes.push(`Closed trailing sentence in “${cur.title}”`);
    }
  }

  assertNotAborted(opts.signal);

  // One light AI pass over junctions when not mocked — skip if only 1 chapter.
  if (working.length < 2) {
    return { chapters: working, notes };
  }

  const junctions = working
    .slice(0, -1)
    .map((ch, i) => {
      const next = working[i + 1]!;
      const tail = ch.prose.trim().slice(-220);
      const head = next.prose.trim().slice(0, 220);
      return { i, titleA: ch.title, titleB: next.title, tail, head };
    })
    .filter((j) => j.tail.length > 40 && j.head.length > 40);

  if (!junctions.length) return { chapters: working, notes };

  const lang =
    opts.preferredLanguage === "ru"
      ? "Russian"
      : opts.preferredLanguage === "en"
        ? "English"
        : "the source language";

  const systemPrompt = `You are Libris Condense continuity. For each chapter junction, decide if the opening of chapter B is an abrupt jump from the end of A.
If abrupt, rewrite ONLY the first 1–2 sentences of B to soften the jump while keeping facts. If fine, return the opening unchanged.
Output JSON array only: [{"index":0,"opening":"..."}] — one object per junction, same order. No markdown.
Write in ${lang}. Do not invent plot.`;

  const userContent = [
    `Book: ${opts.bookTitle}`,
    "",
    ...junctions.map(
      (j) =>
        `JUNCTION ${j.i}\nA (“${j.titleA}”) ends:\n${j.tail}\n\nB (“${j.titleB}”) starts:\n${j.head}`,
    ),
  ].join("\n\n");

  const res = await provider.chat({
    systemPrompt,
    messages: [{ role: "user", content: userContent }],
    context: condenseReadingContext(opts.bookTitle, opts.preferredLanguage),
  }).catch(() => null);

  if (!res || res.mocked) {
    notes.push(
      res?.mocked
        ? "Continuity: heuristic name + punctuation (mock — no AI junction polish)"
        : "Continuity: heuristic name + punctuation (AI junction polish skipped)",
    );
    return { chapters: working, notes };
  }

  try {
    const raw = (res.content ?? "").trim().replace(/^```json\s*/i, "").replace(/```$/, "");
    const start = raw.indexOf("[");
    const end = raw.lastIndexOf("]");
    if (start < 0 || end <= start) throw new Error("no json");
    const parsed = JSON.parse(raw.slice(start, end + 1)) as Array<{
      index?: number;
      opening?: string;
    }>;
    for (const item of parsed) {
      const idx = typeof item.index === "number" ? item.index : -1;
      const opening = item.opening?.trim();
      if (idx < 0 || idx >= working.length - 1 || !opening || opening.length < 20) continue;
      const ch = working[idx + 1]!;
      const prose = ch.prose.trim();
      const headLen = Math.min(220, prose.length);
      const rest = prose.slice(headLen);
      // Replace leading slice with polished opening.
      const nextProse = `${opening}${rest ? (rest.startsWith(" ") || rest.startsWith("\n") ? rest : ` ${rest}`) : ""}`.trim();
      if (nextProse !== prose) {
        working[idx + 1] = { title: ch.title, prose: nextProse };
        notes.push(`Softened jump into “${ch.title}”`);
      }
    }
  } catch {
    notes.push("Continuity: AI junction polish skipped (parse)");
  }

  return { chapters: working, notes };
}

export function assembleAbridgedBook(input: {
  sourceBook: Book;
  chapters: Array<{ title: string; prose: string }>;
  targetWords: number;
  mode: CondenseMode;
  sourceMap?: CondenseSourceMap;
}): NormalizedBook {
  const now = Date.now();
  const bookId = createBookId();
  const srcTitle = input.sourceBook.title.trim() || "Untitled";
  const title = `${srcTitle} — Abridged`.slice(0, 200);
  const book: Book = {
    id: bookId,
    title,
    authors: input.sourceBook.authors?.length
      ? [...input.sourceBook.authors]
      : ["Unknown"],
    language: input.sourceBook.language,
    description: `Abridged edition of “${srcTitle}” (target ~${input.targetWords} words, ${input.mode}). Original remains unchanged.`,
    coverDataUrl: input.sourceBook.coverDataUrl,
    format: "libris",
    origin: "abridged",
    sourceBookId: input.sourceBook.id,
    condenseMap: input.sourceMap,
    importedAt: now,
    updatedAt: now,
  };

  const chapters: Chapter[] = [];
  const paragraphs: Paragraph[] = [];

  input.chapters.forEach((draft, index) => {
    const chapterId = createChapterId();
    chapters.push({
      id: chapterId,
      bookId,
      index,
      title: draft.title.trim() || `Chapter ${index + 1}`,
    });
    for (const [pIndex, text] of splitProseToParagraphs(draft.prose).entries()) {
      paragraphs.push({
        id: createParagraphId(),
        bookId,
        chapterId,
        index: pIndex,
        text,
      });
    }
  });

  return { book, chapters, paragraphs };
}

function buildSourceMap(
  sourceBookId: string,
  condensed: Array<{
    sourceChapterIndex: number;
    sourceChapterTitle: string;
    sections?: CondenseSectionMapEntry[];
  }>,
): CondenseSourceMap {
  const chapters: CondenseChapterMapEntry[] = condensed.map((c, abridgedChapterIndex) => ({
    abridgedChapterIndex,
    sourceChapterIndex: c.sourceChapterIndex,
    sourceChapterTitle: c.sourceChapterTitle,
    sections: c.sections?.length ? c.sections : undefined,
  }));
  return { version: 1, sourceBookId, chapters };
}

/**
 * Run the hierarchical Condense pipeline
 * (analyze → allocate → condense sections → continuity → assemble).
 * Caller persists via db.saveNormalizedBook. Original book is never mutated.
 * Throws CondensePausedError when pause is requested (checkpoint attached).
 */
export async function runCondensePipeline(
  provider: AiProvider,
  input: CondensePipelineInput,
): Promise<CondensePipelineResult> {
  const { signal, onProgress, pause, onCheckpoint } = input;
  const modeUsed = resolveCondenseMode(input.mode);
  const contentKindUsed = resolveContentKind(
    input.contentKind,
    input.sourceBook,
    modeUsed,
  );
  const resume = input.resumeFrom ?? null;

  const report = (p: CondenseJobProgress) => {
    onProgress?.(p);
  };

  assertNotAborted(signal);
  report({ phase: "ANALYZING", percent: 2, message: "Analyzing structure" });

  const chapters = input.chapters
    .slice()
    .sort((a, b) => a.index - b.index)
    .filter((c) => c.wordCount > 0 || c.text.trim());

  if (chapters.length === 0) {
    throw new Error("condense_no_text");
  }

  const matchesResume = (cp: CondenseCheckpoint | null): boolean =>
    !!cp &&
    condenseCheckpointMatches(
      cp,
      input.sourceBook.id,
      input.target,
      input.mode,
      contentKindUsed,
    );

  const totalOriginalWords = chapters.reduce((s, c) => s + c.wordCount, 0);
  const targetWords =
    matchesResume(resume) && resume
      ? resume.targetWords
      : resolveTargetWordBudget(totalOriginalWords, input.target);

  assertNotAborted(signal);
  report({ phase: "ALLOCATING", percent: 8, message: "Allocating global budget" });

  const allocations =
    matchesResume(resume) && resume?.allocations.length
      ? resume.allocations
      : allocateChapterBudgets(chapters, targetWords, {
          contentKind: contentKindUsed,
          mode: modeUsed,
        });

  type Draft = {
    title: string;
    prose: string;
    sourceChapterIndex: number;
    sourceChapterTitle: string;
    sections?: CondenseSectionMapEntry[];
  };

  const condensedChapters: Draft[] = matchesResume(resume)
    ? resume!.condensedChapters.map((c) => ({ ...c }))
    : [];

  const chapterCount = chapters.length;
  const startChapterListIndex = matchesResume(resume)
    ? condensedChapters.length
    : 0;

  const emitCheckpoint = (
    partial: CondenseCheckpoint["partial"] | undefined,
    percent: number,
  ): CondenseCheckpoint => {
    const cp: CondenseCheckpoint = {
      version: 1,
      sourceBookId: input.sourceBook.id,
      target: input.target,
      mode: modeUsed,
      contentKind: contentKindUsed,
      preferredLanguage: input.preferredLanguage,
      targetWords,
      allocations,
      condensedChapters: condensedChapters.map((c) => ({
        title: c.title,
        prose: c.prose,
        sourceChapterIndex: c.sourceChapterIndex,
        sourceChapterTitle: c.sourceChapterTitle,
        sections: c.sections,
      })),
      partial,
      percent,
      updatedAt: Date.now(),
    };
    onCheckpoint?.(cp);
    return cp;
  };

  const handlePauseOrAbort = (cp: CondenseCheckpoint): never => {
    if (pause?.isPauseRequested()) {
      report({ phase: "PAUSED", percent: cp.percent, message: "Paused" });
      throw new CondensePausedError(cp);
    }
    assertNotAborted(signal);
    throw new Error("unexpected_stop");
  };

  for (let i = startChapterListIndex; i < chapters.length; i++) {
    try {
      assertRunnable(signal, pause);
    } catch (e) {
      const cp = emitCheckpoint(
        resume?.partial && resume.partial.chapterListIndex === i
          ? resume.partial
          : undefined,
        10 + Math.floor((i / chapterCount) * 78),
      );
      handlePauseOrAbort(cp);
    }

    const ch = chapters[i]!;
    const alloc = allocations.find((a) => a.chapterIndex === ch.index) ?? {
      chapterIndex: ch.index,
      title: ch.title,
      originalWords: ch.wordCount,
      targetWords: Math.max(40, Math.round(targetWords / chapterCount)),
    };

    const basePct = 10 + Math.floor((i / chapterCount) * 78);
    report({
      phase: "CONDENSING",
      percent: basePct,
      message: `Condensing chapter ${i + 1} / ${chapterCount}`,
      chapterIndex: i,
      chapterCount,
    });

    // Resume partial chapter at section level.
    const resumingPartial =
      matchesResume(resume) &&
      resume!.partial &&
      resume!.partial.chapterListIndex === i &&
      condensedChapters.length === i
        ? resume!.partial
        : null;

    // Already short enough — keep as-is (unless mid-section resume), but never
    // let early-keep blow past the remaining global word budget.
    const usedWords = condensedChapters.reduce(
      (s, d) => s + countWords(d.prose),
      0,
    );
    const remainingBudget = Math.max(0, targetWords - usedWords);
    const fitsAllocation = ch.wordCount <= alloc.targetWords * 1.08;
    const fitsRemaining =
      ch.wordCount <= Math.max(alloc.targetWords, remainingBudget) * 1.15;
    if (!resumingPartial && fitsAllocation && fitsRemaining) {
      condensedChapters.push({
        title: ch.title,
        prose: ch.text.trim(),
        sourceChapterIndex: ch.index,
        sourceChapterTitle: ch.title,
        sections: [{ sectionIndex: 0, sourceCharStart: 0, sourceCharEnd: ch.text.length }],
      });
      emitCheckpoint(undefined, basePct + 1);
      continue;
    }

    // Tiny stub budget — extractive one-liner rather than full AI pass.
    if (!resumingPartial && alloc.targetWords > 0 && alloc.targetWords < 16) {
      condensedChapters.push({
        title: ch.title,
        prose: extractiveCondense(ch.text, Math.max(8, alloc.targetWords), {
          contentKind: contentKindUsed,
          mode: modeUsed,
        }),
        sourceChapterIndex: ch.index,
        sourceChapterTitle: ch.title,
        sections: [{ sectionIndex: 0, sourceCharStart: 0, sourceCharEnd: ch.text.length }],
      });
      emitCheckpoint(undefined, basePct + 1);
      continue;
    }

    const sections = splitIntoSections(ch.text);
    const sectionSpans = mapSectionSpans(ch.text, sections);
    const sectionFloor = Math.max(
      8,
      Math.min(30, Math.floor(alloc.targetWords / Math.max(1, sections.length)) || 8),
    );
    const sectionTargets =
      resumingPartial?.sectionTargets ??
      sections.map((sec) => {
        const w = countWords(sec);
        const share = ch.wordCount > 0 ? w / ch.wordCount : 1 / sections.length;
        return Math.max(sectionFloor, Math.round(alloc.targetWords * share));
      });

    const parts: string[] = resumingPartial
      ? [...resumingPartial.sectionParts]
      : [];
    const doneMaps: CondenseSectionMapEntry[] = resumingPartial
      ? [...resumingPartial.sectionMaps]
      : [];
    const startSec = resumingPartial?.nextSectionIndex ?? 0;

    for (let s = startSec; s < sections.length; s++) {
      try {
        assertRunnable(signal, pause);
      } catch {
        const cp = emitCheckpoint(
          {
            chapterListIndex: i,
            sourceChapterIndex: ch.index,
            title: ch.title,
            sectionParts: parts,
            sectionMaps: doneMaps,
            nextSectionIndex: s,
            sectionCount: sections.length,
            sectionTargets,
          },
          basePct + Math.floor((s / Math.max(1, sections.length)) * 4),
        );
        handlePauseOrAbort(cp);
      }

      const sec = sections[s]!;
      const tw = sectionTargets[s]!;
      let part: string;
      if (countWords(sec) <= tw * 1.08) {
        part = sec.trim();
      } else {
        part = await condenseSectionText(provider, {
          bookTitle: input.sourceBook.title,
          chapterTitle: ch.title,
          sectionText: sec,
          targetWords: tw,
          preferredLanguage: input.preferredLanguage,
          mode: modeUsed,
          contentKind: contentKindUsed,
        });
      }
      parts.push(part);
      doneMaps.push(sectionSpans[s] ?? {
        sectionIndex: s,
        sourceCharStart: 0,
        sourceCharEnd: sec.length,
      });

      emitCheckpoint(
        {
          chapterListIndex: i,
          sourceChapterIndex: ch.index,
          title: ch.title,
          sectionParts: parts,
          sectionMaps: doneMaps,
          nextSectionIndex: s + 1,
          sectionCount: sections.length,
          sectionTargets,
        },
        basePct + Math.floor(((s + 1) / Math.max(1, sections.length)) * 4),
      );
    }

    condensedChapters.push({
      title: ch.title,
      prose: parts.join("\n\n").trim(),
      sourceChapterIndex: ch.index,
      sourceChapterTitle: ch.title,
      sections: doneMaps,
    });
    emitCheckpoint(undefined, basePct + 4);

    await Promise.resolve();
  }

  try {
    assertRunnable(signal, pause);
  } catch {
    handlePauseOrAbort(emitCheckpoint(undefined, 88));
  }
  report({ phase: "CONTINUITY", percent: 90, message: "Continuity pass" });

  const continuity = await applyContinuityPass(
    provider,
    condensedChapters.map((c) => ({ title: c.title, prose: c.prose })),
    {
      bookTitle: input.sourceBook.title,
      preferredLanguage: input.preferredLanguage,
      signal,
    },
  );

  // Re-attach mapping metadata after continuity prose edits.
  const finalDrafts: Draft[] = continuity.chapters.map((c, idx) => ({
    title: c.title,
    prose: c.prose,
    sourceChapterIndex: condensedChapters[idx]!.sourceChapterIndex,
    sourceChapterTitle: condensedChapters[idx]!.sourceChapterTitle,
    sections: condensedChapters[idx]!.sections,
  }));

  try {
    assertRunnable(signal, pause);
  } catch {
    // Continuity done — keep chapter drafts in checkpoint for resume into assemble.
    const cp = emitCheckpoint(undefined, 92);
    // Overwrite condensed with continuity-adjusted prose for resume.
    cp.condensedChapters = finalDrafts.map((c) => ({
      title: c.title,
      prose: c.prose,
      sourceChapterIndex: c.sourceChapterIndex,
      sourceChapterTitle: c.sourceChapterTitle,
      sections: c.sections,
    }));
    onCheckpoint?.(cp);
    handlePauseOrAbort(cp);
  }
  report({ phase: "ASSEMBLING", percent: 94, message: "Assembling abridged edition" });

  const sourceMap = buildSourceMap(
    input.sourceBook.id,
    finalDrafts,
  );

  const normalized = assembleAbridgedBook({
    sourceBook: input.sourceBook,
    chapters: finalDrafts.map((c) => ({ title: c.title, prose: c.prose })),
    targetWords,
    mode: modeUsed,
    sourceMap,
  });

  const resultWords = finalDrafts.reduce((s, c) => s + countWords(c.prose), 0);

  report({ phase: "COMPLETED", percent: 100, message: "Completed" });

  return {
    normalized,
    targetWords,
    resultWords,
    allocations,
    modeUsed,
    contentKindUsed,
    sourceMap,
    continuityNotes: continuity.notes,
  };
}
