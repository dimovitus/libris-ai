import {
  buildIllustratedHtmlExport,
  buildVisualAssetPack,
  countVisualPackAssets,
  createVisualExportRecord,
  recordVisualExport,
  type VisualBible,
} from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import { zipSync } from "fflate";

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

function zipPackFiles(
  files: Array<{ path: string; bytes: Uint8Array }>,
): Uint8Array {
  const tree: Record<string, Uint8Array> = {};
  for (const f of files) {
    tree[f.path] = f.bytes;
  }
  return zipSync(tree, { level: 6 });
}

/** Wave 5E: ZIP character/scene pack from persisted Visual Bible. */
export async function exportVisualAssetPack(
  db: LibrisDatabase,
  bookId: string,
): Promise<{ bible: VisualBible; filename: string; assetCount: number }> {
  const bible = await db.getVisualBible(bookId);
  if (!bible) throw new Error("style_lock_required");
  const book = await db.getBook(bookId);
  if (!book) throw new Error("book_missing");
  const assetCount = countVisualPackAssets(bible);
  if (assetCount === 0) throw new Error("pack_empty");

  const [cast, chapters] = await Promise.all([
    db.listCharacters(bookId, { confirmedOnly: true }),
    db.getChapters(bookId, { limit: 450 }),
  ]);
  const exportedAt = Date.now();
  const pack = buildVisualAssetPack({ book, bible, cast, chapters, exportedAt });
  const zipped = zipPackFiles(pack.files);
  // Copy into a fresh ArrayBuffer-backed view for Blob typing.
  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);
  downloadBlob(pack.suggestedFilename, new Blob([copy], { type: "application/zip" }));

  const next = recordVisualExport(
    bible,
    createVisualExportRecord({
      kind: "asset_pack",
      filename: pack.suggestedFilename,
      assetCount: pack.assetCount,
      exportedAt,
    }),
  );
  await db.upsertVisualBible(next);
  return { bible: next, filename: pack.suggestedFilename, assetCount: pack.assetCount };
}

/** Wave 5E: self-contained illustrated HTML (plates + chapter text). */
export async function exportIllustratedHtml(
  db: LibrisDatabase,
  bookId: string,
): Promise<{ bible: VisualBible; filename: string; assetCount: number }> {
  const bible = await db.getVisualBible(bookId);
  if (!bible) throw new Error("style_lock_required");
  const book = await db.getBook(bookId);
  if (!book) throw new Error("book_missing");
  const assetCount = countVisualPackAssets(bible);
  if (assetCount === 0) throw new Error("pack_empty");

  const [cast, chapters, paragraphs] = await Promise.all([
    db.listCharacters(bookId, { confirmedOnly: true }),
    db.getChapters(bookId, { limit: 450 }),
    db.getParagraphsForBook(bookId),
  ]);
  const exportedAt = Date.now();
  const built = buildIllustratedHtmlExport({
    book,
    bible,
    cast,
    chapters,
    paragraphs,
    exportedAt,
  });
  downloadBlob(
    built.suggestedFilename,
    new Blob([built.html], { type: "text/html;charset=utf-8" }),
  );

  const next = recordVisualExport(
    bible,
    createVisualExportRecord({
      kind: "illustrated_html",
      filename: built.suggestedFilename,
      assetCount: built.assetCount,
      exportedAt,
    }),
  );
  await db.upsertVisualBible(next);
  return { bible: next, filename: built.suggestedFilename, assetCount: built.assetCount };
}

export { countVisualPackAssets };
