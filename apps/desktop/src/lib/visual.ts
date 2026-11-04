import type {
  Character,
  CharacterVisualRef,
  Chapter,
  Paragraph,
  SceneIllustration,
  VisualBible,
  VisualStyleId,
} from "@libris/core";
import {
  createSceneIllustrationId,
  defaultVisualBible,
  VISUAL_STYLE_IDS,
} from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import {
  checkVisualConsistency,
  checkVisualCreditLimit,
  createProviderFromSettings,
  extractSceneTextFromPrompt,
  generateVisualImage,
  loadAiSettings,
  proposeChapterIllustrationMoments,
  suggestKeyChapterIndices,
  type VisualConsistencyIssue,
  type VisualConsistencyResult,
  type VisualImageResult,
} from "@libris/ai";

export function isKnownVisualStyle(id: string): id is VisualStyleId {
  return (VISUAL_STYLE_IDS as readonly string[]).includes(id);
}

export async function loadVisualBible(
  db: LibrisDatabase,
  bookId: string,
): Promise<VisualBible | null> {
  return db.getVisualBible(bookId);
}

export async function lockVisualStyle(
  db: LibrisDatabase,
  bookId: string,
  patch: {
    styleId: VisualStyleId;
    styleNotes?: string;
    artDirection?: string;
    colorPalette?: string[];
  },
): Promise<VisualBible> {
  const existing = (await db.getVisualBible(bookId)) ?? defaultVisualBible(bookId, patch.styleId);
  const next: VisualBible = {
    ...existing,
    styleId: patch.styleId,
    styleNotes: patch.styleNotes?.trim() || undefined,
    artDirection: patch.artDirection?.trim() || undefined,
    colorPalette: patch.colorPalette?.length ? patch.colorPalette : undefined,
    updatedAt: Date.now(),
  };
  await db.upsertVisualBible(next);
  return next;
}

/** Lock appearance for one character (text ref; image via generatePortraitImage). */
export async function lockCharacterPortrait(
  db: LibrisDatabase,
  bookId: string,
  characterId: string,
  appearanceSummary: string,
  clothingSummary?: string,
): Promise<VisualBible> {
  const appearance = appearanceSummary.trim();
  if (!appearance) {
    throw new Error("appearance_required");
  }
  const existing = (await db.getVisualBible(bookId)) ?? defaultVisualBible(bookId);
  const prev = existing.characters.find((c) => c.characterId === characterId);
  const ref: CharacterVisualRef = {
    characterId,
    appearanceSummary: appearance,
    clothingSummary: clothingSummary?.trim() || undefined,
    // Keep existing portrait asset until regenerated.
    portraitAssetId: prev?.portraitAssetId,
  };
  const others = existing.characters.filter((c) => c.characterId !== characterId);
  const next: VisualBible = {
    ...existing,
    characters: [...others, ref],
    updatedAt: Date.now(),
  };
  await db.upsertVisualBible(next);
  return next;
}

export function styleLabelKey(styleId: VisualStyleId): string {
  return `visualStyle_${styleId}`;
}

function styleLockHeader(bible: VisualBible): string[] {
  const style = bible.styleId.replace(/_/g, " ");
  const lines: string[] = [`Style Lock: ${style}`];
  if (bible.artDirection?.trim()) {
    lines.push(`Art direction: ${bible.artDirection.trim()}`);
  }
  if (bible.styleNotes?.trim()) {
    lines.push(`Style notes: ${bible.styleNotes.trim()}`);
  }
  if (bible.colorPalette?.length) {
    lines.push(`Palette: ${bible.colorPalette.join(", ")}`);
  }
  return lines;
}

/**
 * Build a Style-Locked scene prompt from selection + Visual Bible + optional cast names.
 */
export function buildLockedScenePrompt(input: {
  bible: VisualBible;
  selectionText: string;
  character?: Character | null;
  portrait?: CharacterVisualRef | null;
}): string {
  const lines = styleLockHeader(input.bible);
  if (input.character) {
    lines.push(`Character: ${input.character.name}`);
  }
  if (input.portrait?.appearanceSummary) {
    lines.push(`Appearance lock: ${input.portrait.appearanceSummary}`);
  }
  if (input.portrait?.clothingSummary) {
    lines.push(`Clothing lock: ${input.portrait.clothingSummary}`);
  }
  const scene = input.selectionText.trim().replace(/\s+/g, " ").slice(0, 600);
  lines.push(`Scene: ${scene}`);
  lines.push("Keep character look and art style identical to Style Lock.");
  return lines.join("\n");
}

export function buildLockedPortraitPrompt(input: {
  bible: VisualBible;
  character: Character;
  portrait: CharacterVisualRef;
}): string {
  const lines = styleLockHeader(input.bible);
  lines.push(`Character portrait: ${input.character.name}`);
  if (input.portrait.appearanceSummary) {
    lines.push(`Appearance lock: ${input.portrait.appearanceSummary}`);
  }
  if (input.portrait.clothingSummary) {
    lines.push(`Clothing lock: ${input.portrait.clothingSummary}`);
  }
  lines.push("Bust portrait, single character, consistent with Style Lock, no text overlay.");
  return lines.join("\n");
}

export function visualCreditHintRemaining(): {
  remaining: number;
  limit: number;
  isLocal: boolean;
  allowed: boolean;
  needsUpgrade?: boolean;
  packRemaining: number;
  usingPack: boolean;
} {
  const settings = loadAiSettings();
  const status = checkVisualCreditLimit(settings);
  return {
    remaining: status.remaining,
    limit: status.limit,
    isLocal: status.isLocal,
    allowed: status.allowed,
    needsUpgrade: status.needsUpgrade,
    packRemaining: status.packRemaining,
    usingPack: status.usingPack,
  };
}

function consistencyKey(bible: VisualBible, characterId?: string | null): string {
  return [bible.bookId, bible.styleId, characterId ?? "scene"].join(":");
}

export async function generatePortraitImage(
  db: LibrisDatabase,
  bookId: string,
  characterId: string,
): Promise<{ bible: VisualBible; prompt: string; image: VisualImageResult }> {
  const bible = await db.getVisualBible(bookId);
  if (!bible) throw new Error("style_lock_required");
  const portrait = bible.characters.find((c) => c.characterId === characterId);
  if (!portrait?.appearanceSummary?.trim()) throw new Error("appearance_required");
  const cast = await db.listCharacters(bookId);
  const character = cast.find((c) => c.id === characterId);
  if (!character) throw new Error("character_missing");

  const prompt = buildLockedPortraitPrompt({ bible, character, portrait });
  const settings = loadAiSettings();
  const image = await generateVisualImage(settings, {
    prompt,
    kind: "portrait",
    consistencyKey: consistencyKey(bible, characterId),
  });

  const nextRef: CharacterVisualRef = {
    ...portrait,
    portraitAssetId: image.dataUrl,
  };
  const others = bible.characters.filter((c) => c.characterId !== characterId);
  const next: VisualBible = {
    ...bible,
    characters: [...others, nextRef],
    updatedAt: Date.now(),
  };
  await db.upsertVisualBible(next);
  return { bible: next, prompt, image };
}

export async function generateSceneFromSelection(
  db: LibrisDatabase,
  bookId: string,
  selection: {
    text: string;
    chapterId?: string;
    paragraphId?: string;
  },
  characterId?: string | null,
): Promise<{
  bible: VisualBible;
  scene: SceneIllustration;
  prompt: string;
  image: VisualImageResult;
}> {
  const bible = await db.getVisualBible(bookId);
  if (!bible) {
    throw new Error("style_lock_required");
  }
  let character: Character | null = null;
  let portrait: CharacterVisualRef | null = null;
  const lockId = characterId || bible.characters[0]?.characterId;
  if (lockId) {
    const cast = await db.listCharacters(bookId);
    character = cast.find((c) => c.id === lockId) ?? null;
    portrait = bible.characters.find((c) => c.characterId === lockId) ?? null;
  }
  const prompt = buildLockedScenePrompt({
    bible,
    selectionText: selection.text,
    character,
    portrait,
  });

  const settings = loadAiSettings();
  const image = await generateVisualImage(settings, {
    prompt,
    kind: "scene",
    consistencyKey: consistencyKey(bible, lockId),
  });

  const scene: SceneIllustration = {
    id: createSceneIllustrationId(),
    bookId,
    chapterId: selection.chapterId,
    paragraphId: selection.paragraphId,
    promptSummary: prompt,
    assetId: image.dataUrl,
    createdAt: Date.now(),
    source: "selection",
  };
  const next: VisualBible = {
    ...bible,
    illustrations: [scene, ...bible.illustrations].slice(0, 40),
    updatedAt: Date.now(),
  };
  await db.upsertVisualBible(next);
  return { bible: next, scene, prompt, image };
}

/** Dynamic (per-chapter) plates for a chapter, newest first. */
export function chapterDynamicIllustrations(
  bible: VisualBible | null | undefined,
  chapterId: string,
): SceneIllustration[] {
  if (!bible) return [];
  return bible.illustrations.filter(
    (s) => s.chapterId === chapterId && s.source === "chapter" && Boolean(s.assetId),
  );
}

export function illustrationsForChapter(
  bible: VisualBible | null | undefined,
  chapterId: string,
): SceneIllustration[] {
  if (!bible) return [];
  return bible.illustrations.filter((s) => s.chapterId === chapterId && Boolean(s.assetId));
}

export function keyChapterMap(
  chapters: Chapter[],
  bible: VisualBible | null | undefined,
  maxKeys = 6,
): Array<{ chapter: Chapter; illustrated: boolean; suggested: boolean }> {
  const suggested = new Set(suggestKeyChapterIndices(chapters.length, maxKeys));
  const illustratedIds = new Set(
    (bible?.illustrations ?? [])
      .filter((s) => s.chapterId && s.assetId)
      .map((s) => s.chapterId!),
  );
  return chapters.map((chapter, i) => ({
    chapter,
    illustrated: illustratedIds.has(chapter.id),
    suggested: suggested.has(i),
  }));
}

/**
 * Wave 5C: pick a key moment in the chapter and generate a Style-Locked plate.
 * Replaces prior Dynamic (`source: "chapter"`) plates for that chapter.
 */
export async function generateChapterIllustration(
  db: LibrisDatabase,
  bookId: string,
  chapter: Chapter,
  options?: {
    preferredLanguage?: string;
    characterId?: string | null;
    paragraphs?: Paragraph[];
    bookTitle?: string;
  },
): Promise<{
  bible: VisualBible;
  scene: SceneIllustration;
  prompt: string;
  image: VisualImageResult;
}> {
  const bible = await db.getVisualBible(bookId);
  if (!bible) throw new Error("style_lock_required");

  const paragraphs =
    options?.paragraphs ??
    (await db.getParagraphs(chapter.id, { limit: 120, offset: 0 }));
  if (!paragraphs.length) throw new Error("chapter_empty");

  const settings = loadAiSettings();
  const provider = createProviderFromSettings(settings);
  const bookTitle =
    options?.bookTitle ?? (await db.getBook(bookId))?.title ?? bookId;
  const moments = await proposeChapterIllustrationMoments(provider, {
    bookTitle,
    chapterTitle: chapter.title,
    chapterIndex: chapter.index,
    paragraphs: paragraphs.map((p) => ({ id: p.id, index: p.index, text: p.text })),
    preferredLanguage: options?.preferredLanguage,
    maxMoments: 1,
  });
  const moment = moments[0];
  if (!moment) throw new Error("chapter_empty");

  let character: Character | null = null;
  let portrait: CharacterVisualRef | null = null;
  const lockId = options?.characterId || bible.characters[0]?.characterId;
  if (lockId) {
    const cast = await db.listCharacters(bookId);
    character = cast.find((c) => c.id === lockId) ?? null;
    portrait = bible.characters.find((c) => c.characterId === lockId) ?? null;
  }

  const prompt = buildLockedScenePrompt({
    bible,
    selectionText: moment.excerpt,
    character,
    portrait,
  });

  const image = await generateVisualImage(settings, {
    prompt,
    kind: "scene",
    consistencyKey: consistencyKey(bible, lockId ?? `chapter:${chapter.id}`),
  });

  const scene: SceneIllustration = {
    id: createSceneIllustrationId(),
    bookId,
    chapterId: chapter.id,
    paragraphId: moment.paragraphId,
    promptSummary: prompt,
    assetId: image.dataUrl,
    createdAt: Date.now(),
    source: "chapter",
  };

  const kept = bible.illustrations.filter(
    (s) => !(s.chapterId === chapter.id && s.source === "chapter"),
  );
  const next: VisualBible = {
    ...bible,
    illustrations: [scene, ...kept].slice(0, 40),
    updatedAt: Date.now(),
  };
  await db.upsertVisualBible(next);
  return { bible: next, scene, prompt, image };
}

/**
 * Generate Dynamic Illustrations for suggested key chapters that lack a chapter plate.
 * Caps at `limit` gens this call (credits / cost).
 */
export async function generateKeyChapterIllustrations(
  db: LibrisDatabase,
  bookId: string,
  chapters: Chapter[],
  options?: {
    preferredLanguage?: string;
    limit?: number;
    maxKeys?: number;
  },
): Promise<{
  bible: VisualBible;
  generated: SceneIllustration[];
  skipped: number;
}> {
  const bible = await db.getVisualBible(bookId);
  if (!bible) throw new Error("style_lock_required");

  const limit = Math.min(4, Math.max(1, options?.limit ?? 3));
  const map = keyChapterMap(chapters, bible, options?.maxKeys ?? 6);
  const already = map.filter((m) => m.suggested && m.illustrated).length;
  const targets = map.filter((m) => m.suggested && !m.illustrated).slice(0, limit);
  const bookTitle = (await db.getBook(bookId))?.title ?? bookId;
  const generated: SceneIllustration[] = [];
  let current = bible;
  for (const t of targets) {
    const result = await generateChapterIllustration(db, bookId, t.chapter, {
      preferredLanguage: options?.preferredLanguage,
      bookTitle,
    });
    current = result.bible;
    generated.push(result.scene);
  }
  const suggestedTotal = map.filter((m) => m.suggested).length;
  return {
    bible: current,
    generated,
    skipped: Math.max(0, suggestedTotal - already - generated.length),
  };
}

export function parsePaletteInput(raw: string): string[] {
  return raw
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 8);
}

/** Wave 5D: QA Visual Bible prompts/assets vs locked Style Lock + portraits. */
export async function runVisualConsistencyCheck(
  db: LibrisDatabase,
  bookId: string,
  options?: { preferredLanguage?: string },
): Promise<VisualConsistencyResult> {
  const bible = await db.getVisualBible(bookId);
  const cast = await db.listCharacters(bookId, { confirmedOnly: true });
  const settings = loadAiSettings();
  const provider = createProviderFromSettings(settings);
  return checkVisualConsistency(provider, {
    bible,
    cast: cast.map((c) => ({ id: c.id, name: c.name })),
    preferredLanguage: options?.preferredLanguage,
  });
}

/**
 * Regenerate one flagged portrait or scene under the current Style Lock.
 * Replaces the prior asset in the Visual Bible.
 */
export async function regenerateConsistencyTarget(
  db: LibrisDatabase,
  bookId: string,
  issue: VisualConsistencyIssue,
  options?: {
    preferredLanguage?: string;
    chapters?: Chapter[];
  },
): Promise<{
  bible: VisualBible;
  image?: VisualImageResult;
}> {
  if (!issue.canRegenerate) {
    throw new Error("cannot_regenerate");
  }

  if (issue.target === "portrait" && issue.characterId) {
    const { bible, image } = await generatePortraitImage(db, bookId, issue.characterId);
    return { bible, image };
  }

  if (issue.target !== "scene" || !issue.targetId) {
    throw new Error("cannot_regenerate");
  }

  const bible = await db.getVisualBible(bookId);
  if (!bible) throw new Error("style_lock_required");
  const scene = bible.illustrations.find((s) => s.id === issue.targetId);
  if (!scene) throw new Error("scene_missing");

  if (scene.source === "chapter" && scene.chapterId) {
    const chapters = options?.chapters ?? (await db.getChapters(bookId, { limit: 450 }));
    const chapter = chapters.find((c) => c.id === scene.chapterId);
    if (!chapter) throw new Error("chapter_missing");
    const result = await generateChapterIllustration(db, bookId, chapter, {
      preferredLanguage: options?.preferredLanguage,
      characterId: issue.characterId,
    });
    return { bible: result.bible, image: result.image };
  }

  // Selection (or legacy) scene — rebuild from stored prompt excerpt under current locks.
  const selectionText = extractSceneTextFromPrompt(scene.promptSummary);
  const lockId = issue.characterId || bible.characters[0]?.characterId;
  let character: Character | null = null;
  let portrait: CharacterVisualRef | null = null;
  if (lockId) {
    const cast = await db.listCharacters(bookId);
    character = cast.find((c) => c.id === lockId) ?? null;
    portrait = bible.characters.find((c) => c.characterId === lockId) ?? null;
  }
  const prompt = buildLockedScenePrompt({
    bible,
    selectionText,
    character,
    portrait,
  });
  const settings = loadAiSettings();
  const image = await generateVisualImage(settings, {
    prompt,
    kind: "scene",
    consistencyKey: consistencyKey(bible, lockId),
  });
  const nextScene: SceneIllustration = {
    ...scene,
    promptSummary: prompt,
    assetId: image.dataUrl,
    createdAt: Date.now(),
    source: scene.source ?? "selection",
  };
  const next: VisualBible = {
    ...bible,
    illustrations: bible.illustrations.map((s) => (s.id === scene.id ? nextScene : s)),
    updatedAt: Date.now(),
  };
  await db.upsertVisualBible(next);
  return { bible: next, image };
}

/** Regenerate up to `limit` fixable consistency issues (credit-aware). */
export async function regenerateConsistencyIssues(
  db: LibrisDatabase,
  bookId: string,
  issues: VisualConsistencyIssue[],
  options?: {
    preferredLanguage?: string;
    chapters?: Chapter[];
    limit?: number;
  },
): Promise<{ bible: VisualBible | null; fixed: number }> {
  const limit = Math.min(4, Math.max(1, options?.limit ?? 3));
  const targets = issues.filter((i) => i.canRegenerate).slice(0, limit);
  let bible: VisualBible | null = await db.getVisualBible(bookId);
  let fixed = 0;
  const seen = new Set<string>();
  for (const issue of targets) {
    const key = `${issue.target}:${issue.targetId ?? issue.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      const result = await regenerateConsistencyTarget(db, bookId, issue, options);
      bible = result.bible;
      fixed += 1;
    } catch {
      // Skip failed targets; caller re-runs check.
    }
  }
  return { bible, fixed };
}
