import type { PlaySessionStorage } from "./play.js";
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
import type {
  BookHitGroup,
  BookSearchHit,
  SearchBookOptions,
  SearchLibraryOptions,
} from "./fts.js";



export type { BookHitGroup, BookSearchHit, SearchBookOptions, SearchLibraryOptions };



export interface ListCharactersOptions {

  /** Inclusive max firstSeenChapter (spoiler bound). Omit for all. */

  maxFirstSeenChapter?: number;

  /** When true, only confirmed characters. */

  confirmedOnly?: boolean;

}



export interface ListCanonFactsOptions {

  /** Inclusive max chapterIndex (spoiler bound). Omit for all. */

  maxChapterIndex?: number;

  /** When false, exclude spoiler-flagged facts (Safe mode). Default: include. */

  includeSpoilerFacts?: boolean;

  confirmedOnly?: boolean;

}



export interface ListTimelineEventsOptions {

  /** Inclusive max chapterIndex (spoiler bound). Omit for all. */

  maxChapterIndex?: number;

  confirmedOnly?: boolean;

}



export interface LibrisDatabase extends PlaySessionStorage {

  init(): Promise<void>;

  saveNormalizedBook(data: NormalizedBook): Promise<void>;

  listBooks(): Promise<Book[]>;

  getBook(bookId: string): Promise<Book | null>;

  /** Persist a short blurb / AI synopsis onto the book row. */

  updateBookDescription(bookId: string, description: string): Promise<void>;
  updateBookCover(bookId: string, cover: string | null): Promise<void>;

  deleteBook(bookId: string): Promise<void>;

  getChapters(bookId: string, options?: { limit?: number }): Promise<Chapter[]>;

  countChapters(bookId: string): Promise<number>;

  getParagraphs(

    chapterId: string,

    options?: { limit?: number; offset?: number },

  ): Promise<Paragraph[]>;

  countParagraphs(chapterId: string): Promise<number>;

  getParagraphsForBook(bookId: string): Promise<Paragraph[]>;

  upsertProgress(progress: ReadingProgress): Promise<void>;

  getProgress(bookId: string): Promise<ReadingProgress | null>;

  addHighlight(highlight: Highlight): Promise<void>;

  listHighlights(bookId: string, chapterId?: string): Promise<Highlight[]>;

  deleteHighlight(id: string): Promise<void>;

  addNote(note: Note): Promise<void>;

  listNotes(bookId: string): Promise<Note[]>;

  deleteNote(id: string): Promise<void>;

  addBookmark(bookmark: Bookmark): Promise<void>;

  listBookmarks(bookId: string): Promise<Bookmark[]>;

  deleteBookmark(id: string): Promise<void>;

  listCharacters(bookId: string, options?: ListCharactersOptions): Promise<Character[]>;

  upsertCharacter(character: Character): Promise<void>;

  deleteCharacter(id: string): Promise<void>;

  listCanonFacts(bookId: string, options?: ListCanonFactsOptions): Promise<CanonFact[]>;

  upsertCanonFact(fact: CanonFact): Promise<void>;

  deleteCanonFact(id: string): Promise<void>;

  listTimelineEvents(

    bookId: string,

    options?: ListTimelineEventsOptions,

  ): Promise<TimelineEvent[]>;

  upsertTimelineEvent(event: TimelineEvent): Promise<void>;

  deleteTimelineEvent(id: string): Promise<void>;

  /** Book DNA profile for Studio-created / remixed books (Wave 4). */

  getBookDna(bookId: string): Promise<BookDna | null>;

  upsertBookDna(bookId: string, dna: BookDna): Promise<void>;

  /** Visual Bible + Style Lock for a book (Wave 5A). */

  getVisualBible(bookId: string): Promise<VisualBible | null>;

  upsertVisualBible(bible: VisualBible): Promise<void>;

  /** World Bible for Studio-created books (Wave 4B). */

  getWorldBible(bookId: string): Promise<WorldBible | null>;

  upsertWorldBible(bible: WorldBible): Promise<void>;

  /** Book Plot (acts / scenes / beats) for Studio (Wave 4C). */

  getBookPlot(bookId: string): Promise<BookPlot | null>;

  upsertBookPlot(plot: BookPlot): Promise<void>;

  /** VERSIONS lineage for Studio remix branches (Wave 4E). */

  getBookVersion(bookId: string): Promise<BookVersion | null>;

  upsertBookVersion(version: BookVersion): Promise<void>;

  listBookVersions(rootBookId: string): Promise<BookVersion[]>;

  /**
   * Libris Condense mid-job checkpoint JSON (pause/resume).
   * Opaque JSON string — parsed by desktop/@libris/ai.
   */
  getCondenseCheckpointJson(sourceBookId: string): Promise<string | null>;

  upsertCondenseCheckpointJson(
    sourceBookId: string,
    checkpointJson: string,
    updatedAt: number,
  ): Promise<void>;

  deleteCondenseCheckpoint(sourceBookId: string): Promise<void>;

  /** Rebuild FTS5 rows for one book (paragraphs + chapter titles). */

  reindexBookFts(bookId: string): Promise<void>;

  /** Full-text search within a book; optional spoiler chapter bound. */

  searchBook(

    bookId: string,

    query: string,

    options?: SearchBookOptions,

  ): Promise<BookSearchHit[]>;

  /** Library-wide FTS (no spoiler bound). Optional bookIds + perBookLimit for compare. */

  searchLibrary(query: string, options?: SearchLibraryOptions): Promise<BookSearchHit[]>;

}


