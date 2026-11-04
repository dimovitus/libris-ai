import type { BookDna, WorldBible, WorldFaction, WorldPlace, WorldRule } from "@libris/core";
import {
  createWorldFactionId,
  createWorldPlaceId,
  createWorldRuleId,
  defaultWorldBible,
  hasWorldBibleContent,
} from "@libris/core";
import type { AiProvider } from "@libris/ai";
import { formatBookDnaForPrompt } from "./book-dna.js";
import { studioReadingContext } from "./context.js";
import { clip, parseJsonObject } from "./json.js";

export interface GenerateWorldBibleInput {
  title: string;
  premise: string;
  dna: BookDna;
  preferredLanguage?: string;
  /** Existing draft — user locks / edits are preserved when regenerating. */
  existing?: WorldBible | null;
  bookId?: string;
}

function fallbackWorldBible(input: GenerateWorldBibleInput): WorldBible {
  const genre = input.dna.genres[0] ?? "Fantasy";
  const premise = clip(input.premise || "A pressure that reshapes a small world.", 140);
  const base = defaultWorldBible(input.bookId ?? input.existing?.bookId ?? "");
  return {
    ...base,
    summary: `${genre} setting for “${input.title || "Untitled"}”: ${premise}`,
    places: [
      {
        id: createWorldPlaceId(),
        name: "The Threshold",
        summary: "Where the story first becomes dangerous — a border between safety and cost.",
      },
      {
        id: createWorldPlaceId(),
        name: "The Quiet Hold",
        summary: "A refuge that cannot stay untouched once the premise moves.",
      },
    ],
    factions: [
      {
        id: createWorldFactionId(),
        name: "Keepers of the Old Order",
        summary: "Prefer silence and continuity over truth.",
        agenda: "Contain the disruption without admitting it exists.",
      },
      {
        id: createWorldFactionId(),
        name: "Those Who Already Paid",
        summary: "People marked by the premise who refuse to go back.",
        agenda: "Force a reckoning before the world can rewrite them.",
      },
    ],
    systems:
      genre.toLowerCase().includes("sci")
        ? "Technology has costs; nothing advanced is free of politics."
        : "Magic (or power) always extracts a visible price.",
    history: "A recent fracture still shapes who trusts whom.",
    rules: [
      {
        id: createWorldRuleId(),
        text: "Named places and factions stay consistent; do not invent contradicting geography.",
        locked: true,
      },
      {
        id: createWorldRuleId(),
        text: "Power has a cost — never treat it as consequence-free.",
        locked: true,
      },
    ],
    updatedAt: Date.now(),
  };
}

function normalizePlaces(raw: unknown, locked: WorldPlace[]): WorldPlace[] {
  const fromAi: WorldPlace[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const name = String(o.name ?? "").trim();
      const summary = String(o.summary ?? "").trim();
      if (!name) continue;
      fromAi.push({
        id: String(o.id ?? "").trim() || createWorldPlaceId(),
        name: clip(name, 60),
        summary: clip(summary || "A place that matters to the story.", 220),
      });
    }
  }
  if (!locked.length) return fromAi.slice(0, 6);
  const names = new Set(locked.map((p) => p.name.toLowerCase()));
  const merged = [...locked];
  for (const p of fromAi) {
    if (names.has(p.name.toLowerCase())) continue;
    merged.push(p);
    if (merged.length >= 6) break;
  }
  return merged;
}

function normalizeFactions(raw: unknown, locked: WorldFaction[]): WorldFaction[] {
  const fromAi: WorldFaction[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const name = String(o.name ?? "").trim();
      const summary = String(o.summary ?? "").trim();
      if (!name) continue;
      fromAi.push({
        id: String(o.id ?? "").trim() || createWorldFactionId(),
        name: clip(name, 60),
        summary: clip(summary || "A power with its own wants.", 220),
        agenda: o.agenda != null ? clip(String(o.agenda), 160) || undefined : undefined,
      });
    }
  }
  if (!locked.length) return fromAi.slice(0, 5);
  const names = new Set(locked.map((f) => f.name.toLowerCase()));
  const merged = [...locked];
  for (const f of fromAi) {
    if (names.has(f.name.toLowerCase())) continue;
    merged.push(f);
    if (merged.length >= 5) break;
  }
  return merged;
}

function normalizeRules(raw: unknown, locked: WorldRule[]): WorldRule[] {
  const fromAi: WorldRule[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const text = String(o.text ?? "").trim();
      if (!text) continue;
      fromAi.push({
        id: String(o.id ?? "").trim() || createWorldRuleId(),
        text: clip(text, 220),
        locked: o.locked === true ? true : undefined,
      });
    }
  }
  if (!locked.length) return fromAi.slice(0, 6);
  const texts = new Set(locked.map((r) => r.text.toLowerCase()));
  const merged = [...locked];
  for (const r of fromAi) {
    if (texts.has(r.text.toLowerCase())) continue;
    merged.push(r);
    if (merged.length >= 6) break;
  }
  return merged;
}

/**
 * Compact World Bible for Studio 4B — places, factions, rules.
 * User-locked rules and existing named entries are preserved on regenerate.
 */
export async function generateWorldBible(
  provider: AiProvider,
  input: GenerateWorldBibleInput,
): Promise<WorldBible> {
  const lang = input.preferredLanguage === "ru" ? "Russian" : "English";
  const lockedRules = (input.existing?.rules ?? []).filter((r) => r.locked);
  const keepPlaces = input.existing?.places ?? [];
  const keepFactions = input.existing?.factions ?? [];

  const systemPrompt = `You are a world-building editor for Libris Book Studio.
Return JSON only:
{"summary":"…","places":[{"name":"…","summary":"…"}],"factions":[{"name":"…","summary":"…","agenda":"…"}],"systems":"…","history":"…","rules":[{"text":"…"}]}
Rules:
- Short story / novella scope — compact, usable, not an encyclopedia.
- 2–4 places, 2–3 factions, 2–4 hard rules.
- All text in ${lang}.
- Honor Book DNA (genre, tone).
- Rules are constraints writers must obey (physics, magic cost, social taboos).
- Do not invent a full novel series bible.`;

  const userContent = [
    `Title: ${input.title || "Untitled"}`,
    `Premise: ${clip(input.premise, 800)}`,
    "",
    "Book DNA:",
    formatBookDnaForPrompt(input.dna),
    lockedRules.length
      ? `\nUser-locked rules (must keep verbatim):\n${lockedRules.map((r) => `- ${r.text}`).join("\n")}`
      : "",
    keepPlaces.length
      ? `\nExisting places to keep:\n${keepPlaces.map((p) => `- ${p.name}: ${p.summary}`).join("\n")}`
      : "",
    keepFactions.length
      ? `\nExisting factions to keep:\n${keepFactions.map((f) => `- ${f.name}: ${f.summary}`).join("\n")}`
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
    const fb = fallbackWorldBible(input);
    if (lockedRules.length || keepPlaces.length || keepFactions.length) {
      return {
        ...fb,
        places: keepPlaces.length ? keepPlaces : fb.places,
        factions: keepFactions.length ? keepFactions : fb.factions,
        rules: lockedRules.length
          ? normalizeRules(fb.rules, lockedRules)
          : fb.rules,
      };
    }
    return fb;
  }

  try {
    const obj = parseJsonObject(res.content);
    const bible: WorldBible = {
      bookId: input.bookId ?? input.existing?.bookId ?? "",
      summary: clip(String(obj.summary ?? "").trim() || fallbackWorldBible(input).summary, 400),
      places: normalizePlaces(obj.places, keepPlaces),
      factions: normalizeFactions(obj.factions, keepFactions),
      systems: obj.systems != null ? clip(String(obj.systems), 400) || undefined : undefined,
      history: obj.history != null ? clip(String(obj.history), 400) || undefined : undefined,
      rules: normalizeRules(obj.rules, lockedRules),
      updatedAt: Date.now(),
    };
    if (!hasWorldBibleContent(bible)) return fallbackWorldBible(input);
    return bible;
  } catch {
    return fallbackWorldBible(input);
  }
}

/** Compact World Bible block for generation prompts. */
export function formatWorldBibleForPrompt(bible: WorldBible | null | undefined): string {
  if (!bible || !hasWorldBibleContent(bible)) return "";
  const lines: string[] = ["World Bible (respect; do not contradict):"];
  if (bible.summary.trim()) lines.push(`Overview: ${clip(bible.summary, 400)}`);
  if (bible.places.length) {
    lines.push("Places:");
    for (const p of bible.places.slice(0, 6)) {
      lines.push(`- ${p.name}: ${clip(p.summary, 160)}`);
    }
  }
  if (bible.factions.length) {
    lines.push("Factions:");
    for (const f of bible.factions.slice(0, 5)) {
      const agenda = f.agenda ? ` | agenda: ${clip(f.agenda, 100)}` : "";
      lines.push(`- ${f.name}: ${clip(f.summary, 160)}${agenda}`);
    }
  }
  if (bible.systems?.trim()) lines.push(`Systems: ${clip(bible.systems, 300)}`);
  if (bible.history?.trim()) lines.push(`History: ${clip(bible.history, 300)}`);
  if (bible.rules.length) {
    lines.push("Hard rules:");
    for (const r of bible.rules.slice(0, 8)) {
      lines.push(`- ${r.locked ? "[LOCKED] " : ""}${clip(r.text, 200)}`);
    }
  }
  return lines.join("\n");
}
