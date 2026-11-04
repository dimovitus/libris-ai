import type {
  Book,
  Chapter,
  Character,
  Paragraph,
  VisualBible,
  VisualExportRecord,
  VisualPackKind,
} from "./types.js";

export interface VisualPackFile {
  path: string;
  bytes: Uint8Array;
}

export interface VisualPackManifest {
  format: "libris-visual-pack";
  version: 1;
  bookId: string;
  title: string;
  authors: string[];
  styleId: string;
  styleNotes?: string;
  artDirection?: string;
  colorPalette?: string[];
  exportedAt: number;
  portraits: Array<{
    characterId: string;
    name: string;
    path: string;
    appearanceSummary?: string;
    clothingSummary?: string;
  }>;
  scenes: Array<{
    id: string;
    path: string;
    chapterId?: string;
    chapterTitle?: string;
    source?: string;
    promptSummary: string;
    createdAt: number;
  }>;
}

export interface BuiltAssetPack {
  files: VisualPackFile[];
  manifest: VisualPackManifest;
  assetCount: number;
  suggestedFilename: string;
}

export interface BuiltIllustratedHtml {
  html: string;
  assetCount: number;
  suggestedFilename: string;
}

const TEXT_ENCODER = new TextEncoder();

/** Safe path segment for pack filenames. */
export function slugifyPackPart(raw: string, fallback = "item"): string {
  const s = raw
    .normalize("NFKD")
    .replace(/[^\w\-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 48);
  return s || fallback;
}

export function decodeDataUrlAsset(
  dataUrl: string,
): { bytes: Uint8Array; ext: string; mime: string } | null {
  const trimmed = dataUrl.trim();
  if (!trimmed.startsWith("data:")) return null;
  const comma = trimmed.indexOf(",");
  if (comma < 0) return null;
  const meta = trimmed.slice(5, comma);
  const payload = trimmed.slice(comma + 1);
  const parts = meta.split(";").filter(Boolean);
  const mime = (parts[0] || "application/octet-stream").toLowerCase();
  const isBase64 = parts.some((p) => p.toLowerCase() === "base64");
  let bytes: Uint8Array;
  try {
    if (isBase64) {
      const bin = atob(payload);
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    } else {
      bytes = TEXT_ENCODER.encode(decodeURIComponent(payload));
    }
  } catch {
    return null;
  }
  const ext =
    mime.includes("svg")
      ? "svg"
      : mime.includes("png")
        ? "png"
        : mime.includes("jpeg") || mime.includes("jpg")
          ? "jpg"
          : mime.includes("webp")
            ? "webp"
            : "bin";
  return { bytes, ext, mime };
}

function utf8(s: string): Uint8Array {
  return TEXT_ENCODER.encode(s);
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Build a character/scene asset pack from a persisted Visual Bible (Wave 5E).
 * Caller zips `files` for download.
 */
export function buildVisualAssetPack(input: {
  book: Book;
  bible: VisualBible;
  cast: Character[];
  chapters?: Chapter[];
  exportedAt?: number;
}): BuiltAssetPack {
  const exportedAt = input.exportedAt ?? Date.now();
  const chapterTitle = new Map((input.chapters ?? []).map((c) => [c.id, c.title]));
  const nameById = new Map(input.cast.map((c) => [c.id, c.name]));
  const files: VisualPackFile[] = [];
  const portraits: VisualPackManifest["portraits"] = [];
  const scenes: VisualPackManifest["scenes"] = [];

  for (const ref of input.bible.characters) {
    if (!ref.portraitAssetId) continue;
    const decoded = decodeDataUrlAsset(ref.portraitAssetId);
    if (!decoded) continue;
    const name = nameById.get(ref.characterId) ?? ref.characterId;
    const path = `portraits/${slugifyPackPart(name, "character")}-${slugifyPackPart(ref.characterId.slice(0, 8), "id")}.${decoded.ext}`;
    files.push({ path, bytes: decoded.bytes });
    portraits.push({
      characterId: ref.characterId,
      name,
      path,
      appearanceSummary: ref.appearanceSummary,
      clothingSummary: ref.clothingSummary,
    });
  }

  for (const scene of input.bible.illustrations) {
    if (!scene.assetId) continue;
    const decoded = decodeDataUrlAsset(scene.assetId);
    if (!decoded) continue;
    const src = scene.source ?? "selection";
    const path = `scenes/${slugifyPackPart(src)}-${slugifyPackPart(scene.id.slice(0, 10), "scene")}.${decoded.ext}`;
    files.push({ path, bytes: decoded.bytes });
    scenes.push({
      id: scene.id,
      path,
      chapterId: scene.chapterId,
      chapterTitle: scene.chapterId ? chapterTitle.get(scene.chapterId) : undefined,
      source: scene.source,
      promptSummary: scene.promptSummary,
      createdAt: scene.createdAt,
    });
  }

  const manifest: VisualPackManifest = {
    format: "libris-visual-pack",
    version: 1,
    bookId: input.book.id,
    title: input.book.title,
    authors: input.book.authors ?? [],
    styleId: input.bible.styleId,
    styleNotes: input.bible.styleNotes,
    artDirection: input.bible.artDirection,
    colorPalette: input.bible.colorPalette,
    exportedAt,
    portraits,
    scenes,
  };

  files.push({
    path: "manifest.json",
    bytes: utf8(JSON.stringify(manifest, null, 2)),
  });
  files.push({
    path: "README.txt",
    bytes: utf8(
      [
        `Libris AI — visual asset pack`,
        `Book: ${input.book.title}`,
        `Style Lock: ${input.bible.styleId}`,
        `Portraits: ${portraits.length}`,
        `Scenes: ${scenes.length}`,
        ``,
        `Open manifest.json for Style Lock metadata and file map.`,
        `Not a full EPUB — use Illustrated HTML export for a readable illustrated copy.`,
      ].join("\n"),
    ),
  });

  const assetCount = portraits.length + scenes.length;
  const suggestedFilename = `${slugifyPackPart(input.book.title, "book")}-visual-pack.zip`;
  return { files, manifest, assetCount, suggestedFilename };
}

/**
 * Self-contained illustrated HTML from book text + Visual Bible plates (Wave 5E).
 * Plain EPUB/MD of book text: Phase 6A (`bookExport`).
 */
export function buildIllustratedHtmlExport(input: {
  book: Book;
  bible: VisualBible;
  cast: Character[];
  chapters: Chapter[];
  paragraphs: Paragraph[];
  exportedAt?: number;
}): BuiltIllustratedHtml {
  const exportedAt = input.exportedAt ?? Date.now();
  const byChapter = new Map<string, Paragraph[]>();
  for (const p of input.paragraphs) {
    const list = byChapter.get(p.chapterId) ?? [];
    list.push(p);
    byChapter.set(p.chapterId, list);
  }
  for (const list of byChapter.values()) {
    list.sort((a, b) => a.index - b.index);
  }

  const plateByChapter = new Map<string, string>();
  for (const scene of input.bible.illustrations) {
    if (!scene.chapterId || !scene.assetId) continue;
    if (scene.source === "chapter" || !plateByChapter.has(scene.chapterId)) {
      plateByChapter.set(scene.chapterId, scene.assetId);
    }
  }

  const portraitBlocks = input.bible.characters
    .filter((c) => c.portraitAssetId)
    .map((c) => {
      const name = input.cast.find((x) => x.id === c.characterId)?.name ?? c.characterId;
      return `<figure class="portrait"><img src="${c.portraitAssetId}" alt="${escapeHtml(name)}" /><figcaption>${escapeHtml(name)}</figcaption></figure>`;
    })
    .join("\n");

  const chapterHtml = input.chapters
    .slice()
    .sort((a, b) => a.index - b.index)
    .map((ch) => {
      const plate = plateByChapter.get(ch.id);
      const paras = (byChapter.get(ch.id) ?? [])
        .map((p) => `<p>${escapeHtml(p.text)}</p>`)
        .join("\n");
      const plateBlock = plate
        ? `<figure class="plate"><img src="${plate}" alt="" /></figure>`
        : "";
      return `<section class="chapter" id="${escapeHtml(ch.id)}">
  <h2>${escapeHtml(`${ch.index + 1}. ${ch.title}`)}</h2>
  ${plateBlock}
  ${paras}
</section>`;
    })
    .join("\n");

  const style = input.bible.styleId.replace(/_/g, " ");
  const authors = (input.book.authors ?? []).join(", ") || "Unknown";
  const assetCount =
    input.bible.characters.filter((c) => c.portraitAssetId).length +
    input.bible.illustrations.filter((s) => s.assetId).length;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(input.book.title)} — illustrated</title>
<style>
  :root { color-scheme: light; --ink: #1c1917; --muted: #57534e; --paper: #faf7f2; --rule: #e7e5e4; }
  body { margin: 0; font: 1.05rem/1.65 Georgia, "Times New Roman", serif; color: var(--ink); background: var(--paper); }
  main { max-width: 42rem; margin: 0 auto; padding: 2.5rem 1.25rem 4rem; }
  h1 { font-size: 2rem; line-height: 1.2; margin: 0 0 0.35rem; }
  .meta { color: var(--muted); font-size: 0.95rem; margin-bottom: 1.5rem; }
  .portraits { display: flex; flex-wrap: wrap; gap: 1rem; margin: 1.5rem 0 2rem; }
  .portrait, .plate { margin: 0 0 1.25rem; }
  .portrait img, .plate img { display: block; width: 100%; max-width: 22rem; height: auto; border-radius: 2px; }
  .portrait { max-width: 10rem; }
  .portrait figcaption { font-size: 0.85rem; color: var(--muted); margin-top: 0.35rem; }
  .chapter { border-top: 1px solid var(--rule); padding-top: 1.75rem; margin-top: 1.75rem; }
  .chapter h2 { font-size: 1.35rem; margin: 0 0 1rem; }
  .chapter p { margin: 0 0 0.9rem; }
  footer { margin-top: 3rem; font-size: 0.85rem; color: var(--muted); }
</style>
</head>
<body>
<main>
  <header>
    <h1>${escapeHtml(input.book.title)}</h1>
    <p class="meta">${escapeHtml(authors)} · Style Lock: ${escapeHtml(style)}</p>
  </header>
  ${portraitBlocks ? `<section class="portraits" aria-label="Portraits">${portraitBlocks}</section>` : ""}
  ${chapterHtml}
  <footer>Exported from Libris AI Visual Bible · ${new Date(exportedAt).toISOString()}</footer>
</main>
</body>
</html>`;

  return {
    html,
    assetCount,
    suggestedFilename: `${slugifyPackPart(input.book.title, "book")}-illustrated.html`,
  };
}

/** Count downloadable image assets currently on the Visual Bible. */
export function countVisualPackAssets(bible: VisualBible | null | undefined): number {
  if (!bible) return 0;
  const portraits = bible.characters.filter((c) => Boolean(c.portraitAssetId)).length;
  const scenes = bible.illustrations.filter((s) => Boolean(s.assetId)).length;
  return portraits + scenes;
}

/** Append an export record (newest first, keep 8). */
export function recordVisualExport(
  bible: VisualBible,
  record: VisualExportRecord,
): VisualBible {
  const prev = bible.exports ?? [];
  return {
    ...bible,
    exports: [record, ...prev].slice(0, 8),
    updatedAt: Date.now(),
  };
}

export function createVisualExportRecord(input: {
  kind: VisualPackKind;
  filename: string;
  assetCount: number;
  exportedAt?: number;
}): VisualExportRecord {
  return {
    kind: input.kind,
    filename: input.filename,
    assetCount: input.assetCount,
    exportedAt: input.exportedAt ?? Date.now(),
  };
}
