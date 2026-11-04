import type { Database, InitSqlJsStatic, SqlValue } from "sql.js";
import type {
  Bookmark,
  BookDna,
  CanonFact,
  Character,
  Highlight,
  Note,
  NormalizedBook,
  ReadingProgress,
  TimelineEvent,
  VisualBible,
  WorldBible,
  BookPlot,
  BookVersion,
  Book,
} from "@libris/core";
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
} from "./mappers.js";

const STORAGE_KEY = "libris.sqlite.v1";

async function loadInitSqlJs(): Promise<InitSqlJsStatic> {
  const mod = (await import("sql.js/dist/sql-wasm.js")) as unknown;
  if (typeof mod === "function") return mod as InitSqlJsStatic;
  if (mod && typeof mod === "object" && "default" in mod) {
    const def = (mod as { default: unknown }).default;
    if (typeof def === "function") return def as InitSqlJsStatic;
  }
  throw new Error("Failed to load sql.js init function");
}

export class SqliteLibrisDatabase implements LibrisDatabase {
  private playStorage() {
    return playSessionStorage({
      select: async (sql, params) => this.queryAll(sql, params),
      execute: async (sql, params) => {
        const database = this.requireDb();
        const before = database.export();
        try {
          database.run(sql, params);
          const changed = database.getRowsModified();
          this.flush();
          return changed;
        } catch (error) {
          // A storage quota failure must not leave an unsaved turn in memory.
          const Constructor = database.constructor as new (data: Uint8Array) => Database;
          database.close();
          this.db = new Constructor(before);
          this.db.run("PRAGMA foreign_keys = ON");
          throw error;
        }
      },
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
  private persist: boolean;
  private locateFile?: (file: string) => string;

  constructor(options?: { persist?: boolean; locateFile?: (file: string) => string }) {
    this.persist = options?.persist ?? true;
    this.locateFile = options?.locateFile;
  }

  async init(): Promise<void> {
    if (this.db) return;
    const initSqlJs = await loadInitSqlJs();
    const SQL = await initSqlJs({
      locateFile:
        this.locateFile ??
        ((file) => `https://sql.js.org/dist/${file}`),
    });

    if (this.persist && typeof localStorage !== "undefined") {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const binary = Uint8Array.from(atob(saved), (c) => c.charCodeAt(0));
        this.db = new SQL.Database(binary);
      }
    }

    if (!this.db) {
      this.db = new SQL.Database();
    }

    this.db.exec(SCHEMA_SQL);
    // Additive migration for DBs created before `origin` existed.
    try {
      this.db.exec(
        `ALTER TABLE books ADD COLUMN origin TEXT NOT NULL DEFAULT 'imported'`,
      );
    } catch {
      // column already exists
    }
    try {
      this.db.exec(`ALTER TABLE books ADD COLUMN footnotes_json TEXT`);
    } catch {
      // column already exists
    }
    try {
      this.db.exec(`ALTER TABLE books ADD COLUMN source_book_id TEXT`);
    } catch {
      // column already exists
    }
    try {
      this.db.exec(`ALTER TABLE books ADD COLUMN condense_map_json TEXT`);
    } catch {
      // column already exists
    }
    this.flush();
  }

  private requireDb(): Database {
    if (!this.db) throw new Error("Database not initialized. Call init() first.");
    return this.db;
  }

  private flush(): void {
    if (!this.persist || !this.db || typeof localStorage === "undefined") return;
    const data = this.db.export();
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < data.length; i += chunk) {
      binary += String.fromCharCode(...data.subarray(i, i + chunk));
    }
    localStorage.setItem(STORAGE_KEY, btoa(binary));
  }

  private queryAll(sql: string, params: SqlValue[] = []): Record<string, SqlValue>[] {
    const db = this.requireDb();
    const stmt = db.prepare(sql);
    stmt.bind(params);
    const rows: Record<string, SqlValue>[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject());
    }
    stmt.free();
    return rows;
  }

  private run(sql: string, params: SqlValue[] = []): void {
    const db = this.requireDb();
    db.run(sql, params);
  }

  async saveNormalizedBook(data: NormalizedBook): Promise<void> {
    const { book, chapters, paragraphs } = data;
    this.run("BEGIN");
    try {
      this.run(
        `INSERT OR REPLACE INTO books
          (id, title, authors_json, language, description, cover_data_url, format, origin, source_path, source_book_id, footnotes_json, condense_map_json, imported_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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

      for (const ch of chapters) {
        this.run(
          `INSERT OR REPLACE INTO chapters (id, book_id, idx, title, href) VALUES (?, ?, ?, ?, ?)`,
          [ch.id, ch.bookId, ch.index, ch.title, ch.href ?? null],
        );
      }

      for (const p of paragraphs) {
        this.run(
          `INSERT OR REPLACE INTO paragraphs (id, book_id, chapter_id, idx, text) VALUES (?, ?, ?, ?, ?)`,
          [p.id, p.bookId, p.chapterId, p.index, p.text],
        );
      }

      this.run(
        `INSERT OR IGNORE INTO reading_progress
          (book_id, chapter_id, chapter_index, paragraph_id, percent, updated_at)
         VALUES (?, ?, 0, NULL, 0, ?)`,
        [book.id, chapters[0]?.id ?? "", book.importedAt],
      );

      this.reindexBookFtsSync(book.id);

      this.run("COMMIT");
      this.flush();
    } catch (e) {
      this.run("ROLLBACK");
      throw e;
    }
  }

  async listBooks(): Promise<Book[]> {
    return this.queryAll(`SELECT * FROM books ORDER BY updated_at DESC`).map(rowToBook);
  }

  async getBook(bookId: string): Promise<Book | null> {
    const rows = this.queryAll(`SELECT * FROM books WHERE id = ?`, [bookId]);
    return rows[0] ? rowToBook(rows[0]) : null;
  }

  async updateBookDescription(bookId: string, description: string): Promise<void> {
    const now = Date.now();
    this.run(`UPDATE books SET description = ?, updated_at = ? WHERE id = ?`, [
      description,
      now,
      bookId,
    ]);
    this.flush();
  }

  async updateBookCover(bookId: string, cover: string | null): Promise<void> {
    this.run(`UPDATE books SET cover_data_url = ?, updated_at = ? WHERE id = ?`, [cover, Date.now(), bookId]);
    this.flush();
  }

  async deleteBook(bookId: string): Promise<void> {
    this.run(`DELETE FROM book_fts WHERE book_id = ?`, [bookId]);
    this.run(`DELETE FROM books WHERE id = ?`, [bookId]);
    this.flush();
  }

  private reindexBookFtsSync(bookId: string): void {
    this.run(`DELETE FROM book_fts WHERE book_id = ?`, [bookId]);
    this.run(
      `INSERT INTO book_fts (body, chapter_title, book_id, chapter_id, paragraph_id, chapter_idx)
       SELECT p.text, c.title, p.book_id, p.chapter_id, p.id, c.idx
       FROM paragraphs p
       JOIN chapters c ON c.id = p.chapter_id
       WHERE p.book_id = ?`,
      [bookId],
    );
    this.run(
      `INSERT INTO book_fts (body, chapter_title, book_id, chapter_id, paragraph_id, chapter_idx)
       SELECT c.title, c.title, c.book_id, c.id, '', c.idx
       FROM chapters c
       WHERE c.book_id = ?`,
      [bookId],
    );
  }

  async reindexBookFts(bookId: string): Promise<void> {
    this.reindexBookFtsSync(bookId);
    this.flush();
  }

  private async ensureBookFts(bookId: string): Promise<void> {
    const rows = this.queryAll(
      `SELECT COUNT(*) as c FROM book_fts WHERE book_id = ?`,
      [bookId],
    );
    if (Number(rows[0]?.c ?? 0) === 0) {
      const paras = this.queryAll(
        `SELECT COUNT(*) as c FROM paragraphs WHERE book_id = ?`,
        [bookId],
      );
      if (Number(paras[0]?.c ?? 0) > 0) {
        this.reindexBookFtsSync(bookId);
        this.flush();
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
        ? this.queryAll(
            `SELECT book_id, chapter_id, paragraph_id, chapter_idx, chapter_title, body,
                    snippet(book_fts, 0, '', '', '…', 14) AS snip
             FROM book_fts
             WHERE book_fts MATCH ?
               AND book_id = ?
               AND chapter_idx <= ?
             LIMIT ?`,
            [match, bookId, maxChapter, limit],
          )
        : this.queryAll(
            `SELECT book_id, chapter_id, paragraph_id, chapter_idx, chapter_title, body,
                    snippet(book_fts, 0, '', '', '…', 14) AS snip
             FROM book_fts
             WHERE book_fts MATCH ?
               AND book_id = ?
             LIMIT ?`,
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
    // Fair compare: query each selected book, then merge (avoids one title dominating LIMIT).
    if (bookIds && perBook != null && perBook > 0) {
      const merged: BookSearchHit[] = [];
      for (const b of scope) {
        const rows = this.queryAll(
          `SELECT f.book_id, f.chapter_id, f.paragraph_id, f.chapter_idx, f.chapter_title, f.body,
                  b.title AS book_title,
                  snippet(f, 0, '', '', '…', 14) AS snip
           FROM book_fts AS f
           JOIN books AS b ON b.id = f.book_id
           WHERE f MATCH ?
             AND f.book_id = ?
           LIMIT ?`,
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
      const placeholders = bookIds.map(() => "?").join(", ");
      const rows = this.queryAll(
        `SELECT f.book_id, f.chapter_id, f.paragraph_id, f.chapter_idx, f.chapter_title, f.body,
                b.title AS book_title,
                snippet(f, 0, '', '', '…', 14) AS snip
         FROM book_fts AS f
         JOIN books AS b ON b.id = f.book_id
         WHERE f MATCH ?
           AND f.book_id IN (${placeholders})
         ORDER BY f.book_id, f.chapter_idx
         LIMIT ?`,
        [match, ...bookIds, fetchLimit],
      );
      let hits = rows.map((r) => mapFtsRow(r, query));
      if (perBook != null && perBook > 0) hits = applyPerBookLimit(hits, perBook);
      return hits.slice(0, limit);
    }

    const rows = this.queryAll(
      `SELECT f.book_id, f.chapter_id, f.paragraph_id, f.chapter_idx, f.chapter_title, f.body,
              b.title AS book_title,
              snippet(f, 0, '', '', '…', 14) AS snip
       FROM book_fts AS f
       JOIN books AS b ON b.id = f.book_id
       WHERE f MATCH ?
       LIMIT ?`,
      [match, fetchLimit],
    );
    let hits = rows.map((r) => mapFtsRow(r, query));
    if (perBook != null && perBook > 0) hits = applyPerBookLimit(hits, perBook);
    return hits.slice(0, limit);
  }

  async getChapters(bookId: string, options?: { limit?: number }) {
    if (options?.limit != null) {
      return this.queryAll(
        `SELECT * FROM chapters WHERE book_id = ? ORDER BY idx ASC LIMIT ?`,
        [bookId, options.limit],
      ).map(rowToChapter);
    }
    return this.queryAll(`SELECT * FROM chapters WHERE book_id = ? ORDER BY idx ASC`, [bookId]).map(
      rowToChapter,
    );
  }

  async countChapters(bookId: string): Promise<number> {
    const rows = this.queryAll(`SELECT COUNT(*) as c FROM chapters WHERE book_id = ?`, [bookId]);
    return Number(rows[0]?.c ?? 0);
  }

  async getParagraphs(
    chapterId: string,
    options?: { limit?: number; offset?: number },
  ) {
    if (options?.limit != null) {
      return this.queryAll(
        `SELECT * FROM paragraphs WHERE chapter_id = ? ORDER BY idx ASC LIMIT ? OFFSET ?`,
        [chapterId, options.limit, options.offset ?? 0],
      ).map(rowToParagraph);
    }
    return this.queryAll(
      `SELECT * FROM paragraphs WHERE chapter_id = ? ORDER BY idx ASC`,
      [chapterId],
    ).map(rowToParagraph);
  }

  async countParagraphs(chapterId: string): Promise<number> {
    const rows = this.queryAll(`SELECT COUNT(*) as c FROM paragraphs WHERE chapter_id = ?`, [
      chapterId,
    ]);
    return Number(rows[0]?.c ?? 0);
  }

  async getParagraphsForBook(bookId: string) {
    return this.queryAll(
      `SELECT * FROM paragraphs WHERE book_id = ? ORDER BY chapter_id, idx ASC`,
      [bookId],
    ).map(rowToParagraph);
  }

  async upsertProgress(progress: ReadingProgress): Promise<void> {
    this.run(
      `INSERT OR REPLACE INTO reading_progress
        (book_id, chapter_id, chapter_index, paragraph_id, percent, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        progress.bookId,
        progress.chapterId,
        progress.chapterIndex,
        progress.paragraphId ?? null,
        progress.percent,
        progress.updatedAt,
      ],
    );
    this.run(`UPDATE books SET updated_at = ? WHERE id = ?`, [progress.updatedAt, progress.bookId]);
    this.flush();
  }

  async getProgress(bookId: string): Promise<ReadingProgress | null> {
    const rows = this.queryAll(`SELECT * FROM reading_progress WHERE book_id = ?`, [bookId]);
    return rows[0] ? rowToProgress(rows[0]) : null;
  }

  async addHighlight(highlight: Highlight): Promise<void> {
    this.run(
      `INSERT INTO highlights
        (id, book_id, chapter_id, paragraph_id, start_offset, end_offset, text, color, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
    this.flush();
  }

  async listHighlights(bookId: string, chapterId?: string): Promise<Highlight[]> {
    const rows = chapterId
      ? this.queryAll(
          `SELECT * FROM highlights WHERE book_id = ? AND chapter_id = ? ORDER BY created_at DESC`,
          [bookId, chapterId],
        )
      : this.queryAll(`SELECT * FROM highlights WHERE book_id = ? ORDER BY created_at DESC`, [
          bookId,
        ]);
    return rows.map(rowToHighlight);
  }

  async deleteHighlight(id: string): Promise<void> {
    this.run(`DELETE FROM highlights WHERE id = ?`, [id]);
    this.flush();
  }

  async addNote(note: Note): Promise<void> {
    this.run(
      `INSERT INTO notes
        (id, book_id, chapter_id, paragraph_id, start_offset, end_offset, quote, body, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
    this.flush();
  }

  async listNotes(bookId: string): Promise<Note[]> {
    return this.queryAll(`SELECT * FROM notes WHERE book_id = ? ORDER BY created_at DESC`, [
      bookId,
    ]).map(rowToNote);
  }

  async deleteNote(id: string): Promise<void> {
    this.run(`DELETE FROM notes WHERE id = ?`, [id]);
    this.flush();
  }

  async addBookmark(bookmark: Bookmark): Promise<void> {
    this.run(
      `INSERT INTO bookmarks (id, book_id, chapter_id, paragraph_id, label, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        bookmark.id,
        bookmark.bookId,
        bookmark.chapterId,
        bookmark.paragraphId ?? null,
        bookmark.label ?? null,
        bookmark.createdAt,
      ],
    );
    this.flush();
  }

  async listBookmarks(bookId: string): Promise<Bookmark[]> {
    return this.queryAll(`SELECT * FROM bookmarks WHERE book_id = ? ORDER BY created_at DESC`, [
      bookId,
    ]).map(rowToBookmark);
  }

  async deleteBookmark(id: string): Promise<void> {
    this.run(`DELETE FROM bookmarks WHERE id = ?`, [id]);
    this.flush();
  }

  async listCharacters(
    bookId: string,
    options?: ListCharactersOptions,
  ): Promise<Character[]> {
    const clauses = [`book_id = ?`];
    const params: SqlValue[] = [bookId];
    if (options?.maxFirstSeenChapter != null) {
      clauses.push(`first_seen_chapter <= ?`);
      params.push(options.maxFirstSeenChapter);
    }
    if (options?.confirmedOnly) {
      clauses.push(`confirmed = 1`);
    }
    return this.queryAll(
      `SELECT * FROM characters WHERE ${clauses.join(" AND ")}
       ORDER BY first_seen_chapter ASC, name COLLATE NOCASE ASC`,
      params,
    ).map(rowToCharacter);
  }

  async upsertCharacter(character: Character): Promise<void> {
    this.run(
      `INSERT INTO characters
        (id, book_id, name, aliases_json, first_seen_chapter, summary, confirmed, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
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
    this.flush();
  }

  async deleteCharacter(id: string): Promise<void> {
    this.run(`DELETE FROM characters WHERE id = ?`, [id]);
    this.flush();
  }

  async listCanonFacts(
    bookId: string,
    options?: ListCanonFactsOptions,
  ): Promise<CanonFact[]> {
    const clauses = [`book_id = ?`];
    const params: SqlValue[] = [bookId];
    if (options?.maxChapterIndex != null) {
      clauses.push(`chapter_index <= ?`);
      params.push(options.maxChapterIndex);
    }
    if (options?.includeSpoilerFacts === false) {
      clauses.push(`spoiler = 0`);
    }
    if (options?.confirmedOnly) {
      clauses.push(`confirmed = 1`);
    }
    return this.queryAll(
      `SELECT * FROM canon_facts WHERE ${clauses.join(" AND ")}
       ORDER BY chapter_index ASC, created_at ASC`,
      params,
    ).map(rowToCanonFact);
  }

  async upsertCanonFact(fact: CanonFact): Promise<void> {
    this.run(
      `INSERT INTO canon_facts
        (id, book_id, chapter_index, text, spoiler, character_id, confirmed, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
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
    this.flush();
  }

  async deleteCanonFact(id: string): Promise<void> {
    this.run(`DELETE FROM canon_facts WHERE id = ?`, [id]);
    this.flush();
  }

  async listTimelineEvents(
    bookId: string,
    options?: ListTimelineEventsOptions,
  ): Promise<TimelineEvent[]> {
    const clauses = [`book_id = ?`];
    const params: SqlValue[] = [bookId];
    if (options?.maxChapterIndex != null) {
      clauses.push(`chapter_index <= ?`);
      params.push(options.maxChapterIndex);
    }
    if (options?.confirmedOnly) {
      clauses.push(`confirmed = 1`);
    }
    return this.queryAll(
      `SELECT * FROM timeline_events WHERE ${clauses.join(" AND ")}
       ORDER BY chapter_index ASC, sort_order ASC, created_at ASC`,
      params,
    ).map(rowToTimelineEvent);
  }

  async upsertTimelineEvent(event: TimelineEvent): Promise<void> {
    this.run(
      `INSERT INTO timeline_events
        (id, book_id, chapter_index, summary, sort_order, confirmed, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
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
    this.flush();
  }

  async deleteTimelineEvent(id: string): Promise<void> {
    this.run(`DELETE FROM timeline_events WHERE id = ?`, [id]);
    this.flush();
  }

  async getBookDna(bookId: string): Promise<BookDna | null> {
    const rows = this.queryAll(`SELECT dna_json FROM book_dna WHERE book_id = ?`, [bookId]);
    if (!rows[0]?.dna_json) return null;
    return parseBookDnaJson(String(rows[0].dna_json));
  }

  async upsertBookDna(bookId: string, dna: BookDna): Promise<void> {
    const now = Date.now();
    this.run(
      `INSERT OR REPLACE INTO book_dna (book_id, dna_json, updated_at) VALUES (?, ?, ?)`,
      [bookId, JSON.stringify(dna), now],
    );
    this.flush();
  }

  async getVisualBible(bookId: string): Promise<VisualBible | null> {
    const rows = this.queryAll(`SELECT bible_json FROM visual_bible WHERE book_id = ?`, [
      bookId,
    ]);
    if (!rows[0]?.bible_json) return null;
    return parseVisualBibleJson(String(rows[0].bible_json), bookId);
  }

  async upsertVisualBible(bible: VisualBible): Promise<void> {
    const now = Date.now();
    const payload: VisualBible = { ...bible, updatedAt: now };
    this.run(
      `INSERT OR REPLACE INTO visual_bible (book_id, bible_json, updated_at) VALUES (?, ?, ?)`,
      [bible.bookId, JSON.stringify(payload), now],
    );
    this.flush();
  }

  async getWorldBible(bookId: string): Promise<WorldBible | null> {
    const rows = this.queryAll(`SELECT bible_json FROM world_bible WHERE book_id = ?`, [
      bookId,
    ]);
    if (!rows[0]?.bible_json) return null;
    return parseWorldBibleJson(String(rows[0].bible_json), bookId);
  }

  async upsertWorldBible(bible: WorldBible): Promise<void> {
    const now = Date.now();
    const payload: WorldBible = { ...bible, updatedAt: now };
    this.run(
      `INSERT OR REPLACE INTO world_bible (book_id, bible_json, updated_at) VALUES (?, ?, ?)`,
      [bible.bookId, JSON.stringify(payload), now],
    );
    this.flush();
  }

  async getBookPlot(bookId: string): Promise<BookPlot | null> {
    const rows = this.queryAll(`SELECT plot_json FROM book_plot WHERE book_id = ?`, [
      bookId,
    ]);
    if (!rows[0]?.plot_json) return null;
    return parseBookPlotJson(String(rows[0].plot_json), bookId);
  }

  async upsertBookPlot(plot: BookPlot): Promise<void> {
    const now = Date.now();
    const payload: BookPlot = { ...plot, updatedAt: now };
    this.run(
      `INSERT OR REPLACE INTO book_plot (book_id, plot_json, updated_at) VALUES (?, ?, ?)`,
      [plot.bookId, JSON.stringify(payload), now],
    );
    this.flush();
  }

  async getBookVersion(bookId: string): Promise<BookVersion | null> {
    const rows = this.queryAll(`SELECT * FROM book_versions WHERE book_id = ?`, [bookId]);
    if (!rows[0]) return null;
    return rowToBookVersion(rows[0]);
  }

  async upsertBookVersion(version: BookVersion): Promise<void> {
    this.run(
      `INSERT OR REPLACE INTO book_versions (
        id, book_id, root_book_id, parent_book_id, label, remix_dimension, remix_detail, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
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
    this.flush();
  }

  async listBookVersions(rootBookId: string): Promise<BookVersion[]> {
    const rows = this.queryAll(
      `SELECT * FROM book_versions WHERE root_book_id = ? ORDER BY created_at ASC`,
      [rootBookId],
    );
    return rows.map(rowToBookVersion);
  }

  async getCondenseCheckpointJson(sourceBookId: string): Promise<string | null> {
    const rows = this.queryAll(
      `SELECT checkpoint_json FROM condense_checkpoints WHERE source_book_id = ?`,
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
    this.run(
      `INSERT OR REPLACE INTO condense_checkpoints (source_book_id, checkpoint_json, updated_at)
       VALUES (?, ?, ?)`,
      [sourceBookId, checkpointJson, updatedAt],
    );
    this.flush();
  }

  async deleteCondenseCheckpoint(sourceBookId: string): Promise<void> {
    this.run(`DELETE FROM condense_checkpoints WHERE source_book_id = ?`, [
      sourceBookId,
    ]);
    this.flush();
  }
}

async function isTauriRuntime(): Promise<boolean> {
  try {
    const { isTauri } = await import("@tauri-apps/api/core");
    return isTauri();
  } catch {
    return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  }
}

export async function openLibrisDatabase(options?: {
  persist?: boolean;
  locateFile?: (file: string) => string;
  /** Force sql.js even inside Tauri (debug). */
  forceMemory?: boolean;
}): Promise<LibrisDatabase> {
  if (!options?.forceMemory && (await isTauriRuntime())) {
    const { TauriSqlLibrisDatabase } = await import("./tauri-sql.js");
    const db = new TauriSqlLibrisDatabase();
    await db.init();
    return db;
  }

  const db = new SqliteLibrisDatabase({
    persist: options?.persist ?? true,
    locateFile: options?.locateFile,
  });
  await db.init();
  return db;
}
