/** Wave 3a — FTS5 helpers shared by sql.js + Tauri SQLite drivers. */

export const FTS_SCHEMA_SQL = `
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

export interface BookSearchHit {
  bookId: string;
  bookTitle?: string;
  chapterId: string;
  chapterIndex: number;
  chapterTitle: string;
  paragraphId: string | null;
  snippet: string;
}

export interface SearchBookOptions {
  /** Inclusive max chapter index (spoiler bound). Omit for unbound. */
  maxChapterIndex?: number;
  limit?: number;
}

/** Library-wide FTS options (Wave 6D multi-book compare). */
export interface SearchLibraryOptions {
  limit?: number;
  /** Restrict to these book ids. Empty array → no results. Omit → all books. */
  bookIds?: string[];
  /** Cap hits kept per book (fair compare across selected books). */
  perBookLimit?: number;
}

export interface BookHitGroup {
  bookId: string;
  bookTitle: string;
  hits: BookSearchHit[];
}

/** Group FTS hits in first-seen book order (for compare UI). */
export function groupHitsByBook(hits: BookSearchHit[]): BookHitGroup[] {
  const order: string[] = [];
  const map = new Map<string, BookHitGroup>();
  for (const hit of hits) {
    let group = map.get(hit.bookId);
    if (!group) {
      group = {
        bookId: hit.bookId,
        bookTitle: hit.bookTitle?.trim() || hit.bookId,
        hits: [],
      };
      map.set(hit.bookId, group);
      order.push(hit.bookId);
    }
    group.hits.push(hit);
  }
  return order.map((id) => map.get(id)!);
}

/** Keep at most `perBookLimit` hits per book, preserving order. */
export function applyPerBookLimit(
  hits: BookSearchHit[],
  perBookLimit: number,
): BookSearchHit[] {
  if (perBookLimit <= 0) return [];
  const counts = new Map<string, number>();
  const out: BookSearchHit[] = [];
  for (const hit of hits) {
    const n = counts.get(hit.bookId) ?? 0;
    if (n >= perBookLimit) continue;
    counts.set(hit.bookId, n + 1);
    out.push(hit);
  }
  return out;
}

/** Build an FTS5 MATCH query from free text. Returns null if nothing searchable. */
export function buildFtsMatchQuery(raw: string): string | null {
  const tokens = raw
    .trim()
    .replace(/[^\p{L}\p{N}\s_-]+/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length > 0)
    .slice(0, 12)
    .map((t) => t.replace(/"/g, ""));
  if (tokens.length === 0) return null;
  return tokens.map((t) => `"${t}"*`).join(" AND ");
}

export function snippetAround(text: string, query: string, radius = 72): string {
  const first = query.trim().split(/\s+/).find(Boolean)?.toLowerCase() ?? "";
  const lower = text.toLowerCase();
  const idx = first ? lower.indexOf(first) : 0;
  if (idx < 0) {
    return text.length > radius * 2 ? `${text.slice(0, radius * 2)}…` : text;
  }
  const start = Math.max(0, idx - radius);
  const end = Math.min(text.length, idx + first.length + radius);
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
}

export function mapFtsRow(row: Record<string, unknown>, query: string): BookSearchHit {
  const body = row.body != null ? String(row.body) : "";
  const snip = row.snip != null && String(row.snip).trim() ? String(row.snip) : body;
  const paragraphId =
    row.paragraph_id != null && String(row.paragraph_id).length > 0
      ? String(row.paragraph_id)
      : null;
  return {
    bookId: String(row.book_id),
    bookTitle: row.book_title != null ? String(row.book_title) : undefined,
    chapterId: String(row.chapter_id),
    chapterIndex: Number(row.chapter_idx),
    chapterTitle: String(row.chapter_title ?? ""),
    paragraphId,
    snippet: snippetAround(snip.replace(/\s+/g, " ").trim(), query),
  };
}
