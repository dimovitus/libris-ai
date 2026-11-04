import type {
  BookDna,
  BookPlot,
  PlotAct,
  PlotBeat,
  PlotScene,
  WorldBible,
} from "@libris/core";
import {
  createPlotActId,
  createPlotBeatId,
  createPlotSceneId,
  defaultBookPlot,
  hasBookPlotContent,
} from "@libris/core";
import type { AiProvider } from "@libris/ai";
import { formatBookDnaForPrompt } from "./book-dna.js";
import { formatWorldBibleForPrompt } from "./world-bible.js";
import { studioReadingContext } from "./context.js";
import { clip, parseJsonObject } from "./json.js";

export interface GenerateBookPlotInput {
  title: string;
  premise: string;
  dna: BookDna;
  preferredLanguage?: string;
  worldBible?: WorldBible | null;
  /** Existing draft — locked beats and named acts/scenes preserved when regenerating. */
  existing?: BookPlot | null;
  bookId?: string;
}

function collectLockedBeats(plot: BookPlot | null | undefined): PlotBeat[] {
  if (!plot) return [];
  const out: PlotBeat[] = [];
  for (const act of plot.acts) {
    for (const scene of act.scenes) {
      for (const beat of scene.beats) {
        if (beat.locked && beat.text.trim()) out.push(beat);
      }
    }
  }
  return out;
}

function fallbackBookPlot(input: GenerateBookPlotInput): BookPlot {
  const ending = input.dna.ending ?? "bittersweet";
  const premise = clip(input.premise || "A pressure that forces a choice.", 140);
  const place =
    input.worldBible?.places[0]?.name?.trim() ||
    "the threshold where the premise becomes costly";
  const base = defaultBookPlot(input.bookId ?? input.existing?.bookId ?? "");

  const act1Scenes: PlotScene[] = [
    {
      id: createPlotSceneId(),
      title: "Opening pressure",
      goal: "Establish what the protagonist wants and what the world costs.",
      conflict: "An early fracture makes staying safe impossible.",
      turningPoint: "They accept (or are forced into) the premise.",
      outcome: "The story can no longer pretend nothing changed.",
      locationHint: place,
      beats: [
        {
          id: createPlotBeatId(),
          text: `Open on: ${premise}`,
        },
        {
          id: createPlotBeatId(),
          text: "Show the cost of inaction in one concrete beat.",
        },
      ],
      chapterIndex: 0,
    },
  ];

  const middleCount = Math.max(0, Math.min(4, (input.dna.targetChapters ?? 3) - 2));
  const act2Scenes: PlotScene[] = [];
  for (let i = 0; i < Math.max(1, middleCount || 1); i++) {
    act2Scenes.push({
      id: createPlotSceneId(),
      title: i === 0 ? "Complications" : `Escalation ${i + 1}`,
      goal: "Deepen stakes and force a harder choice.",
      conflict: "Allies, factions, or rules of the world push back.",
      turningPoint: "A reveal or betrayal shifts the plan.",
      outcome: "The protagonist pays a visible price.",
      beats: [
        {
          id: createPlotBeatId(),
          text: "Escalate conflict without resolving the core question.",
        },
        {
          id: createPlotBeatId(),
          text: "Leave one thread deliberately open for later.",
        },
      ],
      chapterIndex: i + 1,
    });
  }

  const lastChapter = Math.max(1, (input.dna.targetChapters ?? 3) - 1);
  const act3Scenes: PlotScene[] = [
    {
      id: createPlotSceneId(),
      title: "Reckoning",
      goal: "Force the ending choice the DNA promised.",
      conflict: "The cost of winning (or losing) becomes personal.",
      turningPoint: "No clean escape remains.",
      outcome: `Arrive at a ${ending} close.`,
      beats: [
        {
          id: createPlotBeatId(),
          text: `Deliver a ${ending} ending — earned, not sudden.`,
        },
        {
          id: createPlotBeatId(),
          text: "Close the through-line; leave at most one intentional echo.",
        },
      ],
      chapterIndex: lastChapter,
    },
  ];

  return {
    ...base,
    summary: `${premise} The path runs through pressure, cost, and a ${ending} reckoning.`,
    acts: [
      {
        id: createPlotActId(),
        title: "Act I — Setup",
        summary: "Introduce world, want, and the first irreversible step.",
        scenes: act1Scenes,
      },
      {
        id: createPlotActId(),
        title: "Act II — Confrontation",
        summary: "Escalate conflict; deepen character and world pressure.",
        scenes: act2Scenes,
      },
      {
        id: createPlotActId(),
        title: "Act III — Resolution",
        summary: `Bring the story to a ${ending} close.`,
        scenes: act3Scenes,
      },
    ],
    updatedAt: Date.now(),
  };
}

function normalizeBeats(raw: unknown, locked: PlotBeat[]): PlotBeat[] {
  const fromAi: PlotBeat[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const text = String(o.text ?? "").trim();
      if (!text) continue;
      fromAi.push({
        id: String(o.id ?? "").trim() || createPlotBeatId(),
        text: clip(text, 220),
        locked: o.locked === true ? true : undefined,
      });
    }
  }
  if (!locked.length) return fromAi.slice(0, 5);
  const texts = new Set(locked.map((b) => b.text.toLowerCase()));
  const merged = [...locked];
  for (const b of fromAi) {
    if (texts.has(b.text.toLowerCase())) continue;
    merged.push(b);
    if (merged.length >= 5) break;
  }
  return merged;
}

function normalizeScenes(raw: unknown, lockedBeats: PlotBeat[]): PlotScene[] {
  const scenes: PlotScene[] = [];
  if (!Array.isArray(raw)) return scenes;
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const title = String(o.title ?? "").trim();
    if (!title) continue;
    const chapterIndex =
      typeof o.chapterIndex === "number" && Number.isFinite(o.chapterIndex)
        ? Math.max(0, Math.floor(o.chapterIndex))
        : undefined;
    scenes.push({
      id: String(o.id ?? "").trim() || createPlotSceneId(),
      title: clip(title, 80),
      goal: o.goal != null ? clip(String(o.goal), 180) || undefined : undefined,
      conflict: o.conflict != null ? clip(String(o.conflict), 180) || undefined : undefined,
      turningPoint:
        o.turningPoint != null ? clip(String(o.turningPoint), 180) || undefined : undefined,
      outcome: o.outcome != null ? clip(String(o.outcome), 180) || undefined : undefined,
      locationHint:
        o.locationHint != null ? clip(String(o.locationHint), 60) || undefined : undefined,
      beats: normalizeBeats(o.beats, lockedBeats),
      chapterIndex,
    });
    if (scenes.length >= 8) break;
  }
  return scenes;
}

function normalizeActs(raw: unknown, lockedBeats: PlotBeat[]): PlotAct[] {
  const acts: PlotAct[] = [];
  if (!Array.isArray(raw)) return acts;
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const title = String(o.title ?? "").trim();
    if (!title) continue;
    acts.push({
      id: String(o.id ?? "").trim() || createPlotActId(),
      title: clip(title, 80),
      summary: clip(String(o.summary ?? "").trim() || "Advances the through-line.", 280),
      scenes: normalizeScenes(o.scenes, lockedBeats),
    });
    if (acts.length >= 4) break;
  }
  return acts;
}

function mergeWithExisting(generated: BookPlot, existing: BookPlot | null | undefined): BookPlot {
  if (!existing || !hasBookPlotContent(existing)) return generated;
  const locked = collectLockedBeats(existing);
  if (!locked.length && existing.acts.length === 0) return generated;

  // Prefer AI structure but re-apply locked beats into first scene that has room,
  // and keep user act/scene titles when ids match.
  if (!locked.length) {
    return {
      ...generated,
      summary: existing.summary.trim() || generated.summary,
    };
  }

  const acts = generated.acts.map((act, ai) => {
    const prev = existing.acts[ai];
    return {
      ...act,
      title: prev?.title.trim() || act.title,
      summary: prev?.summary.trim() || act.summary,
      scenes: act.scenes.map((scene, si) => {
        const prevScene = prev?.scenes[si];
        return {
          ...scene,
          title: prevScene?.title.trim() || scene.title,
          beats: normalizeBeats(scene.beats, locked),
        };
      }),
    };
  });

  return {
    ...generated,
    summary: existing.summary.trim() || generated.summary,
    acts,
  };
}

/**
 * Compact Plot engine for Studio 4C — acts / scenes / beats.
 * User-locked beats survive regenerate. No node-editor canvas.
 */
export async function generateBookPlot(
  provider: AiProvider,
  input: GenerateBookPlotInput,
): Promise<BookPlot> {
  const lang = input.preferredLanguage === "ru" ? "Russian" : "English";
  const chaptersWanted = Math.max(2, Math.min(8, input.dna.targetChapters ?? 3));
  const lockedBeats = collectLockedBeats(input.existing);
  const world = formatWorldBibleForPrompt(input.worldBible);
  const worldBlock = world ? `\n${world}` : "";

  const systemPrompt = `You are a plot editor for Libris Book Studio.
Return JSON only:
{"summary":"…","acts":[{"title":"…","summary":"…","scenes":[{"title":"…","goal":"…","conflict":"…","turningPoint":"…","outcome":"…","locationHint":"…","chapterIndex":0,"beats":[{"text":"…"}]}]}]}
Rules:
- Short story / novella scope — typically 3 acts, ${chaptersWanted} chapters mapped via chapterIndex.
- 1–3 scenes per act; 2–4 beats per scene.
- All text in ${lang}.
- Honor Book DNA (genre, tone, ending) and World Bible when present.
- chapterIndex is 0-based and should cover 0..${chaptersWanted - 1}.
- Do not invent a multi-volume epic. No node-graph metadata.`;

  const userContent = [
    `Title: ${input.title || "Untitled"}`,
    `Premise: ${clip(input.premise, 800)}`,
    "",
    "Book DNA:",
    formatBookDnaForPrompt(input.dna),
    worldBlock,
    lockedBeats.length
      ? `\nUser-locked beats (must keep verbatim):\n${lockedBeats.map((b) => `- ${b.text}`).join("\n")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  const res = await provider.chat({
    systemPrompt,
    messages: [{ role: "user", content: userContent }],
    context: studioReadingContext(input.title, input.preferredLanguage),
  });

  if (res.mocked) {
    const fb = fallbackBookPlot(input);
    return mergeWithExisting(fb, input.existing);
  }

  try {
    const obj = parseJsonObject(res.content);
    const plot: BookPlot = {
      bookId: input.bookId ?? input.existing?.bookId ?? "",
      summary: clip(
        String(obj.summary ?? "").trim() || fallbackBookPlot(input).summary,
        400,
      ),
      acts: normalizeActs(obj.acts, lockedBeats),
      updatedAt: Date.now(),
    };
    if (!hasBookPlotContent(plot) || plot.acts.length === 0) {
      return mergeWithExisting(fallbackBookPlot(input), input.existing);
    }
    return mergeWithExisting(plot, input.existing);
  } catch {
    return mergeWithExisting(fallbackBookPlot(input), input.existing);
  }
}

/** Compact Plot block for outline / co-author / chapter prompts. */
export function formatBookPlotForPrompt(plot: BookPlot | null | undefined): string {
  if (!plot || !hasBookPlotContent(plot)) return "";
  const lines: string[] = ["Plot (respect acts/scenes/beats; do not contradict):"];
  if (plot.summary.trim()) lines.push(`Through-line: ${clip(plot.summary, 400)}`);
  for (const act of plot.acts.slice(0, 4)) {
    lines.push(`Act: ${act.title} — ${clip(act.summary, 160)}`);
    for (const scene of act.scenes.slice(0, 4)) {
      const ch =
        typeof scene.chapterIndex === "number" ? ` [ch ${scene.chapterIndex + 1}]` : "";
      lines.push(`  Scene${ch}: ${scene.title}`);
      if (scene.goal) lines.push(`    Goal: ${clip(scene.goal, 120)}`);
      if (scene.conflict) lines.push(`    Conflict: ${clip(scene.conflict, 120)}`);
      if (scene.turningPoint) lines.push(`    Turn: ${clip(scene.turningPoint, 120)}`);
      if (scene.outcome) lines.push(`    Outcome: ${clip(scene.outcome, 120)}`);
      if (scene.locationHint) lines.push(`    Place: ${clip(scene.locationHint, 60)}`);
      for (const beat of scene.beats.slice(0, 5)) {
        lines.push(`    - ${beat.locked ? "[LOCKED] " : ""}${clip(beat.text, 160)}`);
      }
    }
  }
  return lines.join("\n");
}

/** Scenes mapped to a given outline chapter index (0-based). */
export function scenesForChapter(
  plot: BookPlot | null | undefined,
  chapterIndex: number,
): PlotScene[] {
  if (!plot) return [];
  const exact: PlotScene[] = [];
  for (const act of plot.acts) {
    for (const scene of act.scenes) {
      if (scene.chapterIndex === chapterIndex) exact.push(scene);
    }
  }
  if (exact.length) return exact;
  // Soft fallback: distribute scenes in order across chapters if unmapped.
  const flat = plot.acts.flatMap((a) => a.scenes);
  if (!flat.length) return [];
  const mapped = flat.filter((s) => typeof s.chapterIndex === "number");
  if (mapped.length) return [];
  const per = Math.max(1, Math.ceil(flat.length / Math.max(1, chapterIndex + 1)));
  const start = chapterIndex * per;
  return flat.slice(start, start + per);
}

export function formatChapterPlotForPrompt(
  plot: BookPlot | null | undefined,
  chapterIndex: number,
): string {
  const scenes = scenesForChapter(plot, chapterIndex);
  if (!scenes.length) {
    return formatBookPlotForPrompt(plot);
  }
  const lines: string[] = [`Plot for this chapter (ch ${chapterIndex + 1}):`];
  if (plot?.summary.trim()) lines.push(`Through-line: ${clip(plot.summary, 300)}`);
  for (const scene of scenes) {
    lines.push(`Scene: ${scene.title}`);
    if (scene.goal) lines.push(`  Goal: ${clip(scene.goal, 140)}`);
    if (scene.conflict) lines.push(`  Conflict: ${clip(scene.conflict, 140)}`);
    if (scene.turningPoint) lines.push(`  Turn: ${clip(scene.turningPoint, 140)}`);
    if (scene.outcome) lines.push(`  Outcome: ${clip(scene.outcome, 140)}`);
    for (const beat of scene.beats.slice(0, 6)) {
      lines.push(`  - ${beat.locked ? "[LOCKED] " : ""}${clip(beat.text, 180)}`);
    }
  }
  return lines.join("\n");
}
