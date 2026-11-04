/** SQL schema for Libris Phase 1. Compatible with SQLite / sql.js. */
export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS books (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  authors_json TEXT NOT NULL,
  language TEXT,
  description TEXT,
  cover_data_url TEXT,
  format TEXT NOT NULL,
  origin TEXT NOT NULL DEFAULT 'imported',
  source_path TEXT,
  source_book_id TEXT,
  footnotes_json TEXT,
  condense_map_json TEXT,
  imported_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS chapters (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  title TEXT NOT NULL,
  href TEXT,
  UNIQUE(book_id, idx)
);

CREATE TABLE IF NOT EXISTS paragraphs (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  text TEXT NOT NULL,
  UNIQUE(chapter_id, idx)
);

CREATE TABLE IF NOT EXISTS highlights (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL,
  paragraph_id TEXT NOT NULL,
  start_offset INTEGER NOT NULL,
  end_offset INTEGER NOT NULL,
  text TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#f6e05e',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL,
  paragraph_id TEXT,
  start_offset INTEGER,
  end_offset INTEGER,
  quote TEXT,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS bookmarks (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL,
  paragraph_id TEXT,
  label TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS reading_progress (
  book_id TEXT PRIMARY KEY REFERENCES books(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL,
  chapter_index INTEGER NOT NULL,
  paragraph_id TEXT,
  percent REAL NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS characters (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  aliases_json TEXT NOT NULL DEFAULT '[]',
  first_seen_chapter INTEGER NOT NULL DEFAULT 0,
  summary TEXT,
  confirmed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS canon_facts (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  chapter_index INTEGER NOT NULL DEFAULT 0,
  text TEXT NOT NULL,
  spoiler INTEGER NOT NULL DEFAULT 0,
  character_id TEXT,
  confirmed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS timeline_events (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  chapter_index INTEGER NOT NULL DEFAULT 0,
  summary TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  confirmed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS book_dna (
  book_id TEXT PRIMARY KEY REFERENCES books(id) ON DELETE CASCADE,
  dna_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS visual_bible (
  book_id TEXT PRIMARY KEY REFERENCES books(id) ON DELETE CASCADE,
  bible_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS world_bible (
  book_id TEXT PRIMARY KEY REFERENCES books(id) ON DELETE CASCADE,
  bible_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS book_plot (
  book_id TEXT PRIMARY KEY REFERENCES books(id) ON DELETE CASCADE,
  plot_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS book_versions (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL UNIQUE REFERENCES books(id) ON DELETE CASCADE,
  root_book_id TEXT NOT NULL,
  parent_book_id TEXT,
  label TEXT NOT NULL,
  remix_dimension TEXT,
  remix_detail TEXT,
  created_at INTEGER NOT NULL
);

-- Libris Condense pause/resume checkpoints (JSON keyed by source book)
CREATE TABLE IF NOT EXISTS condense_checkpoints (
  source_book_id TEXT PRIMARY KEY REFERENCES books(id) ON DELETE CASCADE,
  checkpoint_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS play_sessions (
  id TEXT PRIMARY KEY,
  source_book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  scenario_json TEXT NOT NULL,
  save_json TEXT NOT NULL,
  turn INTEGER NOT NULL DEFAULT 0 CHECK(turn >= 0),
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_play_sessions_book ON play_sessions(source_book_id, updated_at);

CREATE TABLE IF NOT EXISTS play_drafts (
  id TEXT PRIMARY KEY,
  source_book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  canon_mode TEXT NOT NULL CHECK(canon_mode IN ('canon', 'remix')),
  scenario_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_play_drafts_book ON play_drafts(source_book_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_chapters_book ON chapters(book_id, idx);
CREATE INDEX IF NOT EXISTS idx_paragraphs_chapter ON paragraphs(chapter_id, idx);
CREATE INDEX IF NOT EXISTS idx_highlights_book ON highlights(book_id);
CREATE INDEX IF NOT EXISTS idx_notes_book ON notes(book_id);
CREATE INDEX IF NOT EXISTS idx_characters_book ON characters(book_id);
CREATE INDEX IF NOT EXISTS idx_canon_facts_book ON canon_facts(book_id, chapter_index);
CREATE INDEX IF NOT EXISTS idx_timeline_events_book ON timeline_events(book_id, chapter_index, sort_order);
CREATE INDEX IF NOT EXISTS idx_book_versions_root ON book_versions(root_book_id, created_at);

CREATE VIRTUAL TABLE IF NOT EXISTS book_fts USING fts5(
  body,
  chapter_title,
  book_id UNINDEXED,
  chapter_id UNINDEXED,
  paragraph_id UNINDEXED,
  chapter_idx UNINDEXED,
  tokenize = 'unicode61 remove_diacritics 2'
);
`;
