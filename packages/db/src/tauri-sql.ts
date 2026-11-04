import type {
  Bookmark,
  BookDna,
  CanonFact,
  Chapter,
  Character,
  Highlight,
  Note,
  NormalizedBook,
  Paragraph,
  ReadingProgress,
  TimelineEvent,
  VisualBible,
  WorldBible,
  BookPlot,
  BookVersion,
  Book,
} from "@libris/core";
import Database from "@tauri-apps/plugin-sql";
import { SCHEMA_SQL } from "./schema.js";
import { playSessionStorage, type PlaySessionRecord, type PlayDraftRecord } from "./play.js";
import {
  applyPerBookLimit,
  buildFtsMatchQuery,
  mapFtsRow,
  type BookSearchHit,
  type SearchBookOptions,
  type SearchLibraryOptions,
} from "./fts.js";
import type {
  LibrisDatabase,
  ListCanonFactsOptions,
  ListCharactersOptions,
  ListTimelineEventsOptions,
} from "./types.js";
import {
  rowToBook,
  rowToBookmark,
  rowToCanonFact,
  rowToChapter,
  rowToCharacter,
  rowToHighlight,
  rowToNote,
  rowToParagraph,
  rowToProgress,
  rowToTimelineEvent,
  rowToBookVersion,
  parseBookDnaJson,
  parseVisualBibleJson,
  parseWorldBibleJson,
  parseBookPlotJson,
  schemaStatements,
  type SqlRow,
} from "./mappers.js";

/** Keep well under SQLite / sqlx bind-variable limits. */
const CHAPTER_BATCH = 80;
const PARAGRAPH_BATCH = 60;
/**
 * Durable SQLite via Tauri plugin — file lives in app data dir.
 * Query params use $1…$n (sqlx / SQLite).
 *
 * Important: plugin-sql uses a sqlx connection *pool*. Each execute/select may
 * use a different connection, so BEGIN/COMMIT as separate execute() calls do
 * not form a real transaction and can leave an orphaned write lock
 * (SQLITE_BUSY / "database is locked") — common after large FB2 imports.
 */
export class TauriSqlLibrisDatabase implements LibrisDatabase {
  private playStorage() {
    return playSessionStorage({
      select: (sql, params) => this.enqueue(() => this.requireDb().select<Record<string, unknown>[]>(sql, params)),
      execute: (sql, params) => this.enqueue(async () => (await this.requireDb().execute(sql, params)).rowsAffected),
    });
  }
  listPlayDrafts(bookId: string) { return this.playStorage().listPlayDrafts(bookId); }
  createPlayDraft(record: PlayDraftRecord) { return this.playStorage().createPlayDraft(record); }
  listPlaySessions(bookId: string) { return this.playStorage().listPlaySessions(bookId); }
  getPlaySession(id: string) { return this.playStorage().getPlaySession(id); }
  createPlaySession(record: PlaySessionRecord) { return this.playStorage().createPlaySession(record); }
  updatePlaySession(id: string, turn: number, save: string, time: number) {
    return this.playStorage().updatePlaySession(id, turn, save, time);
  }
  private db: Database | null = null;
  /** Serialize all DB work so pool checkouts never overlap from the JS side. */
  private chain: Promise<unknown> = Promise.resolve();
  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.chain.then(fn, fn);
    this.chain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
  async init(): Promise<void> {
    if (this.db) return;
    this.db = await Database.load("sqlite:libris.db");
    await this.db.execute("PRAGMA foreign_keys = ON");
    // WAL + busy_timeout: readers/writers wait instead of failing with code 5.
    try {
      await this.db.select("PRAGMA journal_mode = WAL");
    } catch {
      // Some environments may reject WAL; continue with default journal.
    }
    await this.db.execute("PRAGMA busy_timeout = 8000");
    for (const statement of schemaStatements(SCHEMA_SQL)) {
      await this.db.execute(statement);
    }
    try {
      await this.db.execute(
        `ALTER TABLE books ADD COLUMN origin TEXT NOT NULL DEFAULT 'imported'`,
      );
    } catch {
      // already migrated
    }
    try {
      await this.db.execute(`ALTER TABLE books ADD COLUMN footnotes_json TEXT`);
    } catch {
      // already migrated
    }
    try {
      await this.db.execute(`ALTER TABLE books ADD COLUMN source_book_id TEXT`);
    } catch {
      // already migrated
    }
    try {
      await this.db.execute(`ALTER TABLE books ADD COLUMN condense_map_json TEXT`);
    } catch {
      // already migrated
    }
  }
  private requireDb(): Database {
    if (!this.db) throw new Error("Database not initialized. Call init() first.");
    return this.db;
  }
  private async select<T extends SqlRow>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.enqueue(() => this.requireDb().select<T[]>(sql, params));
  }
  private async execute(sql: string, params: unknown[] = []): Promise<void> {
    await this.enqueue(async () => {
      await this.requireDb().execute(sql, params);
    });
  }
  /** Run many statements on the pool without interleaving other app queries. */
  private async withExclusive<T>(fn: (db: Database) => Promise<T>): Promise<T> {
    return this.enqueue(() => fn(this.requireDb()));
  }
  async saveNormalizedBook(data: NormalizedBook): Promise<void> {
    const { book, chapters, paragraphs } = data;
    await this.withExclusive(async (db) => {
      // No BEGIN/COMMIT: pool connections are not sticky across execute() calls.
      try {
        await db.execute(
          `INSERT OR REPLACE INTO books
            (id, title, authors_json, language, description, cover_data_url, format, origin, source_path, source_book_id, footnotes_json, condense_map_json, imported_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
          [
            book.id,
            book.title,
            JSON.stringify(book.authors),
            book.language ?? null,
            book.description ?? null,
            book.coverDataUrl ?? null,
            book.format,
            book.origin ?? "imported",
            book.sourcePath ?? null,
            book.sourceBookId ?? null,
            book.footnotes?.length ? JSON.stringify(book.footnotes) : null,
            book.condenseMap ? JSON.stringify(book.condenseMap) : null,
            book.importedAt,
            book.updatedAt,
          ],
        );
        for (let i = 0; i < chapters.length; i += CHAPTER_BATCH) {
          const batch = chapters.slice(i, i + CHAPTER_BATCH);
          const values: string[] = [];
          const params: unknown[] = [];
          let p = 1;
          for (const ch of batch) {
            values.push(`($${p}, $${p + 1}, $${p + 2}, $${p + 3}, $${p + 4})`);
            params.push(ch.id, ch.bookId, ch.index, ch.title, ch.href ?? null);
            p += 5;
          }
          await db.execute(
            `INSERT OR REPLACE INTO chapters (id, book_id, idx, title, href) VALUES ${values.join(", ")}`,
            params,
          );
        }
        for (let i = 0; i < paragraphs.length; i += PARAGRAPH_BATCH) {
          const batch = paragraphs.slice(i, i + PARAGRAPH_BATCH);
          const values: string[] = [];
          const params: unknown[] = [];
          let p = 1;
          for (const para of batch) {
            values.push(`($${p}, $${p + 1}, $${p + 2}, $${p + 3}, $${p + 4})`);
            params.push(para.id, para.bookId, para.chapterId, para.index, para.text);
            p += 5;
          }
          await db.execute(
            `INSERT OR REPLACE INTO paragraphs (id, book_id, chapter_id, idx, text) VALUES ${values.join(", ")}`,
            params,
          );
        }
        await db.execute(
          `INSERT OR IGNORE INTO reading_progress
            (book_id, chapter_id, chapter_index, paragraph_id, percent, updated_at)
           VALUES ($1, $2, 0, NULL, 0, $3)`,
          [book.id, chapters[0]?.id ?? "", book.importedAt],
        );
        await this.reindexBookFtsWith(db, book.id);
      } catch (e) {
        // Best-effort cleanup so a failed FB2 import does not leave a half-book.
        try {
          await db.execute(`DELETE FROM book_fts WHERE book_id = $1`, [book.id]);
          await db.execute(`DELETE FROM books WHERE id = $1`, [book.id]);
        } catch {
          // ignore cleanup errors; rethrow original
        }
        throw e;
      }
    });
  }
  async listBooks(): Promise<Book[]> {
    const rows = await this.select(
      `SELECT * FROM books ORDER BY updated_at DESC`,
    );
    return rows.map(rowToBook);
  }
  async getBook(bookId: string): Promise<Book | null> {
    const rows = await this.select(`SELECT * FROM books WHERE id = $1`, [bookId]);
    return rows[0] ? rowToBook(rows[0]) : null;
  }
  async updateBookDescription(bookId: string, description: string): Promise<void> {
    const now = Date.now();
    await this.execute(`UPDATE books SET description = $1, updated_at = $2 WHERE id = $3`, [
      description,
      now,
      bookId,
    ]);
  }

  async updateBookCover(bookId: string, cover: string | null): Promise<void> {
    await this.execute(`UPDATE books SET cover_data_url = $1, updated_at = $2 WHERE id = $3`, [cover, Date.now(), bookId]);
  }
  async deleteBook(bookId: string): Promise<void> {
    await this.execute(`DELETE FROM book_fts WHERE book_id = $1`, [bookId]);
    await this.execute(`DELETE FROM books WHERE id = $1`, [bookId]);
  }
  async getChapters(
    bookId: string,
    options?: { limit?: number },
  ): Promise<Chapter[]> {
    if (options?.limit != null) {
      const rows = await this.select(
        `SELECT * FROM chapters WHERE book_id = $1 ORDER BY idx ASC LIMIT $2`,
        [bookId, options.limit],
      );
      return rows.map(rowToChapter);
    }
    const rows = await this.select(
      `SELECT * FROM chapters WHERE book_id = $1 ORDER BY idx ASC`,
      [bookId],
    );
    return rows.map(rowToChapter);
  }

  async countChapters(bookId: string): Promise<number> {
    const rows = await this.select<{ c: number }>(
      `SELECT COUNT(*) as c FROM chapters WHERE book_id = $1`,
      [bookId],
    );
    return Number(rows[0]?.c ?? 0);
  }
  async getParagraphs(
    chapterId: string,
    options?: { limit?: number; offset?: number },
  ): Promise<Paragraph[]> {
    if (options?.limit != null) {
      const rows = await this.select(
        `SELECT * FROM paragraphs WHERE chapter_id = $1 ORDER BY idx ASC LIMIT $2 OFFSET $3`,
        [chapterId, options.limit, options.offset ?? 0],
      );
      return rows.map(rowToParagraph);
    }
    const rows = await this.select(
      `SELECT * FROM paragraphs WHERE chapter_id = $1 ORDER BY idx ASC`,
      [chapterId],
    );
    return rows.map(rowToParagraph);
  }

  async countParagraphs(chapterId: string): Promise<number> {
    const rows = await this.select<{ c: number }>(
      `SELECT COUNT(*) as c FROM paragraphs WHERE chapter_id = $1`,
      [chapterId],
    );
    return Number(rows[0]?.c ?? 0);
  }
  async getParagraphsForBook(bookId: string): Promise<Paragraph[]> {
    const rows = await this.select(
      `SELECT * FROM paragraphs WHERE book_id = $1 ORDER BY chapter_id, idx ASC`,
      [bookId],
    );
    return rows.map(rowToParagraph);
  }
  async upsertProgress(progress: ReadingProgress): Promise<void> {
    await this.withExclusive(async (db) => {
      await db.execute(
        `INSERT OR REPLACE INTO reading_progress
          (book_id, chapter_id, chapter_index, paragraph_id, percent, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          progress.bookId,
          progress.chapterId,
          progress.chapterIndex,
          progress.paragraphId ?? null,
          progress.percent,
          progress.updatedAt,
        ],
      );
      await db.execute(`UPDATE books SET updated_at = $1 WHERE id = $2`, [
        progress.updatedAt,
        progress.bookId,
      ]);
    });
  }
  async getProgress(bookId: string): Promise<ReadingProgress | null> {
    const rows = await this.select(
      `SELECT * FROM reading_progress WHERE book_id = $1`,
      [bookId],
    );
    return rows[0] ? rowToProgress(rows[0]) : null;
  }
  async addHighlight(highlight: Highlight): Promise<void> {
    await this.execute(
      `INSERT INTO highlights
        (id, book_id, chapter_id, paragraph_id, start_offset, end_offset, text, color, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        highlight.id,
        highlight.bookId,
        highlight.chapterId,
        highlight.paragraphId,
        highlight.startOffset,
        highlight.endOffset,
        highlight.text,
        highlight.color,
        highlight.createdAt,
      ],
    );
  }
  async listHighlights(bookId: string, chapterId?: string): Promise<Highlight[]> {
    const rows = chapterId
      ? await this.select(
          `SELECT * FROM highlights WHERE book_id = $1 AND chapter_id = $2 ORDER BY created_at DESC`,
          [bookId, chapterId],
        )
      : await this.select(
          `SELECT * FROM highlights WHERE book_id = $1 ORDER BY created_at DESC`,
          [bookId],
        );
    return rows.map(rowToHighlight);
  }
  async deleteHighlight(id: string): Promise<void> {
    await this.execute(`DELETE FROM highlights WHERE id = $1`, [id]);
  }
  async addNote(note: Note): Promise<void> {
    await this.execute(
      `INSERT INTO notes
        (id, book_id, chapter_id, paragraph_id, start_offset, end_offset, quote, body, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        note.id,
        note.bookId,
        note.chapterId,
        note.paragraphId ?? null,
        note.startOffset ?? null,
        note.endOffset ?? null,
        note.quote ?? null,
        note.body,
        note.createdAt,
        note.updatedAt,
      ],
    );
  }
  async listNotes(bookId: string): Promise<Note[]> {
    const rows = await this.select(
      `SELECT * FROM notes WHERE book_id = $1 ORDER BY created_at DESC`,
      [bookId],
    );
    return rows.map(rowToNote);
  }
  async deleteNote(id: string): Promise<void> {
    await this.execute(`DELETE FROM notes WHERE id = $1`, [id]);
  }
  async addBookmark(bookmark: Bookmark): Promise<void> {
    await this.execute(
      `INSERT INTO bookmarks (id, book_id, chapter_id, paragraph_id, label, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        bookmark.id,
        bookmark.bookId,
        bookmark.chapterId,
        bookmark.paragraphId ?? null,
        bookmark.label ?? null,
        bookmark.createdAt,
      ],
    );
  }
  async listBookmarks(bookId: string): Promise<Bookmark[]> {
    const rows = await this.select(
      `SELECT * FROM bookmarks WHERE book_id = $1 ORDER BY created_at DESC`,
      [bookId],
    );
    return rows.map(rowToBookmark);
  }
  async deleteBookmark(id: string): Promise<void> {
    await this.execute(`DELETE FROM bookmarks WHERE id = $1`, [id]);
  }

  async listCharacters(
    bookId: string,
    options?: ListCharactersOptions,
  ): Promise<Character[]> {
    const clauses = [`book_id = $1`];
    const params: unknown[] = [bookId];
    let n = 2;
    if (options?.maxFirstSeenChapter != null) {
      clauses.push(`first_seen_chapter <= $${n++}`);
      params.push(options.maxFirstSeenChapter);
    }
    if (options?.confirmedOnly) {
      clauses.push(`confirmed = 1`);
    }
    const rows = await this.select(
      `SELECT * FROM characters WHERE ${clauses.join(" AND ")}
       ORDER BY first_seen_chapter ASC, name COLLATE NOCASE ASC`,
      params,
    );
    return rows.map(rowToCharacter);
  }

  async upsertCharacter(character: Character): Promise<void> {
    await this.execute(
      `INSERT INTO characters
        (id, book_id, name, aliases_json, first_seen_chapter, summary, confirmed, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         aliases_json = excluded.aliases_json,
         first_seen_chapter = excluded.first_seen_chapter,
         summary = excluded.summary,
         confirmed = excluded.confirmed,
         updated_at = excluded.updated_at`,
      [
        character.id,
        character.bookId,
        character.name,
        JSON.stringify(character.aliases ?? []),
        character.firstSeenChapter,
        character.summary ?? null,
        character.confirmed ? 1 : 0,
        character.createdAt,
        character.updatedAt,
      ],
    );
  }

  async deleteCharacter(id: string): Promise<void> {
    await this.execute(`DELETE FROM characters WHERE id = $1`, [id]);
  }

  async listCanonFacts(
    bookId: string,
    options?: ListCanonFactsOptions,
  ): Promise<CanonFact[]> {
    const clauses = [`book_id = $1`];
    const params: unknown[] = [bookId];
    let n = 2;
    if (options?.maxChapterIndex != null) {
      clauses.push(`chapter_index <= $${n++}`);
      params.push(options.maxChapterIndex);
    }
    if (options?.includeSpoilerFacts === false) {
      clauses.push(`spoiler = 0`);
    }
    if (options?.confirmedOnly) {
      clauses.push(`confirmed = 1`);
    }
    const rows = await this.select(
      `SELECT * FROM canon_facts WHERE ${clauses.join(" AND ")}
       ORDER BY chapter_index ASC, created_at ASC`,
      params,
    );
    return rows.map(rowToCanonFact);
  }

  async upsertCanonFact(fact: CanonFact): Promise<void> {
    await this.execute(
      `INSERT INTO canon_facts
        (id, book_id, chapter_index, text, spoiler, character_id, confirmed, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT(id) DO UPDATE SET
         chapter_index = excluded.chapter_index,
         text = excluded.text,
         spoiler = excluded.spoiler,
         character_id = excluded.character_id,
         confirmed = excluded.confirmed,
         updated_at = excluded.updated_at`,
      [
        fact.id,
        fact.bookId,
        fact.chapterIndex,
        fact.text,
        fact.spoiler ? 1 : 0,
        fact.characterId ?? null,
        fact.confirmed ? 1 : 0,
        fact.createdAt,
        fact.updatedAt,
      ],
    );
  }

  async deleteCanonFact(id: string): Promise<void> {
    await this.execute(`DELETE FROM canon_facts WHERE id = $1`, [id]);
  }

  async listTimelineEvents(
    bookId: string,
    options?: ListTimelineEventsOptions,
  ): Promise<TimelineEvent[]> {
    const clauses = [`book_id = $1`];
    const params: unknown[] = [bookId];
    let n = 2;
    if (options?.maxChapterIndex != null) {
      clauses.push(`chapter_index <= $${n++}`);
      params.push(options.maxChapterIndex);
    }
    if (options?.confirmedOnly) {
      clauses.push(`confirmed = 1`);
    }
    const rows = await this.select(
      `SELECT * FROM timeline_events WHERE ${clauses.join(" AND ")}
       ORDER BY chapter_index ASC, sort_order ASC, created_at ASC`,
      params,
    );
    return rows.map(rowToTimelineEvent);
  }

  async upsertTimelineEvent(event: TimelineEvent): Promise<void> {
    await this.execute(
      `INSERT INTO timeline_events
        (id, book_id, chapter_index, summary, sort_order, confirmed, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT(id) DO UPDATE SET
         chapter_index = excluded.chapter_index,
         summary = excluded.summary,
         sort_order = excluded.sort_order,
         confirmed = excluded.confirmed,
         updated_at = excluded.updated_at`,
      [
        event.id,
        event.bookId,
        event.chapterIndex,
        event.summary,
        event.sortOrder,
        event.confirmed ? 1 : 0,
        event.createdAt,
        event.updatedAt,
      ],
    );
  }

  async deleteTimelineEvent(id: string): Promise<void> {
    await this.execute(`DELETE FROM timeline_events WHERE id = $1`, [id]);
  }

  async getBookDna(bookId: string): Promise<BookDna | null> {
    const rows = await this.select<{ dna_json: string }>(
      `SELECT dna_json FROM book_dna WHERE book_id = $1`,
      [bookId],
    );
    if (!rows[0]?.dna_json) return null;
    return parseBookDnaJson(String(rows[0].dna_json));
  }

  async upsertBookDna(bookId: string, dna: BookDna): Promise<void> {
    const now = Date.now();
    await this.execute(
      `INSERT OR REPLACE INTO book_dna (book_id, dna_json, updated_at) VALUES ($1, $2, $3)`,
      [bookId, JSON.stringify(dna), now],
    );
  }

  async getVisualBible(bookId: string): Promise<VisualBible | null> {
    const rows = await this.select<{ bible_json: string }>(
      `SELECT bible_json FROM visual_bible WHERE book_id = $1`,
      [bookId],
    );
    if (!rows[0]?.bible_json) return null;
    return parseVisualBibleJson(String(rows[0].bible_json), bookId);
  }

  async upsertVisualBible(bible: VisualBible): Promise<void> {
    const now = Date.now();
    const payload: VisualBible = { ...bible, updatedAt: now };
    await this.execute(
      `INSERT OR REPLACE INTO visual_bible (book_id, bible_json, updated_at) VALUES ($1, $2, $3)`,
      [bible.bookId, JSON.stringify(payload), now],
    );
  }

  async getWorldBible(bookId: string): Promise<WorldBible | null> {
    const rows = await this.select<{ bible_json: string }>(
      `SELECT bible_json FROM world_bible WHERE book_id = $1`,
      [bookId],
    );
    if (!rows[0]?.bible_json) return null;
    return parseWorldBibleJson(String(rows[0].bible_json), bookId);
  }

  async upsertWorldBible(bible: WorldBible): Promise<void> {
    const now = Date.now();
    const payload: WorldBible = { ...bible, updatedAt: now };
    await this.execute(
      `INSERT OR REPLACE INTO world_bible (book_id, bible_json, updated_at) VALUES ($1, $2, $3)`,
      [bible.bookId, JSON.stringify(payload), now],
    );
  }

  async getBookPlot(bookId: string): Promise<BookPlot | null> {
    const rows = await this.select<{ plot_json: string }>(
      `SELECT plot_json FROM book_plot WHERE book_id = $1`,
      [bookId],
    );
    if (!rows[0]?.plot_json) return null;
    return parseBookPlotJson(String(rows[0].plot_json), bookId);
  }

  async upsertBookPlot(plot: BookPlot): Promise<void> {
    const now = Date.now();
    const payload: BookPlot = { ...plot, updatedAt: now };
    await this.execute(
      `INSERT OR REPLACE INTO book_plot (book_id, plot_json, updated_at) VALUES ($1, $2, $3)`,
      [plot.bookId, JSON.stringify(payload), now],
    );
  }

  async getBookVersion(bookId: string): Promise<BookVersion | null> {
    const rows = await this.select<Record<string, unknown>>(
      `SELECT * FROM book_versions WHERE book_id = $1`,
      [bookId],
    );
    if (!rows[0]) return null;
    return rowToBookVersion(rows[0]);
  }

  async upsertBookVersion(version: BookVersion): Promise<void> {
    await this.execute(
      `INSERT OR REPLACE INTO book_versions (
        id, book_id, root_book_id, parent_book_id, label, remix_dimension, remix_detail, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        version.id,
        version.bookId,
        version.rootBookId,
        version.parentBookId,
        version.label,
        version.remixDimension ?? null,
        version.remixDetail ?? null,
        version.createdAt,
      ],
    );
  }

  async listBookVersions(rootBookId: string): Promise<BookVersion[]> {
    const rows = await this.select<Record<string, unknown>>(
      `SELECT * FROM book_versions WHERE root_book_id = $1 ORDER BY created_at ASC`,
      [rootBookId],
    );
    return rows.map(rowToBookVersion);
  }

  async getCondenseCheckpointJson(sourceBookId: string): Promise<string | null> {
    const rows = await this.select<{ checkpoint_json: string }>(
      `SELECT checkpoint_json FROM condense_checkpoints WHERE source_book_id = $1`,
      [sourceBookId],
    );
    const raw = rows[0]?.checkpoint_json;
    return raw != null ? String(raw) : null;
  }

  async upsertCondenseCheckpointJson(
    sourceBookId: string,
    checkpointJson: string,
    updatedAt: number,
  ): Promise<void> {
    await this.execute(
      `INSERT OR REPLACE INTO condense_checkpoints (source_book_id, checkpoint_json, updated_at)
       VALUES ($1, $2, $3)`,
      [sourceBookId, checkpointJson, updatedAt],
    );
  }

  async deleteCondenseCheckpoint(sourceBookId: string): Promise<void> {
    await this.execute(
      `DELETE FROM condense_checkpoints WHERE source_book_id = $1`,
      [sourceBookId],
    );
  }

  private async reindexBookFtsWith(db: Database, bookId: string): Promise<void> {
    await db.execute(`DELETE FROM book_fts WHERE book_id = $1`, [bookId]);
    await db.execute(
      `INSERT INTO book_fts (body, chapter_title, book_id, chapter_id, paragraph_id, chapter_idx)
       SELECT p.text, c.title, p.book_id, p.chapter_id, p.id, c.idx
       FROM paragraphs p
       JOIN chapters c ON c.id = p.chapter_id
       WHERE p.book_id = $1`,
      [bookId],
    );
    await db.execute(
      `INSERT INTO book_fts (body, chapter_title, book_id, chapter_id, paragraph_id, chapter_idx)
       SELECT c.title, c.title, c.book_id, c.id, '', c.idx
       FROM chapters c
       WHERE c.book_id = $1`,
      [bookId],
    );
  }

  async reindexBookFts(bookId: string): Promise<void> {
    await this.withExclusive(async (db) => {
      await this.reindexBookFtsWith(db, bookId);
    });
  }

  private async ensureBookFts(bookId: string): Promise<void> {
    const rows = await this.select<{ c: number }>(
      `SELECT COUNT(*) as c FROM book_fts WHERE book_id = $1`,
      [bookId],
    );
    if (Number(rows[0]?.c ?? 0) === 0) {
      const paras = await this.select<{ c: number }>(
        `SELECT COUNT(*) as c FROM paragraphs WHERE book_id = $1`,
        [bookId],
      );
      if (Number(paras[0]?.c ?? 0) > 0) {
        await this.reindexBookFts(bookId);
      }
    }
  }

  async searchBook(
    bookId: string,
    query: string,
    options?: SearchBookOptions,
  ): Promise<BookSearchHit[]> {
    const match = buildFtsMatchQuery(query);
    if (!match) return [];
    await this.ensureBookFts(bookId);
    const limit = options?.limit ?? 40;
    const maxChapter = options?.maxChapterIndex;
    const rows =
      maxChapter != null
        ? await this.select(
            `SELECT book_id, chapter_id, paragraph_id, chapter_idx, chapter_title, body,
                    snippet(book_fts, 0, '', '', '…', 14) AS snip
             FROM book_fts
             WHERE book_fts MATCH $1
               AND book_id = $2
               AND chapter_idx <= $3
             LIMIT $4`,
            [match, bookId, maxChapter, limit],
          )
        : await this.select(
            `SELECT book_id, chapter_id, paragraph_id, chapter_idx, chapter_title, body,
                    snippet(book_fts, 0, '', '', '…', 14) AS snip
             FROM book_fts
             WHERE book_fts MATCH $1
               AND book_id = $2
             LIMIT $3`,
            [match, bookId, limit],
          );
    return rows.map((r) => mapFtsRow(r, query));
  }

  async searchLibrary(
    query: string,
    options?: SearchLibraryOptions,
  ): Promise<BookSearchHit[]> {
    const match = buildFtsMatchQuery(query);
    if (!match) return [];
    const books = await this.listBooks();
    const bookIds = options?.bookIds;
    if (bookIds && bookIds.length === 0) return [];
    const scope = bookIds
      ? books.filter((b) => bookIds.includes(b.id))
      : books;
    if (bookIds && scope.length === 0) return [];
    for (const b of scope) {
      await this.ensureBookFts(b.id);
    }
    const limit = options?.limit ?? 50;
    const perBook = options?.perBookLimit;

    if (bookIds && perBook != null && perBook > 0) {
      const merged: BookSearchHit[] = [];
      for (const b of scope) {
        const rows = await this.select(
          `SELECT f.book_id, f.chapter_id, f.paragraph_id, f.chapter_idx, f.chapter_title, f.body,
                  b.title AS book_title,
                  snippet(f, 0, '', '', '…', 14) AS snip
           FROM book_fts AS f
           JOIN books AS b ON b.id = f.book_id
           WHERE f MATCH $1
             AND f.book_id = $2
           LIMIT $3`,
          [match, b.id, perBook],
        );
        merged.push(...rows.map((r) => mapFtsRow(r, query)));
      }
      return merged.slice(0, limit);
    }

    const fetchLimit =
      perBook != null && perBook > 0
        ? Math.min(500, Math.max(limit, perBook * Math.max(scope.length, 1)))
        : limit;

    if (bookIds) {
      const placeholders = bookIds.map((_, i) => `$${i + 2}`).join(", ");
      const rows = await this.select(
        `SELECT f.book_id, f.chapter_id, f.paragraph_id, f.chapter_idx, f.chapter_title, f.body,
                b.title AS book_title,
                snippet(f, 0, '', '', '…', 14) AS snip
         FROM book_fts AS f
         JOIN books AS b ON b.id = f.book_id
         WHERE f MATCH $1
           AND f.book_id IN (${placeholders})
         ORDER BY f.book_id, f.chapter_idx
         LIMIT $${bookIds.length + 2}`,
        [match, ...bookIds, fetchLimit],
      );
      let hits = rows.map((r) => mapFtsRow(r, query));
      if (perBook != null && perBook > 0) hits = applyPerBookLimit(hits, perBook);
      return hits.slice(0, limit);
    }

    const rows = await this.select(
      `SELECT f.book_id, f.chapter_id, f.paragraph_id, f.chapter_idx, f.chapter_title, f.body,
              b.title AS book_title,
              snippet(f, 0, '', '', '…', 14) AS snip
       FROM book_fts AS f
       JOIN books AS b ON b.id = f.book_id
       WHERE f MATCH $1
       LIMIT $2`,
      [match, fetchLimit],
    );
    let hits = rows.map((r) => mapFtsRow(r, query));
    if (perBook != null && perBook > 0) hits = applyPerBookLimit(hits, perBook);
    return hits.slice(0, limit);
  }
}
