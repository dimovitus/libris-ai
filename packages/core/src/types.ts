export type BookFormat = "epub" | "pdf" | "fb2" | "txt" | "mobi" | "libris";

/** How the book entered the library. Extensible for AI Book Studio / derived editions. */
export type BookOrigin = "imported" | "created" | "remixed" | "abridged";

export interface Book {
  id: string;
  title: string;
  authors: string[];
  language?: string;
  description?: string;
  coverDataUrl?: string;
  format: BookFormat;
  /** Defaults to imported when omitted (legacy rows). */
  origin?: BookOrigin;
  sourcePath?: string;
  /**
   * Immutable source book id for derived editions (e.g. origin: abridged).
   * Deleting / regenerating the derived book must not mutate the source.
   */
  sourceBookId?: string;
  /**
   * Chapter/section map from an abridged edition back to its source.
   * Present when origin is abridged (Condense). Non-destructive; original unchanged.
   */
  condenseMap?: CondenseSourceMap;
  importedAt: number;
  updatedAt: number;
  /** Publisher footnotes / endnotes extracted at import (FB2 notes body, etc.). */
  footnotes?: BookFootnote[];
}

/** Section span inside a source chapter (char offsets into chapter text). */
export interface CondenseSectionMapEntry {
  sectionIndex: number;
  sourceCharStart: number;
  sourceCharEnd: number;
}

/** One abridged chapter → source chapter (+ optional section spans). */
export interface CondenseChapterMapEntry {
  abridgedChapterIndex: number;
  sourceChapterIndex: number;
  sourceChapterTitle: string;
  sections?: CondenseSectionMapEntry[];
}

/**
 * Thin source-mapping payload for Libris Condense derived books.
 * Enables Jump / Compare with original at chapter granularity.
 */
export interface CondenseSourceMap {
  version: 1;
  sourceBookId: string;
  chapters: CondenseChapterMapEntry[];
}

/** Footnote / endnote from the book file (not a user Note). */
export interface BookFootnote {
  /** Stable id from the file (e.g. n1). */
  id: string;
  /** Display marker, usually "[1]". */
  label: string;
  body: string;
}

/**
 * Compact structured generation profile (AI Book Studio — Phase 3).
 * Stored as typed data — generators must not rely on prompt chat history alone.
 * Keep additive.
 */
export interface BookDna {
  genres: string[];
  subgenres: string[];
  tone: Record<string, number>;
  writing: Record<string, number>;
  pov?: string;
  ending?: string;
  targetWords?: number;
  targetChapters?: number;
  contentIntensity?: Record<string, number>;
  endingSliders?: Record<string, number>;
}

/** Named place / region for Studio World Bible (Wave 4B). */
export interface WorldPlace {
  id: string;
  name: string;
  summary: string;
}

/** Faction / power with optional agenda (Wave 4B). */
export interface WorldFaction {
  id: string;
  name: string;
  summary: string;
  agenda?: string;
}

/**
 * Hard world constraint. User-locked rules must not be contradicted by generators.
 */
export interface WorldRule {
  id: string;
  text: string;
  /** User-edited / confirmed — generators must treat as inviolable. */
  locked?: boolean;
}

/**
 * World Bible — peer to Book DNA / Canon for CREATE continuity (Studio 4B).
 * Thin slice: places + factions + rules (+ short systems/history notes).
 * Full country/culture trees stay later waves.
 */
export interface WorldBible {
  bookId: string;
  /** One short overview of the setting. */
  summary: string;
  places: WorldPlace[];
  factions: WorldFaction[];
  /** Magic / tech / physics constraints (free text). */
  systems?: string;
  /** Brief history seed (free text). */
  history?: string;
  rules: WorldRule[];
  updatedAt: number;
}

/** Single beat inside a scene (Studio 4C Plot). */
export interface PlotBeat {
  id: string;
  text: string;
  /** User-locked — survive regenerate; generators must honor. */
  locked?: boolean;
}

/**
 * Scene card — goal / conflict / turn / outcome + beats.
 * Node-editor canvas stays parked (late 4C); this is the editable list MVP.
 */
export interface PlotScene {
  id: string;
  title: string;
  goal?: string;
  conflict?: string;
  turningPoint?: string;
  outcome?: string;
  /** Optional place name hint (World Bible). */
  locationHint?: string;
  beats: PlotBeat[];
  /** Optional map onto outline chapter index after outline exists. */
  chapterIndex?: number;
}

/** Act grouping scenes for short story / novella scope. */
export interface PlotAct {
  id: string;
  title: string;
  summary: string;
  scenes: PlotScene[];
}

/**
 * Book Plot — peer to DNA / World Bible (Studio 4C).
 * Acts → scenes → beats. Not a Figma canvas.
 */
export interface BookPlot {
  bookId: string;
  /** Through-line / logline for the plot. */
  summary: string;
  acts: PlotAct[];
  updatedAt: number;
}

/** Locked art direction for a book (Visual Book Engine — Phase 4). */
export type VisualStyleId =
  | "dark_fantasy"
  | "anime"
  | "manga"
  | "oil_painting"
  | "graphic_novel"
  | "watercolor"
  | "semi_realistic"
  | "pixel_art"
  | "custom";

export interface CharacterVisualRef {
  characterId: string;
  appearanceSummary?: string;
  clothingSummary?: string;
  /** Data URL (or later local path) of generated portrait — Wave 5B. */
  portraitAssetId?: string;
}

export interface LocationVisualRef {
  locationId: string;
  summary?: string;
  assetId?: string;
}

export interface SceneIllustration {
  id: string;
  bookId: string;
  chapterId?: string;
  paragraphId?: string;
  promptSummary: string;
  assetId?: string;
  createdAt: number;
  /** Wave 5C: selection toolbar vs Dynamic Illustrations (per-chapter). */
  source?: "selection" | "chapter";
}

/** Wave 5E: last downloaded pack / illustrated export (history capped in Visual Bible). */
export type VisualPackKind = "asset_pack" | "illustrated_html";

export interface VisualExportRecord {
  kind: VisualPackKind;
  exportedAt: number;
  filename: string;
  assetCount: number;
}

/**
 * Visual Bible — peer to Canon / Memory.
 * Seeded early so text and graphics share one book object.
 */
export interface VisualBible {
  bookId: string;
  styleId: VisualStyleId;
  styleNotes?: string;
  colorPalette?: string[];
  artDirection?: string;
  characters: CharacterVisualRef[];
  locations: LocationVisualRef[];
  illustrations: SceneIllustration[];
  /** Wave 5E: recent pack / illustrated exports (newest first, capped). */
  exports?: VisualExportRecord[];
  updatedAt: number;
}

/**
 * Remix branch axis (Studio Wave 4E).
 * Tone kept for Wave 4 thin exit; style / POV / ending are the full remix set.
 */
export type RemixDimension = "style" | "pov" | "ending" | "tone";

/**
 * VERSIONS peer on Book Model — each remixed (or original) library book
 * registers a lineage row. Content lives on `bookId`; this is the branch graph.
 */
export interface BookVersion {
  id: string;
  /** Library book this version points at. */
  bookId: string;
  /** Lineage root (first created / original). */
  rootBookId: string;
  /** Parent book id; null for Original. */
  parentBookId: string | null;
  label: string;
  remixDimension?: RemixDimension;
  /** Human detail: e.g. "First person", "Tragic", "Darker". */
  remixDetail?: string;
  createdAt: number;
}

/**
 * Long-term book aggregate (content + understanding + creation + visuals).
 * Not all fields exist in persistence yet — extend additively per phase.
 */
export interface BookAggregateHints {
  content: true;
  canon?: true;
  memory?: true;
  worldBible?: true;
  bookPlot?: true;
  visualBible?: true;
  versions?: true;
}

export interface Chapter {
  id: string;
  bookId: string;
  index: number;
  title: string;
  href?: string;
}

export interface Paragraph {
  id: string;
  bookId: string;
  chapterId: string;
  index: number;
  text: string;
}

export interface Sentence {
  id: string;
  bookId: string;
  chapterId: string;
  paragraphId: string;
  index: number;
  text: string;
  startOffset: number;
  endOffset: number;
}

export interface TextRange {
  chapterId: string;
  paragraphId: string;
  startOffset: number;
  endOffset: number;
}

export interface Highlight {
  id: string;
  bookId: string;
  chapterId: string;
  paragraphId: string;
  startOffset: number;
  endOffset: number;
  text: string;
  color: string;
  createdAt: number;
}

export interface Note {
  id: string;
  bookId: string;
  chapterId: string;
  paragraphId?: string;
  startOffset?: number;
  endOffset?: number;
  quote?: string;
  body: string;
  createdAt: number;
  updatedAt: number;
}

export interface Bookmark {
  id: string;
  bookId: string;
  chapterId: string;
  paragraphId?: string;
  label?: string;
  createdAt: number;
}

/**
 * Book character entity (Wave 3b).
 * Spoiler UI filters by firstSeenChapter vs reader progress / shield.
 */
export interface Character {
  id: string;
  bookId: string;
  name: string;
  aliases: string[];
  /** 0-based chapter index of first appearance in the book. */
  firstSeenChapter: number;
  /** Optional short “what we know” note (user or AI dossier cache). */
  summary?: string;
  /** User confirmed (vs AI proposal awaiting confirm). */
  confirmed: boolean;
  createdAt: number;
  updatedAt: number;
}

/**
 * Thin Canon fact (Wave 3c) — chapter-scoped, not a full knowledge graph.
 * Spoiler UI filters by chapterIndex; `spoiler` hides secrets in Safe mode.
 */
export interface CanonFact {
  id: string;
  bookId: string;
  /** 0-based chapter where this fact is established / bound. */
  chapterIndex: number;
  text: string;
  /** Secret / reveal — excluded from Safe shield; allowed in Current/Full. */
  spoiler: boolean;
  /** Optional link to a Character entity. */
  characterId?: string;
  /** User confirmed (vs AI proposal). */
  confirmed: boolean;
  createdAt: number;
  updatedAt: number;
}

/**
 * Timeline event (Wave 3c) — chapter-scoped “what happened so far”.
 */
export interface TimelineEvent {
  id: string;
  bookId: string;
  /** 0-based chapter this event belongs to. */
  chapterIndex: number;
  summary: string;
  /** Order within the same chapter (ascending). */
  sortOrder: number;
  confirmed: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ReadingProgress {
  bookId: string;
  chapterId: string;
  chapterIndex: number;
  paragraphId?: string;
  percent: number;
  updatedAt: number;
}

/** Fully parsed book ready for persistence and AI context. */
export interface NormalizedBook {
  book: Book;
  chapters: Chapter[];
  paragraphs: Paragraph[];
}

/** How far AI may look ahead of the reader's progress. */
export type SpoilerMode = "safe" | "chapter" | "book";

export interface ReadingContext {
  bookId: string;
  bookTitle: string;
  /** Authors when known — helps the companion stay grounded. */
  authors?: string[];
  /** Short blurb / annotation from the file. */
  description?: string;
  chapterId: string;
  chapterIndex: number;
  chapterTitle: string;
  chapterCount: number;
  percent: number;
  selection?: string;
  surroundingParagraphs: Array<{ id: string; text: string }>;
  /**
   * Larger slice of the current chapter (and optional prior digest)
   * so the model can “talk as if it has read the book so far”.
   */
  chapterCorpus?: string;
  /** Chapter titles from the start through the spoiler bound. */
  chapterOutline?: string[];
  /** Condensed text from earlier chapters (within spoiler bound). */
  priorDigest?: string;
  recentNotes: Array<{ body: string; quote?: string }>;
  /**
   * Known cast within the spoiler bound (Context Engine lite).
   * Used to resolve pronouns / “он/она” against scene + cast.
   */
  knownCast?: Array<{ name: string; aliases: string[] }>;
  /**
   * Confirmed Canon facts within the spoiler bound (Wave 3c continuity).
   * Secrets omitted when spoilerMode is Safe.
   */
  knownCanon?: Array<{ text: string; chapterIndex: number; spoiler: boolean }>;
  /** Confirmed timeline beats “so far” (Wave 3c). */
  knownTimeline?: Array<{ summary: string; chapterIndex: number }>;
  /** Default: safe (through current chapter only). */
  spoilerMode?: SpoilerMode;
  /** Preferred UI / reply language code, e.g. en | ru. */
  preferredLanguage?: string;
}
