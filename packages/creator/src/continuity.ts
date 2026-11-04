import type { AiProvider } from "@libris/ai";
import type { BookDna, BookPlot, WorldBible } from "@libris/core";
import { formatBookDnaForPrompt } from "./book-dna.js";
import { formatChapterPlotForPrompt } from "./plot.js";
import { formatWorldBibleForPrompt } from "./world-bible.js";
import { studioReadingContext } from "./context.js";
import { clip, parseJsonObject } from "./json.js";

export interface ContinuityFactSeed {
  text: string;
  chapterIndex: number;
}

export interface ContinuityEventSeed {
  summary: string;
  chapterIndex: number;
}

/** Wave 4D — categorized continuity / editorial findings. */
export type ContinuityIssueKind =
  | "canon"
  | "timeline"
  | "character"
  | "world"
  | "plot"
  | "editorial";

export type ContinuityIssueSeverity = "warn" | "info";

export interface ContinuityIssue {
  id: string;
  kind: ContinuityIssueKind;
  severity: ContinuityIssueSeverity;
  detail: string;
  /** Optional fix hint for the Fix Continuity rewrite. */
  suggestion?: string;
}

export interface ContinuityCheckInput {
  title: string;
  chapterTitle: string;
  chapterIndex: number;
  chapterProse: string;
  facts: ContinuityFactSeed[];
  events: ContinuityEventSeed[];
  castNames?: string[];
  preferredLanguage?: string;
  premise?: string;
  dna?: BookDna | null;
  worldBible?: WorldBible | null;
  bookPlot?: BookPlot | null;
}

export interface ContinuityCheckResult {
  ok: boolean;
  issues: ContinuityIssue[];
  /** Suggested facts established by this chapter (caller may persist). */
  newFacts: ContinuityFactSeed[];
  newEvents: ContinuityEventSeed[];
  /** Soft unresolved threads / foreshadowing to carry forward. */
  openThreads: string[];
  mocked?: boolean;
}

export interface FixContinuityInput extends ContinuityCheckInput {
  issues: ContinuityIssue[];
}

export interface FixContinuityResult {
  prose: string;
  notes: string[];
  mocked?: boolean;
}

export interface EditorialPassInput {
  title: string;
  chapterTitle: string;
  chapterIndex: number;
  chapterProse: string;
  dna?: BookDna | null;
  premise?: string;
  preferredLanguage?: string;
  continuityNotes?: string;
}

export interface EditorialPassResult {
  prose: string;
  notes: string[];
  mocked?: boolean;
}

const ISSUE_KINDS: ContinuityIssueKind[] = [
  "canon",
  "timeline",
  "character",
  "world",
  "plot",
  "editorial",
];

function issueId(kind: ContinuityIssueKind, index: number): string {
  return `${kind}-${index}`;
}

function normalizeKind(raw: unknown): ContinuityIssueKind {
  const k = String(raw ?? "").trim().toLowerCase();
  return (ISSUE_KINDS as string[]).includes(k) ? (k as ContinuityIssueKind) : "canon";
}

function normalizeSeverity(raw: unknown): ContinuityIssueSeverity {
  return String(raw ?? "").toLowerCase() === "info" ? "info" : "warn";
}

function parseIssues(raw: unknown): ContinuityIssue[] {
  if (!Array.isArray(raw)) return [];
  const out: ContinuityIssue[] = [];
  for (let i = 0; i < raw.length && out.length < 12; i++) {
    const row = raw[i];
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    const detail = String(rec.detail ?? "").trim();
    if (!detail) continue;
    const kind = normalizeKind(rec.kind);
    const suggestion = String(rec.suggestion ?? "").trim();
    out.push({
      id: String(rec.id ?? "").trim() || issueId(kind, i),
      kind,
      severity: normalizeSeverity(rec.severity),
      detail: clip(detail, 320),
      suggestion: suggestion ? clip(suggestion, 240) : undefined,
    });
  }
  return out;
}

function parseSeeds(
  raw: unknown,
  chapterIndex: number,
  field: "text" | "summary",
  limit: number,
  maxLen: number,
): ContinuityFactSeed[] | ContinuityEventSeed[] {
  if (!Array.isArray(raw)) return [];
  const out: Array<{ text?: string; summary?: string; chapterIndex: number }> = [];
  for (const row of raw.slice(0, limit)) {
    if (!row || typeof row !== "object") continue;
    const value = String((row as Record<string, unknown>)[field] ?? "").trim();
    if (!value) continue;
    if (field === "text") {
      out.push({ text: clip(value, maxLen), chapterIndex });
    } else {
      out.push({ summary: clip(value, maxLen), chapterIndex });
    }
  }
  return out as ContinuityFactSeed[] | ContinuityEventSeed[];
}

function parseOpenThreads(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((row) => String(row ?? "").trim())
    .filter(Boolean)
    .slice(0, 6)
    .map((t) => clip(t, 200));
}

function fallbackSeeds(input: ContinuityCheckInput): {
  newFacts: ContinuityFactSeed[];
  newEvents: ContinuityEventSeed[];
} {
  const snippet = clip(input.chapterProse.replace(/\s+/g, " "), 160);
  return {
    newFacts: snippet
      ? [{ text: `${input.chapterTitle}: ${snippet}`, chapterIndex: input.chapterIndex }]
      : [],
    newEvents: [
      {
        summary: clip(`${input.chapterTitle} advances the story.`, 200),
        chapterIndex: input.chapterIndex,
      },
    ],
  };
}

/** Offline / mock: structural heuristics only (no paid API). */
function heuristicFallback(input: ContinuityCheckInput): ContinuityCheckResult {
  const issues: ContinuityIssue[] = [];
  const proseLower = input.chapterProse.toLowerCase();
  const seeds = fallbackSeeds(input);

  const lockedRules =
    input.worldBible?.rules.filter((r) => r.locked && r.text.trim()).slice(0, 8) ?? [];
  for (let i = 0; i < lockedRules.length; i++) {
    const rule = lockedRules[i]!;
    const needle = rule.text.trim().toLowerCase().slice(0, 48);
    if (needle.length < 12) continue;
    // Soft signal: draft never mentions a locked rule's key phrase — info only.
    if (!proseLower.includes(needle.slice(0, 18))) {
      issues.push({
        id: issueId("world", i),
        kind: "world",
        severity: "info",
        detail: `Locked world rule not clearly reflected: ${clip(rule.text, 160)}`,
        suggestion: "Weave the locked rule into a concrete beat without breaking it.",
      });
    }
  }

  if (input.castNames?.length) {
    const mentioned = input.castNames.filter((n) =>
      proseLower.includes(n.trim().toLowerCase()),
    );
    if (mentioned.length === 0 && input.chapterProse.length > 80) {
      issues.push({
        id: issueId("character", 0),
        kind: "character",
        severity: "info",
        detail: "Cast names from continuity seed are not named in this draft.",
        suggestion: "Name at least one established character if they should appear.",
      });
    }
  }

  const warnCount = issues.filter((i) => i.severity === "warn").length;
  return {
    ok: warnCount === 0,
    issues,
    newFacts: seeds.newFacts,
    newEvents: seeds.newEvents,
    openThreads: [],
    mocked: true,
  };
}

function buildContextBlocks(input: ContinuityCheckInput): string {
  const factsBlock =
    input.facts.length === 0
      ? "(none yet)"
      : input.facts
          .slice(0, 40)
          .map((f) => `- [ch ${f.chapterIndex + 1}] ${f.text}`)
          .join("\n");
  const eventsBlock =
    input.events.length === 0
      ? "(none yet)"
      : input.events
          .slice(0, 40)
          .map((e) => `- [ch ${e.chapterIndex + 1}] ${e.summary}`)
          .join("\n");
  const cast =
    input.castNames && input.castNames.length
      ? input.castNames.slice(0, 24).join(", ")
      : "(none)";
  const world = formatWorldBibleForPrompt(input.worldBible);
  const plot = formatChapterPlotForPrompt(input.bookPlot, input.chapterIndex);
  const dna = input.dna ? formatBookDnaForPrompt(input.dna) : "";

  return [
    `Book: ${input.title}`,
    input.premise ? `Premise: ${clip(input.premise, 400)}` : "",
    `Chapter ${input.chapterIndex + 1}: ${input.chapterTitle}`,
    `Cast: ${cast}`,
    "",
    "Existing Canon facts:",
    factsBlock,
    "",
    "Existing Timeline:",
    eventsBlock,
    world,
    plot,
    dna ? `Book DNA:\n${dna}` : "",
    "",
    "New chapter draft:",
    clip(input.chapterProse, 7000),
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Wave 4D — full editorial continuity check.
 * Compares draft vs Canon, Timeline, cast, World Bible (esp. locked rules), and Plot.
 */
export async function checkContinuityFull(
  provider: AiProvider,
  input: ContinuityCheckInput,
): Promise<ContinuityCheckResult> {
  const lang = input.preferredLanguage === "ru" ? "Russian" : "English";
  const systemPrompt = `You are the Continuity + Editorial engine for Libris Book Studio (Wave 4D).
Compare the new chapter draft against Canon, Timeline, cast, World Bible hard rules, and Plot.
Return JSON only:
{"ok":true,"issues":[{"id":"…","kind":"canon|timeline|character|world|plot|editorial","severity":"warn|info","detail":"…","suggestion":"…"}],"newFacts":[{"text":"…","chapterIndex":0}],"newEvents":[{"summary":"…","chapterIndex":0}],"openThreads":["…"]}
Rules:
- kind=canon: contradicts established facts.
- kind=timeline: order / causality breaks.
- kind=character: voice, knowledge, or cast inconsistency.
- kind=world: World Bible places/factions/LOCKED rules broken.
- kind=plot: misses required scene goal/turn/locked beats.
- kind=editorial: prose clarity / DNA tone drift (info preferred).
- Flag clear contradictions as severity=warn; soft notes as info.
- Prefer sparse newFacts / newEvents (durable beats).
- openThreads: unresolved foreshadowing / hanging questions (max 4).
- chapterIndex for new items must be ${input.chapterIndex}.
- Issue details and suggestions in ${lang}.
- If nothing conflicts, ok=true and issues=[].`;

  const res = await provider.chat({
    systemPrompt,
    messages: [{ role: "user", content: buildContextBlocks(input) }],
    context: studioReadingContext(input.title, input.preferredLanguage),
  });

  if (res.mocked) return heuristicFallback(input);

  try {
    const obj = parseJsonObject(res.content);
    const issues = parseIssues(obj.issues);
    const seeds = fallbackSeeds(input);
    const newFacts = parseSeeds(obj.newFacts, input.chapterIndex, "text", 8, 400) as ContinuityFactSeed[];
    const newEvents = parseSeeds(
      obj.newEvents,
      input.chapterIndex,
      "summary",
      6,
      280,
    ) as ContinuityEventSeed[];
    const openThreads = parseOpenThreads(obj.openThreads);
    const warnCount = issues.filter((i) => i.severity === "warn").length;
    const ok = obj.ok !== false && warnCount === 0;
    return {
      ok,
      issues,
      newFacts: newFacts.length ? newFacts : seeds.newFacts,
      newEvents: newEvents.length ? newEvents : seeds.newEvents,
      openThreads,
    };
  } catch {
    return heuristicFallback(input);
  }
}

/**
 * Continuity check lite (Wave 4A) — thin alias over full check for callers.
 * Prefer checkContinuityFull in Studio write loop.
 */
export async function checkContinuityLite(
  provider: AiProvider,
  input: ContinuityCheckInput,
): Promise<ContinuityCheckResult> {
  return checkContinuityFull(provider, input);
}

/**
 * Rewrite chapter prose to resolve flagged continuity issues (Fix / Accept path).
 */
export async function fixContinuityIssues(
  provider: AiProvider,
  input: FixContinuityInput,
): Promise<FixContinuityResult> {
  const lang = input.preferredLanguage === "ru" ? "Russian" : "English";
  const warnIssues = input.issues.filter((i) => i.severity === "warn");
  const target = warnIssues.length ? warnIssues : input.issues.slice(0, 6);

  if (!target.length) {
    return { prose: input.chapterProse, notes: [] };
  }

  const issueBlock = target
    .map(
      (iss, i) =>
        `${i + 1}. [${iss.kind}/${iss.severity}] ${iss.detail}${
          iss.suggestion ? ` → ${iss.suggestion}` : ""
        }`,
    )
    .join("\n");

  const systemPrompt = `You are a continuity editor for Libris Book Studio.
Rewrite the chapter to resolve the listed continuity issues while preserving voice and DNA.
Return JSON only: {"prose":"…","notes":["what you fixed…"]}
Rules:
- Keep roughly the same length and chapter title intent.
- Resolve every warn issue; honor locked World Bible rules and Plot beats.
- Do not invent a new plot; repair contradictions.
- Prose and notes in ${lang}.
- notes: 1–4 short bullets.`;

  const userContent = [
    buildContextBlocks(input),
    "",
    "Issues to fix:",
    issueBlock,
  ].join("\n");

  const res = await provider.chat({
    systemPrompt,
    messages: [{ role: "user", content: userContent }],
    context: studioReadingContext(input.title, input.preferredLanguage),
  });

  if (res.mocked) {
    const note =
      lang === "Russian"
        ? "Черновик слегка скорректирован под непрерывность (mock)."
        : "Draft lightly adjusted for continuity (mock).";
    const patched = [
      input.chapterProse.trim(),
      "",
      lang === "Russian"
        ? "— Правка непрерывности: противоречия сглажены, locked-правила мира соблюдены."
        : "— Continuity fix: contradictions smoothed; locked world rules honored.",
    ].join("\n");
    return { prose: patched, notes: [note], mocked: true };
  }

  try {
    const obj = parseJsonObject(res.content);
    const prose = String(obj.prose ?? "").trim();
    const notesRaw = Array.isArray(obj.notes) ? obj.notes : [];
    const notes = notesRaw
      .map((n) => String(n ?? "").trim())
      .filter(Boolean)
      .slice(0, 6)
      .map((n) => clip(n, 200));
    if (!prose) return { prose: input.chapterProse, notes: [] };
    return { prose: clip(prose, 24000), notes };
  } catch {
    return { prose: input.chapterProse, notes: [] };
  }
}

/**
 * Editorial pass — DNA-aligned prose polish after continuity is clean enough.
 */
export async function runEditorialPass(
  provider: AiProvider,
  input: EditorialPassInput,
): Promise<EditorialPassResult> {
  const lang = input.preferredLanguage === "ru" ? "Russian" : "English";
  const dna = input.dna ? formatBookDnaForPrompt(input.dna) : "";

  const systemPrompt = `You are a fiction editor for Libris Book Studio (editorial pass).
Polish the chapter for clarity, rhythm, and Book DNA tone — without changing plot facts.
Return JSON only: {"prose":"…","notes":["…"]}
Rules:
- Preserve events, names, and continuity-critical facts.
- Tighten weak sentences; improve dialogue tags sparingly.
- Match genre/tone/POV from Book DNA.
- Prose and notes in ${lang}.
- notes: 1–4 short editorial observations.`;

  const userContent = [
    `Book: ${input.title}`,
    input.premise ? `Premise: ${clip(input.premise, 400)}` : "",
    `Chapter ${input.chapterIndex + 1}: ${input.chapterTitle}`,
    dna ? `Book DNA:\n${dna}` : "",
    input.continuityNotes
      ? `Continuity to preserve:\n${clip(input.continuityNotes, 2000)}`
      : "",
    "",
    "Draft:",
    clip(input.chapterProse, 7000),
  ]
    .filter(Boolean)
    .join("\n");

  const res = await provider.chat({
    systemPrompt,
    messages: [{ role: "user", content: userContent }],
    context: studioReadingContext(input.title, input.preferredLanguage),
  });

  if (res.mocked) {
    const note =
      lang === "Russian"
        ? "Редакторская правка (mock): ритм и тон слегка выровнены."
        : "Editorial pass (mock): rhythm and tone lightly aligned.";
    const patched = [
      input.chapterProse.trim(),
      "",
      lang === "Russian"
        ? "— Редакторская правка: фразы уплотнены под Book DNA."
        : "— Editorial: lines tightened toward Book DNA.",
    ].join("\n");
    return { prose: patched, notes: [note], mocked: true };
  }

  try {
    const obj = parseJsonObject(res.content);
    const prose = String(obj.prose ?? "").trim();
    const notesRaw = Array.isArray(obj.notes) ? obj.notes : [];
    const notes = notesRaw
      .map((n) => String(n ?? "").trim())
      .filter(Boolean)
      .slice(0, 6)
      .map((n) => clip(n, 200));
    if (!prose) return { prose: input.chapterProse, notes: [] };
    return { prose: clip(prose, 24000), notes };
  } catch {
    return { prose: input.chapterProse, notes: [] };
  }
}

/** Format Canon + Timeline for generation prompts. */
export function formatContinuityForPrompt(
  facts: ContinuityFactSeed[],
  events: ContinuityEventSeed[],
  castNames?: string[],
  openThreads?: string[],
): string {
  const parts: string[] = [];
  if (castNames?.length) parts.push(`Cast: ${castNames.slice(0, 24).join(", ")}`);
  if (facts.length) {
    parts.push(
      "Facts:\n" +
        facts
          .slice(0, 30)
          .map((f) => `- [ch ${f.chapterIndex + 1}] ${f.text}`)
          .join("\n"),
    );
  }
  if (events.length) {
    parts.push(
      "Timeline:\n" +
        events
          .slice(0, 30)
          .map((e) => `- [ch ${e.chapterIndex + 1}] ${e.summary}`)
          .join("\n"),
    );
  }
  if (openThreads?.length) {
    parts.push(
      "Open threads:\n" + openThreads.slice(0, 8).map((t) => `- ${t}`).join("\n"),
    );
  }
  return parts.join("\n\n");
}
