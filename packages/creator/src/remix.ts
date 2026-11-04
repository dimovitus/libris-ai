import type { BookDna, RemixDimension } from "@libris/core";
import type { AiProvider } from "@libris/ai";
import { formatBookDnaForPrompt } from "./book-dna.js";
import { studioReadingContext } from "./context.js";
import { clip } from "./json.js";
import type { ChapterDraft } from "./generation.js";

/** Tone / style presets used by Studio Done remix UI (Wave 4E). */
export const REMIX_TONE_PRESETS = {
  darker: {
    label: "Darker",
    shift: { darkness: 25, hope: -20, tension: 15 },
  },
  lighter: {
    label: "Lighter",
    shift: { darkness: -20, hope: 25, tension: -10 },
  },
} as const;

export type RemixTonePresetId = keyof typeof REMIX_TONE_PRESETS;

export const REMIX_STYLE_PRESETS = {
  denser: {
    label: "Denser prose",
    shift: { description: 25, pacing: -15, dialogue: -10 },
  },
  snappier: {
    label: "Snappier",
    shift: { pacing: 25, description: -20, dialogue: 10 },
  },
  dialogue_heavy: {
    label: "Dialogue-heavy",
    shift: { dialogue: 30, description: -15, pacing: 10 },
  },
} as const;

export type RemixStylePresetId = keyof typeof REMIX_STYLE_PRESETS;

export interface RemixSpec {
  dimension: RemixDimension;
  /** Absolute tone deltas merged into DNA (tone remix). */
  toneShift?: Record<string, number>;
  /** Absolute writing deltas merged into DNA (style remix). */
  writingShift?: Record<string, number>;
  /** Target POV string (pov remix). */
  pov?: string;
  /** Target ending string (ending remix). */
  ending?: string;
  /** Short label for library title / version row. */
  detailLabel?: string;
}

export interface RemixBranchInput {
  title: string;
  premise: string;
  dna: BookDna;
  chapters: ChapterDraft[];
  spec: RemixSpec;
  preferredLanguage?: string;
}

/** @deprecated Use RemixBranchInput — kept for Wave 4 thin callers. */
export interface RemixToneInput {
  title: string;
  premise: string;
  dna: BookDna;
  toneShift: Record<string, number>;
  chapters: ChapterDraft[];
  preferredLanguage?: string;
}

function clampTone(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function mergeShift(
  base: Record<string, number>,
  shift: Record<string, number> | undefined,
): Record<string, number> {
  if (!shift) return { ...base };
  const out = { ...base };
  for (const [k, v] of Object.entries(shift)) {
    out[k] = clampTone((out[k] ?? 50) + Number(v));
  }
  return out;
}

/** Apply remix spec onto DNA (non-destructive copy). */
export function applyRemixToDna(dna: BookDna, spec: RemixSpec): BookDna {
  switch (spec.dimension) {
    case "tone":
      return {
        ...dna,
        tone: mergeShift(dna.tone, spec.toneShift),
      };
    case "style":
      return {
        ...dna,
        writing: mergeShift(dna.writing, spec.writingShift),
      };
    case "pov":
      return {
        ...dna,
        pov: (spec.pov ?? dna.pov ?? "Third person limited").trim(),
      };
    case "ending":
      return {
        ...dna,
        ending: (spec.ending ?? dna.ending ?? "Bittersweet").trim(),
      };
    default:
      return { ...dna };
  }
}

export function applyToneShift(dna: BookDna, toneShift: Record<string, number>): BookDna {
  return {
    ...dna,
    tone: { ...dna.tone, ...toneShift },
  };
}

export function remixDetailLabel(spec: RemixSpec): string {
  if (spec.detailLabel?.trim()) return spec.detailLabel.trim();
  switch (spec.dimension) {
    case "tone":
      return "tone remix";
    case "style":
      return "style remix";
    case "pov":
      return spec.pov?.trim() || "POV remix";
    case "ending":
      return spec.ending?.trim() || "ending remix";
    default:
      return "remix";
  }
}

function systemPromptFor(dimension: RemixDimension, lang: string): string {
  const base = `You are a fiction remix editor for Libris Book Studio. Language: ${lang}. Return prose only — no meta notes.`;
  switch (dimension) {
    case "tone":
      return `${base}
Rewrite the chapter to match the new Book DNA tone. Keep plot beats and facts.`;
    case "style":
      return `${base}
Rewrite the chapter to match the new writing style (pacing, description, dialogue balance). Keep plot beats, facts, and POV.`;
    case "pov":
      return `${base}
Rewrite the chapter entirely in the new point of view. Keep plot beats and facts; change pronouns, focalization, and voice as needed.`;
    case "ending":
      return `${base}
Rewrite toward the new ending type. Early chapters: light foreshadowing only. Final chapter: reshape the climax and resolution to deliver the new ending while staying consistent with prior facts.`;
    default:
      return base;
  }
}

function mockStub(ch: ChapterDraft, dimension: RemixDimension, detail: string): string {
  const tag =
    dimension === "tone"
      ? "Tone"
      : dimension === "style"
        ? "Style"
        : dimension === "pov"
          ? "POV"
          : "Ending";
  return `${ch.prose}\n\n—\n(${tag} remix stub — ${detail}. Connect Book AI for a full rewrite.)`;
}

/**
 * Full remix branch (Wave 4E) — rewrite chapter prose under a style / POV / ending / tone change.
 * Caller persists as origin: remixed + BookVersion lineage.
 */
export async function remixBookBranch(
  provider: AiProvider,
  input: RemixBranchInput,
): Promise<ChapterDraft[]> {
  const shifted = applyRemixToDna(input.dna, input.spec);
  const lang = input.preferredLanguage === "ru" ? "Russian" : "English";
  const detail = remixDetailLabel(input.spec);
  const dim = input.spec.dimension;
  const out: ChapterDraft[] = [];
  const lastIdx = Math.max(0, input.chapters.length - 1);

  for (let i = 0; i < input.chapters.length; i++) {
    const ch = input.chapters[i]!;
    const isFinale = i === lastIdx;
    const endingFocus =
      dim === "ending"
        ? isFinale
          ? "This is the FINAL chapter — deliver the new ending fully."
          : "Early chapter — only soft foreshadowing toward the new ending; do not resolve the story."
        : null;

    const systemPrompt = systemPromptFor(dim, lang);
    const userContent = [
      `Book: ${input.title}`,
      `Premise: ${clip(input.premise, 400)}`,
      `Chapter ${i + 1}/${input.chapters.length}: ${ch.title}`,
      `Remix axis: ${dim} (${detail})`,
      endingFocus,
      "",
      "Target Book DNA:",
      formatBookDnaForPrompt(shifted),
      "",
      "Original chapter:",
      clip(ch.prose, 7000),
    ]
      .filter(Boolean)
      .join("\n");

    const res = await provider.chat({
      systemPrompt,
      messages: [{ role: "user", content: userContent }],
      context: studioReadingContext(input.title, input.preferredLanguage),
    });

    const prose =
      res.mocked || res.content.trim().length < 80
        ? mockStub(ch, dim, detail)
        : res.content.trim();

    out.push({
      ...ch,
      prose,
    });
  }

  return out;
}

/**
 * Remix tone once (Wave 4 exit) — thin wrapper over remixBookBranch.
 * Caller persists as origin: remixed.
 */
export async function remixToneOnce(
  provider: AiProvider,
  input: RemixToneInput,
): Promise<ChapterDraft[]> {
  // Legacy toneShift is absolute target values — convert to deltas for remixBookBranch.
  const toneShift: Record<string, number> = {};
  for (const [k, v] of Object.entries(input.toneShift)) {
    toneShift[k] = Number(v) - (input.dna.tone[k] ?? 50);
  }
  return remixBookBranch(provider, {
    title: input.title,
    premise: input.premise,
    dna: input.dna,
    chapters: input.chapters,
    preferredLanguage: input.preferredLanguage,
    spec: {
      dimension: "tone",
      toneShift,
      detailLabel: "tone remix",
    },
  });
}
