import type { Book, Character, Chapter, SpoilerMode } from "@libris/core";
import { createCharacterId } from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import {
  createProviderFromSettings,
  extractCharacters,
  generateCharacterDossier,
  loadAiSettings,
  type CharacterExtractProposal,
} from "@libris/ai";
import { immersionAuthors, loadPriorDigest } from "./bookImmersion";
import type { AppLocale } from "./locale";

function absorbChapterIndex(
  spoilerMode: SpoilerMode,
  chapterIndex: number,
  chapterCount: number,
): number {
  if (spoilerMode === "book") return Math.max(0, chapterCount - 1);
  return chapterIndex;
}

/** Inclusive max chapter for spoiler-aware character visibility. */
export function characterSpoilerBound(
  spoilerMode: SpoilerMode,
  chapterIndex: number,
  chapterCount: number,
): number | undefined {
  if (spoilerMode === "book") return undefined;
  return absorbChapterIndex(spoilerMode, chapterIndex, chapterCount);
}

export async function loadBookCorpusForCast(
  db: LibrisDatabase,
  chapters: Chapter[],
  spoilerMode: SpoilerMode,
  chapterIndex: number,
): Promise<{ outline: string[]; corpus: string; bound: number }> {
  const bound = absorbChapterIndex(spoilerMode, chapterIndex, chapters.length);
  const { outline, priorDigest } = await loadPriorDigest(db, chapters, bound);
  const current = chapters[bound];
  let currentText = "";
  if (current) {
    const paras = await db.getParagraphs(current.id, { limit: 80, offset: 0 });
    currentText = paras
      .map((p) => p.text.trim())
      .filter(Boolean)
      .join("\n\n");
    if (currentText.length > 4000) currentText = `${currentText.slice(0, 3999)}…`;
  }
  const corpus = [priorDigest, currentText ? `## ${current?.title ?? "Current"}\n${currentText}` : ""]
    .filter(Boolean)
    .join("\n\n");
  return { outline, corpus, bound };
}

export async function proposeCharactersFromBook(
  db: LibrisDatabase,
  book: Book,
  chapters: Chapter[],
  spoilerMode: SpoilerMode,
  chapterIndex: number,
  locale: AppLocale,
): Promise<CharacterExtractProposal[]> {
  const { outline, corpus, bound } = await loadBookCorpusForCast(
    db,
    chapters,
    spoilerMode,
    chapterIndex,
  );
  const provider = createProviderFromSettings(loadAiSettings());
  return extractCharacters(provider, {
    bookId: book.id,
    bookTitle: book.title,
    authors: immersionAuthors(book),
    chapterOutline: outline,
    corpus,
    spoilerMode,
    chapterIndex: bound,
    chapterCount: Math.max(1, chapters.length),
    preferredLanguage: locale,
  });
}

/** Merge AI proposals into DB as unconfirmed (skip exact-name duplicates). */
export async function mergeCharacterProposals(
  db: LibrisDatabase,
  bookId: string,
  proposals: CharacterExtractProposal[],
): Promise<Character[]> {
  const existing = await db.listCharacters(bookId);
  const byName = new Map(existing.map((c) => [c.name.toLowerCase(), c]));
  const now = Date.now();
  const created: Character[] = [];

  for (const p of proposals) {
    const key = p.name.toLowerCase();
    const prev = byName.get(key);
    if (prev) {
      const aliases = [...new Set([...prev.aliases, ...p.aliases])];
      const updated: Character = {
        ...prev,
        aliases,
        firstSeenChapter: Math.min(prev.firstSeenChapter, p.firstSeenChapter),
        updatedAt: now,
      };
      await db.upsertCharacter(updated);
      created.push(updated);
      continue;
    }
    const row: Character = {
      id: createCharacterId(),
      bookId,
      name: p.name,
      aliases: p.aliases,
      firstSeenChapter: p.firstSeenChapter,
      confirmed: false,
      createdAt: now,
      updatedAt: now,
    };
    await db.upsertCharacter(row);
    byName.set(key, row);
    created.push(row);
  }
  return created;
}

export async function fetchCharacterDossier(
  db: LibrisDatabase,
  book: Book,
  chapters: Chapter[],
  character: Character,
  spoilerMode: SpoilerMode,
  chapterIndex: number,
  locale: AppLocale,
): Promise<string> {
  const { outline, corpus, bound } = await loadBookCorpusForCast(
    db,
    chapters,
    spoilerMode,
    chapterIndex,
  );
  const provider = createProviderFromSettings(loadAiSettings());
  return generateCharacterDossier(provider, {
    bookTitle: book.title,
    characterName: character.name,
    aliases: character.aliases,
    firstSeenChapter: character.firstSeenChapter,
    chapterOutline: outline,
    corpus,
    spoilerMode,
    chapterIndex: bound,
    chapterCount: Math.max(1, chapters.length),
    preferredLanguage: locale,
    existingSummary: character.summary,
  });
}

/** FTS query string from character name + aliases. */
export function characterMentionQuery(character: Character): string {
  const parts = [character.name, ...character.aliases]
    .map((s) => s.trim())
    .filter(Boolean);
  // Prefer primary name for MATCH; aliases searched separately by UI if needed.
  return parts[0] ?? character.name;
}
