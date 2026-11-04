import type {
  Book,
  Bookmark,
  BookDna,
  CanonFact,
  Chapter,
  Character,
  Highlight,
  Note,
  Paragraph,
  ReadingProgress,
  TimelineEvent,
  VisualBible,
  VisualStyleId,
  CharacterVisualRef,
  LocationVisualRef,
  SceneIllustration,
  WorldBible,
  WorldFaction,
  WorldPlace,
  WorldRule,
  BookPlot,
  PlotAct,
  PlotScene,
  PlotBeat,
  BookVersion,
  RemixDimension,
} from "@libris/core";
import { VISUAL_STYLE_IDS } from "@libris/core";

export type SqlRow = Record<string, unknown>;

export function rowToBook(row: SqlRow): Book {
  let footnotes: Book["footnotes"];
  if (row.footnotes_json != null && String(row.footnotes_json).trim()) {
    try {
      footnotes = JSON.parse(String(row.footnotes_json)) as Book["footnotes"];
    } catch {
      footnotes = undefined;
    }
  }
  let condenseMap: Book["condenseMap"];
  if (row.condense_map_json != null && String(row.condense_map_json).trim()) {
    try {
      condenseMap = JSON.parse(String(row.condense_map_json)) as Book["condenseMap"];
    } catch {
      condenseMap = undefined;
    }
  }
  return {
    id: String(row.id),
    title: String(row.title),
    authors: JSON.parse(String(row.authors_json || "[]")) as string[],
    language: row.language != null ? String(row.language) : undefined,
    description: row.description != null ? String(row.description) : undefined,
    coverDataUrl: row.cover_data_url != null ? String(row.cover_data_url) : undefined,
    format: String(row.format) as Book["format"],
    origin: (row.origin != null ? String(row.origin) : "imported") as Book["origin"],
    sourcePath: row.source_path != null ? String(row.source_path) : undefined,
    sourceBookId: row.source_book_id != null ? String(row.source_book_id) : undefined,
    condenseMap:
      condenseMap?.version === 1 && Array.isArray(condenseMap.chapters)
        ? condenseMap
        : undefined,
    footnotes: footnotes?.length ? footnotes : undefined,
    importedAt: Number(row.imported_at),
    updatedAt: Number(row.updated_at),
  };
}

export function rowToChapter(row: SqlRow): Chapter {
  return {
    id: String(row.id),
    bookId: String(row.book_id),
    index: Number(row.idx),
    title: String(row.title),
    href: row.href != null ? String(row.href) : undefined,
  };
}

export function rowToParagraph(row: SqlRow): Paragraph {
  return {
    id: String(row.id),
    bookId: String(row.book_id),
    chapterId: String(row.chapter_id),
    index: Number(row.idx),
    text: String(row.text),
  };
}

export function rowToProgress(row: SqlRow): ReadingProgress {
  return {
    bookId: String(row.book_id),
    chapterId: String(row.chapter_id),
    chapterIndex: Number(row.chapter_index),
    paragraphId: row.paragraph_id != null ? String(row.paragraph_id) : undefined,
    percent: Number(row.percent),
    updatedAt: Number(row.updated_at),
  };
}

export function rowToHighlight(row: SqlRow): Highlight {
  return {
    id: String(row.id),
    bookId: String(row.book_id),
    chapterId: String(row.chapter_id),
    paragraphId: String(row.paragraph_id),
    startOffset: Number(row.start_offset),
    endOffset: Number(row.end_offset),
    text: String(row.text),
    color: String(row.color),
    createdAt: Number(row.created_at),
  };
}

export function rowToNote(row: SqlRow): Note {
  return {
    id: String(row.id),
    bookId: String(row.book_id),
    chapterId: String(row.chapter_id),
    paragraphId: row.paragraph_id != null ? String(row.paragraph_id) : undefined,
    startOffset: row.start_offset != null ? Number(row.start_offset) : undefined,
    endOffset: row.end_offset != null ? Number(row.end_offset) : undefined,
    quote: row.quote != null ? String(row.quote) : undefined,
    body: String(row.body),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

export function rowToBookmark(row: SqlRow): Bookmark {
  return {
    id: String(row.id),
    bookId: String(row.book_id),
    chapterId: String(row.chapter_id),
    paragraphId: row.paragraph_id != null ? String(row.paragraph_id) : undefined,
    label: row.label != null ? String(row.label) : undefined,
    createdAt: Number(row.created_at),
  };
}

export function rowToCharacter(row: SqlRow): Character {
  let aliases: string[] = [];
  try {
    aliases = JSON.parse(String(row.aliases_json || "[]")) as string[];
    if (!Array.isArray(aliases)) aliases = [];
  } catch {
    aliases = [];
  }
  const summary =
    row.summary != null && String(row.summary).trim()
      ? String(row.summary)
      : undefined;
  return {
    id: String(row.id),
    bookId: String(row.book_id),
    name: String(row.name),
    aliases: aliases.map((a) => String(a).trim()).filter(Boolean),
    firstSeenChapter: Number(row.first_seen_chapter) || 0,
    summary,
    confirmed: Number(row.confirmed) === 1,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

export function rowToCanonFact(row: SqlRow): CanonFact {
  const characterId =
    row.character_id != null && String(row.character_id).trim()
      ? String(row.character_id)
      : undefined;
  return {
    id: String(row.id),
    bookId: String(row.book_id),
    chapterIndex: Number(row.chapter_index) || 0,
    text: String(row.text),
    spoiler: Number(row.spoiler) === 1,
    characterId,
    confirmed: Number(row.confirmed) === 1,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

export function rowToTimelineEvent(row: SqlRow): TimelineEvent {
  return {
    id: String(row.id),
    bookId: String(row.book_id),
    chapterIndex: Number(row.chapter_index) || 0,
    summary: String(row.summary),
    sortOrder: Number(row.sort_order) || 0,
    confirmed: Number(row.confirmed) === 1,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

export function parseBookDnaJson(raw: string): BookDna | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const o = parsed as Record<string, unknown>;
    const genres = Array.isArray(o.genres) ? o.genres.map(String) : [];
    const subgenres = Array.isArray(o.subgenres) ? o.subgenres.map(String) : [];
    const tone =
      o.tone && typeof o.tone === "object" && !Array.isArray(o.tone)
        ? (o.tone as Record<string, number>)
        : {};
    const writing =
      o.writing && typeof o.writing === "object" && !Array.isArray(o.writing)
        ? (o.writing as Record<string, number>)
        : {};
    return {
      genres,
      subgenres,
      tone,
      writing,
      pov: o.pov != null ? String(o.pov) : undefined,
      ending: o.ending != null ? String(o.ending) : undefined,
      targetWords: typeof o.targetWords === "number" ? o.targetWords : undefined,
      targetChapters: typeof o.targetChapters === "number" ? o.targetChapters : undefined,
      contentIntensity:
        o.contentIntensity && typeof o.contentIntensity === "object"
          ? (o.contentIntensity as Record<string, number>)
          : undefined,
      endingSliders:
        o.endingSliders && typeof o.endingSliders === "object"
          ? (o.endingSliders as Record<string, number>)
          : undefined,
    };
  } catch {
    return null;
  }
}

function parseStyleId(raw: unknown): VisualStyleId {
  const s = String(raw ?? "");
  return (VISUAL_STYLE_IDS as readonly string[]).includes(s)
    ? (s as VisualStyleId)
    : "semi_realistic";
}

function parseCharacterRefs(raw: unknown): CharacterVisualRef[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((x) => ({
      characterId: String(x.characterId ?? ""),
      appearanceSummary:
        x.appearanceSummary != null ? String(x.appearanceSummary) : undefined,
      clothingSummary: x.clothingSummary != null ? String(x.clothingSummary) : undefined,
      portraitAssetId: x.portraitAssetId != null ? String(x.portraitAssetId) : undefined,
    }))
    .filter((x) => x.characterId.length > 0);
}

function parseLocationRefs(raw: unknown): LocationVisualRef[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((x) => ({
      locationId: String(x.locationId ?? ""),
      summary: x.summary != null ? String(x.summary) : undefined,
      assetId: x.assetId != null ? String(x.assetId) : undefined,
    }))
    .filter((x) => x.locationId.length > 0);
}

function parseIllustrationSource(raw: unknown): "selection" | "chapter" | undefined {
  if (raw === "selection" || raw === "chapter") return raw;
  return undefined;
}

function parseIllustrations(raw: unknown, bookId: string): SceneIllustration[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((x) => ({
      id: String(x.id ?? ""),
      bookId: String(x.bookId ?? bookId),
      chapterId: x.chapterId != null ? String(x.chapterId) : undefined,
      paragraphId: x.paragraphId != null ? String(x.paragraphId) : undefined,
      promptSummary: String(x.promptSummary ?? ""),
      assetId: x.assetId != null ? String(x.assetId) : undefined,
      createdAt: typeof x.createdAt === "number" ? x.createdAt : Date.now(),
      source: parseIllustrationSource(x.source),
    }))
    .filter((x) => x.id.length > 0 && x.promptSummary.length > 0);
}

function parseVisualExports(raw: unknown): VisualBible["exports"] {
  if (!Array.isArray(raw)) return undefined;
  const out: NonNullable<VisualBible["exports"]> = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const x = item as Record<string, unknown>;
    const kind = x.kind === "asset_pack" || x.kind === "illustrated_html" ? x.kind : null;
    if (!kind) continue;
    const filename = String(x.filename ?? "").trim();
    if (!filename) continue;
    out.push({
      kind,
      filename,
      assetCount: typeof x.assetCount === "number" ? x.assetCount : 0,
      exportedAt: typeof x.exportedAt === "number" ? x.exportedAt : Date.now(),
    });
  }
  return out.length ? out.slice(0, 8) : undefined;
}

export function parseVisualBibleJson(raw: string, bookId: string): VisualBible | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const o = parsed as Record<string, unknown>;
    const palette = Array.isArray(o.colorPalette)
      ? o.colorPalette.map(String).filter(Boolean)
      : undefined;
    const exports = parseVisualExports(o.exports);
    return {
      bookId: String(o.bookId ?? bookId),
      styleId: parseStyleId(o.styleId),
      styleNotes: o.styleNotes != null ? String(o.styleNotes) : undefined,
      colorPalette: palette?.length ? palette : undefined,
      artDirection: o.artDirection != null ? String(o.artDirection) : undefined,
      characters: parseCharacterRefs(o.characters),
      locations: parseLocationRefs(o.locations),
      illustrations: parseIllustrations(o.illustrations, bookId),
      exports,
      updatedAt: typeof o.updatedAt === "number" ? o.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

function parseWorldPlaces(raw: unknown): WorldPlace[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((x) => ({
      id: String(x.id ?? "").trim(),
      name: String(x.name ?? "").trim(),
      summary: String(x.summary ?? "").trim(),
    }))
    .filter((x) => x.id.length > 0 && x.name.length > 0);
}

function parseWorldFactions(raw: unknown): WorldFaction[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((x) => ({
      id: String(x.id ?? "").trim(),
      name: String(x.name ?? "").trim(),
      summary: String(x.summary ?? "").trim(),
      agenda: x.agenda != null ? String(x.agenda).trim() || undefined : undefined,
    }))
    .filter((x) => x.id.length > 0 && x.name.length > 0);
}

function parseWorldRules(raw: unknown): WorldRule[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((x) => ({
      id: String(x.id ?? "").trim(),
      text: String(x.text ?? "").trim(),
      locked: x.locked === true ? true : undefined,
    }))
    .filter((x) => x.id.length > 0 && x.text.length > 0);
}

export function parseWorldBibleJson(raw: string, bookId: string): WorldBible | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const o = parsed as Record<string, unknown>;
    return {
      bookId: String(o.bookId ?? bookId),
      summary: String(o.summary ?? "").trim(),
      places: parseWorldPlaces(o.places),
      factions: parseWorldFactions(o.factions),
      systems: o.systems != null ? String(o.systems).trim() || undefined : undefined,
      history: o.history != null ? String(o.history).trim() || undefined : undefined,
      rules: parseWorldRules(o.rules),
      updatedAt: typeof o.updatedAt === "number" ? o.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

function parsePlotBeats(raw: unknown): PlotBeat[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((x) => ({
      id: String(x.id ?? "").trim(),
      text: String(x.text ?? "").trim(),
      locked: x.locked === true ? true : undefined,
    }))
    .filter((x) => x.id.length > 0 && x.text.length > 0);
}

function parsePlotScenes(raw: unknown): PlotScene[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((x) => ({
      id: String(x.id ?? "").trim(),
      title: String(x.title ?? "").trim(),
      goal: x.goal != null ? String(x.goal).trim() || undefined : undefined,
      conflict: x.conflict != null ? String(x.conflict).trim() || undefined : undefined,
      turningPoint:
        x.turningPoint != null ? String(x.turningPoint).trim() || undefined : undefined,
      outcome: x.outcome != null ? String(x.outcome).trim() || undefined : undefined,
      locationHint:
        x.locationHint != null ? String(x.locationHint).trim() || undefined : undefined,
      beats: parsePlotBeats(x.beats),
      chapterIndex:
        typeof x.chapterIndex === "number" && Number.isFinite(x.chapterIndex)
          ? Math.max(0, Math.floor(x.chapterIndex))
          : undefined,
    }))
    .filter((x) => x.id.length > 0 && x.title.length > 0);
}

function parsePlotActs(raw: unknown): PlotAct[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((x) => ({
      id: String(x.id ?? "").trim(),
      title: String(x.title ?? "").trim(),
      summary: String(x.summary ?? "").trim(),
      scenes: parsePlotScenes(x.scenes),
    }))
    .filter((x) => x.id.length > 0 && x.title.length > 0);
}

export function parseBookPlotJson(raw: string, bookId: string): BookPlot | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const o = parsed as Record<string, unknown>;
    return {
      bookId: String(o.bookId ?? bookId),
      summary: String(o.summary ?? "").trim(),
      acts: parsePlotActs(o.acts),
      updatedAt: typeof o.updatedAt === "number" ? o.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

function parseRemixDimension(raw: unknown): RemixDimension | undefined {
  if (raw === "style" || raw === "pov" || raw === "ending" || raw === "tone") return raw;
  return undefined;
}

export function rowToBookVersion(row: SqlRow): BookVersion {
  const dim = parseRemixDimension(row.remix_dimension);
  return {
    id: String(row.id ?? ""),
    bookId: String(row.book_id ?? ""),
    rootBookId: String(row.root_book_id ?? ""),
    parentBookId:
      row.parent_book_id != null && String(row.parent_book_id).trim()
        ? String(row.parent_book_id)
        : null,
    label: String(row.label ?? "Version"),
    remixDimension: dim,
    remixDetail:
      row.remix_detail != null && String(row.remix_detail).trim()
        ? String(row.remix_detail)
        : undefined,
    createdAt: typeof row.created_at === "number" ? row.created_at : Number(row.created_at) || Date.now(),
  };
}

/** Split schema into single statements for drivers that dislike batches. */
export function schemaStatements(schemaSql: string): string[] {
  return schemaSql
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !s.startsWith("--"));
}
