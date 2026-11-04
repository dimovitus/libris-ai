import type { BookDna } from "@libris/core";

export const STUDIO_GENRES = [
  "Fantasy",
  "Dark Fantasy",
  "Sci-Fi",
  "Horror",
  "Thriller",
  "Mystery",
  "Romance",
  "Drama",
  "Adventure",
  "Literary Fiction",
] as const;

export const STUDIO_ENDINGS = [
  "Happy",
  "Bittersweet",
  "Tragic",
  "Open",
  "Twist",
  "Hopeful",
] as const;

export const STUDIO_POVS = [
  "Third person limited",
  "First person",
  "Third person omniscient",
] as const;

export type StudioLengthId = "short_story" | "novella";

export const STUDIO_LENGTHS: Record<
  StudioLengthId,
  { label: string; targetChapters: number; targetWords: number }
> = {
  short_story: { label: "Short story", targetChapters: 3, targetWords: 3500 },
  novella: { label: "Novella", targetChapters: 6, targetWords: 12_000 },
};

export const BASIC_TONE_KEYS = [
  "darkness",
  "hope",
  "tension",
  "humor",
  "mystery",
] as const;

export type BasicToneKey = (typeof BASIC_TONE_KEYS)[number];

export function defaultBookDna(partial?: Partial<BookDna>): BookDna {
  return {
    genres: partial?.genres?.length ? [...partial.genres] : ["Fantasy"],
    subgenres: partial?.subgenres ? [...partial.subgenres] : [],
    tone: {
      darkness: 40,
      hope: 50,
      tension: 55,
      humor: 20,
      mystery: 45,
      ...(partial?.tone ?? {}),
    },
    writing: {
      pacing: 60,
      description: 50,
      dialogue: 55,
      ...(partial?.writing ?? {}),
    },
    pov: partial?.pov ?? "Third person limited",
    ending: partial?.ending ?? "Bittersweet",
    targetWords: partial?.targetWords ?? STUDIO_LENGTHS.short_story.targetWords,
    targetChapters:
      partial?.targetChapters ?? STUDIO_LENGTHS.short_story.targetChapters,
    contentIntensity: partial?.contentIntensity
      ? { ...partial.contentIntensity }
      : undefined,
    endingSliders: partial?.endingSliders
      ? { ...partial.endingSliders }
      : undefined,
  };
}

export function lengthIdFromDna(dna: BookDna): StudioLengthId {
  const chapters = dna.targetChapters ?? 3;
  return chapters >= 5 ? "novella" : "short_story";
}

export function applyLengthPreset(dna: BookDna, length: StudioLengthId): BookDna {
  const preset = STUDIO_LENGTHS[length];
  return {
    ...dna,
    targetChapters: preset.targetChapters,
    targetWords: preset.targetWords,
  };
}

/** Compact DNA block for generation prompts (structured, not chat history). */
export function formatBookDnaForPrompt(dna: BookDna): string {
  const tone = Object.entries(dna.tone)
    .map(([k, v]) => `${k}=${Math.round(Number(v))}`)
    .join(", ");
  const writing = Object.entries(dna.writing)
    .map(([k, v]) => `${k}=${Math.round(Number(v))}`)
    .join(", ");
  const lines = [
    `Genres: ${dna.genres.join(", ") || "unspecified"}`,
    dna.subgenres.length ? `Subgenres: ${dna.subgenres.join(", ")}` : null,
    `Tone: ${tone || "balanced"}`,
    `Writing: ${writing || "balanced"}`,
    dna.pov ? `POV: ${dna.pov}` : null,
    dna.ending ? `Ending: ${dna.ending}` : null,
    dna.targetWords ? `Target words (~): ${dna.targetWords}` : null,
    dna.targetChapters ? `Target chapters: ${dna.targetChapters}` : null,
  ];
  return lines.filter(Boolean).join("\n");
}
