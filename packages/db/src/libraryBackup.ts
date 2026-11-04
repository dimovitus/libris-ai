import type {
  Book,
  BookDna,
  BookPlot,
  BookVersion,
  Bookmark,
  CanonFact,
  Chapter,
  Character,
  Highlight,
  Note,
  Paragraph,
  ReadingProgress,
  TimelineEvent,
  VisualBible,
  WorldBible,
} from "@libris/core";
import type { LibrisDatabase } from "./types.js";
import { validatePlayDraftRecord, validatePlaySessionRecord, type PlayDraftRecord, type PlaySessionRecord } from "./play.js";

/** Stable format id for file-based library sync (Wave 6G). */
export const LIBRARY_BACKUP_FORMAT = "libris-library-backup";

/** Payload schema version — bump when restore rules change. */
export const LIBRARY_BACKUP_VERSION = 3;

export interface LibraryBackupManifest {
  format: typeof LIBRARY_BACKUP_FORMAT;
  version: number;
  exportedAt: number;
  bookCount: number;
  app: "libris-ai";
}

/** One book + Book Model layers (CONTENT · MEMORY · CANON · VISUAL · VERSIONS). */
export interface LibraryBackupBookEntry {
  /** Optional for version 1 backups. Includes the immutable scenario and all turns. */
  playSessions?: PlaySessionRecord[];
  playDrafts?: PlayDraftRecord[];
  book: Book;
  chapters: Chapter[];
  paragraphs: Paragraph[];
  progress: ReadingProgress | null;
  highlights: Highlight[];
  notes: Note[];
  bookmarks: Bookmark[];
  characters: Character[];
  canonFacts: CanonFact[];
  timelineEvents: TimelineEvent[];
  dna: BookDna | null;
  visualBible: VisualBible | null;
  worldBible: WorldBible | null;
  plot: BookPlot | null;
  version: BookVersion | null;
}

export interface LibraryBackupPayload {
  manifest: LibraryBackupManifest;
  books: LibraryBackupBookEntry[];
}

export interface LibraryBackupRestoreResult {
  bookCount: number;
  deletedCount: number;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function asString(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

function asNumber(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

/** Collect full library state via public DB APIs (no raw SQLite dump). */
export async function buildLibraryBackup(db: LibrisDatabase): Promise<LibraryBackupPayload> {
  const list = await db.listBooks();
  const books: LibraryBackupBookEntry[] = [];

  for (const book of list) {
    const [chapters, paragraphs, progress, highlights, notes, bookmarks] = await Promise.all([
      db.getChapters(book.id),
      db.getParagraphsForBook(book.id),
      db.getProgress(book.id),
      db.listHighlights(book.id),
      db.listNotes(book.id),
      db.listBookmarks(book.id),
    ]);
    const [characters, canonFacts, timelineEvents, dna, visualBible, worldBible, plot, version] =
      await Promise.all([
        db.listCharacters(book.id),
        db.listCanonFacts(book.id),
        db.listTimelineEvents(book.id),
        db.getBookDna(book.id),
        db.getVisualBible(book.id),
        db.getWorldBible(book.id),
        db.getBookPlot(book.id),
        db.getBookVersion(book.id),
      ]);

    const playSessions = await db.listPlaySessions(book.id);
    const playDrafts = await db.listPlayDrafts(book.id);
    books.push({
      playDrafts,
      playSessions,
      book,
      chapters,
      paragraphs,
      progress,
      highlights,
      notes,
      bookmarks,
      characters,
      canonFacts,
      timelineEvents,
      dna,
      visualBible,
      worldBible,
      plot,
      version,
    });
  }

  const exportedAt = Date.now();
  return {
    manifest: {
      format: LIBRARY_BACKUP_FORMAT,
      version: LIBRARY_BACKUP_VERSION,
      exportedAt,
      bookCount: books.length,
      app: "libris-ai",
    },
    books,
  };
}

/**
 * Validate a parsed backup payload. Throws on unsupported / corrupt files.
 * Keeps typing light — restore trusts structural presence of book rows.
 */
export function parseLibraryBackupPayload(raw: unknown): LibraryBackupPayload {
  if (!isRecord(raw)) throw new Error("Invalid backup: expected JSON object.");
  const manifestRaw = raw.manifest;
  if (!isRecord(manifestRaw)) throw new Error("Invalid backup: missing manifest.");
  if (manifestRaw.format !== LIBRARY_BACKUP_FORMAT) {
    throw new Error("Invalid backup: not a Libris library backup.");
  }
  const version = asNumber(manifestRaw.version);
  if (version == null || version < 1 || version > LIBRARY_BACKUP_VERSION) {
    throw new Error(`Unsupported backup version: ${String(manifestRaw.version)}`);
  }
  const booksRaw = raw.books;
  if (!Array.isArray(booksRaw)) throw new Error("Invalid backup: missing books array.");

  const books: LibraryBackupBookEntry[] = [];
  const playIds = new Set<string>();
  const draftIds = new Set<string>();
  for (const entry of booksRaw) {
    if (!isRecord(entry) || !isRecord(entry.book)) {
      throw new Error("Invalid backup: book entry malformed.");
    }
    const id = asString(entry.book.id);
    const title = asString(entry.book.title);
    if (!id || !title) throw new Error("Invalid backup: book missing id/title.");
    if (!Array.isArray(entry.chapters) || !Array.isArray(entry.paragraphs)) {
      throw new Error(`Invalid backup: book ${id} missing chapters/paragraphs.`);
    }
    if (entry.playSessions !== undefined) {
      if (!Array.isArray(entry.playSessions)) throw new Error("Invalid backup: malformed Play sessions");
      for (const session of entry.playSessions) {
        if (!isRecord(session) || session.sourceBookId !== id) throw new Error("Invalid backup: Play source mismatch");
        validatePlaySessionRecord(session as unknown as PlaySessionRecord);
        if (playIds.has(String(session.id))) throw new Error("Invalid backup: duplicate Play session");
        playIds.add(String(session.id));
      }
    }
    if (entry.playDrafts !== undefined) {
      if (!Array.isArray(entry.playDrafts)) throw new Error("Invalid backup: malformed Play drafts");
      for (const draft of entry.playDrafts) {
        if (!isRecord(draft) || draft.sourceBookId !== id) throw new Error("Invalid backup: Play draft source mismatch");
        validatePlayDraftRecord(draft as unknown as PlayDraftRecord);
        if (draftIds.has(String(draft.id))) throw new Error("Invalid backup: duplicate Play draft");
        draftIds.add(String(draft.id));
      }
    }
    books.push(entry as unknown as LibraryBackupBookEntry);
  }

  const exportedAt = asNumber(manifestRaw.exportedAt) ?? Date.now();
  return {
    manifest: {
      format: LIBRARY_BACKUP_FORMAT,
      version,
      exportedAt,
      bookCount: books.length,
      app: "libris-ai",
    },
    books,
  };
}

/**
 * Replace-all restore: delete every local book, then import backup entries.
 * Does not touch plan / Lifetime / credits / AI keys (device prefs stay put).
 */
export async function restoreLibraryBackup(
  db: LibrisDatabase,
  payload: LibraryBackupPayload,
): Promise<LibraryBackupRestoreResult> {
  // Validate Play payloads before the existing replace-all restore deletes books.
  parseLibraryBackupPayload(payload);
  const existing = await db.listBooks();
  for (const b of existing) {
    await db.deleteBook(b.id);
  }

  // Content first (roots and remixes alike), then overlays.
  for (const entry of payload.books) {
    await db.saveNormalizedBook({
      book: entry.book,
      chapters: entry.chapters,
      paragraphs: entry.paragraphs,
    });
  }

  for (const entry of payload.books) {
    if (entry.progress) await db.upsertProgress(entry.progress);
    for (const h of entry.highlights ?? []) await db.addHighlight(h);
    for (const n of entry.notes ?? []) await db.addNote(n);
    for (const bm of entry.bookmarks ?? []) await db.addBookmark(bm);
    for (const c of entry.characters ?? []) await db.upsertCharacter(c);
    for (const f of entry.canonFacts ?? []) await db.upsertCanonFact(f);
    for (const e of entry.timelineEvents ?? []) await db.upsertTimelineEvent(e);
    if (entry.dna) await db.upsertBookDna(entry.book.id, entry.dna);
    if (entry.visualBible) await db.upsertVisualBible(entry.visualBible);
    if (entry.worldBible) await db.upsertWorldBible(entry.worldBible);
    if (entry.plot) await db.upsertBookPlot(entry.plot);
    if (entry.version) await db.upsertBookVersion(entry.version);
    for (const session of entry.playSessions ?? []) await db.createPlaySession(session);
    for (const draft of entry.playDrafts ?? []) await db.createPlayDraft(draft);
  }

  return {
    bookCount: payload.books.length,
    deletedCount: existing.length,
  };
}
