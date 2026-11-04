import {
  buildEpubExport,
  buildMarkdownExport,
  createBookTextExportRecord,
  isExportableCreatedBook,
  recordBookTextExport,
  type BookTextExportKind,
  type BookTextExportRecord,
} from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import { zipSync } from "fflate";

const HISTORY_KEY = "libris.bookTextExports";

function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function loadAllHistory(): Record<string, BookTextExportRecord[]> {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, BookTextExportRecord[]> = {};
    for (const [bookId, list] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(list)) continue;
      const rows: BookTextExportRecord[] = [];
      for (const x of list) {
        if (!x || typeof x !== "object") continue;
        const o = x as Record<string, unknown>;
        const kind = o.kind === "epub" || o.kind === "markdown" ? o.kind : null;
        if (!kind) continue;
        rows.push({
          kind,
          filename: typeof o.filename === "string" ? o.filename : "export",
          chapterCount: typeof o.chapterCount === "number" ? o.chapterCount : 0,
          exportedAt: typeof o.exportedAt === "number" ? o.exportedAt : Date.now(),
        });
      }
      if (rows.length) out[bookId] = rows.slice(0, 8);
    }
    return out;
  } catch {
    return {};
  }
}

export function loadBookTextExportHistory(bookId: string): BookTextExportRecord[] {
  return loadAllHistory()[bookId] ?? [];
}

function persistHistory(bookId: string, records: BookTextExportRecord[]): void {
  const all = loadAllHistory();
  all[bookId] = records;
  localStorage.setItem(HISTORY_KEY, JSON.stringify(all));
}

function zipEpubFiles(
  files: Array<{ path: string; bytes: Uint8Array; storeUncompressed?: boolean }>,
): Uint8Array {
  const tree: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {};
  for (const f of files) {
    tree[f.path] = f.storeUncompressed ? [f.bytes, { level: 0 }] : f.bytes;
  }
  return zipSync(tree, { level: 6 });
}

async function loadExportableContent(db: LibrisDatabase, bookId: string) {
  const book = await db.getBook(bookId);
  if (!book) throw new Error("book_missing");
  if (!isExportableCreatedBook(book)) throw new Error("export_not_created");
  const [chapters, paragraphs] = await Promise.all([
    db.getChapters(bookId, { limit: 450 }),
    db.getParagraphsForBook(bookId),
  ]);
  if (!chapters.length) throw new Error("export_empty");
  return { book, chapters, paragraphs };
}

export async function exportCreatedBookMarkdown(
  db: LibrisDatabase,
  bookId: string,
): Promise<{ filename: string; chapterCount: number; history: BookTextExportRecord[] }> {
  const { book, chapters, paragraphs } = await loadExportableContent(db, bookId);
  const exportedAt = Date.now();
  const built = buildMarkdownExport({ book, chapters, paragraphs });
  downloadBlob(
    built.suggestedFilename,
    new Blob([built.markdown], { type: "text/markdown;charset=utf-8" }),
  );
  const history = recordBookTextExport(
    loadBookTextExportHistory(bookId),
    createBookTextExportRecord({
      kind: "markdown",
      filename: built.suggestedFilename,
      chapterCount: built.chapterCount,
      exportedAt,
    }),
  );
  persistHistory(bookId, history);
  return { filename: built.suggestedFilename, chapterCount: built.chapterCount, history };
}

export async function exportCreatedBookEpub(
  db: LibrisDatabase,
  bookId: string,
): Promise<{ filename: string; chapterCount: number; history: BookTextExportRecord[] }> {
  const { book, chapters, paragraphs } = await loadExportableContent(db, bookId);
  const exportedAt = Date.now();
  const built = buildEpubExport({ book, chapters, paragraphs, exportedAt });
  const zipped = zipEpubFiles(built.files);
  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);
  downloadBlob(
    built.suggestedFilename,
    new Blob([copy], { type: "application/epub+zip" }),
  );
  const history = recordBookTextExport(
    loadBookTextExportHistory(bookId),
    createBookTextExportRecord({
      kind: "epub",
      filename: built.suggestedFilename,
      chapterCount: built.chapterCount,
      exportedAt,
    }),
  );
  persistHistory(bookId, history);
  return { filename: built.suggestedFilename, chapterCount: built.chapterCount, history };
}

export type { BookTextExportKind, BookTextExportRecord };
export { isExportableCreatedBook };
