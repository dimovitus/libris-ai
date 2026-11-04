import type { Book, BookOrigin, Chapter, Paragraph } from "./types.js";
import { slugifyPackPart } from "./visualPacks.js";

export type BookTextExportKind = "epub" | "markdown";

export interface BookTextExportRecord {
  kind: BookTextExportKind;
  exportedAt: number;
  filename: string;
  chapterCount: number;
}

export interface BookExportFile {
  path: string;
  bytes: Uint8Array;
  /** EPUB requires mimetype stored uncompressed. */
  storeUncompressed?: boolean;
}

export interface BuiltMarkdownExport {
  markdown: string;
  chapterCount: number;
  suggestedFilename: string;
}

export interface BuiltEpubExport {
  files: BookExportFile[];
  chapterCount: number;
  suggestedFilename: string;
}

const TEXT_ENCODER = new TextEncoder();

function utf8(s: string): Uint8Array {
  return TEXT_ENCODER.encode(s);
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function escapeMdHeading(s: string): string {
  return s.replace(/\s+/g, " ").trim() || "Chapter";
}

/** Studio / remix / abridged library books that Phase 6 text export targets. */
export function isExportableCreatedBook(book: Pick<Book, "origin">): boolean {
  const origin: BookOrigin | undefined = book.origin;
  return origin === "created" || origin === "remixed" || origin === "abridged";
}

function sortedChapters(chapters: Chapter[]): Chapter[] {
  return chapters.slice().sort((a, b) => a.index - b.index);
}

function paragraphsByChapter(paragraphs: Paragraph[]): Map<string, Paragraph[]> {
  const byChapter = new Map<string, Paragraph[]>();
  for (const p of paragraphs) {
    const list = byChapter.get(p.chapterId) ?? [];
    list.push(p);
    byChapter.set(p.chapterId, list);
  }
  for (const list of byChapter.values()) {
    list.sort((a, b) => a.index - b.index);
  }
  return byChapter;
}

function authorsLine(book: Book): string {
  const authors = (book.authors ?? []).map((a) => a.trim()).filter(Boolean);
  return authors.length ? authors.join(", ") : "Unknown";
}

function bookBasename(book: Book): string {
  return slugifyPackPart(book.title, "book");
}

/**
 * Phase 6 thin: Markdown export of created / remixed book CONTENT.
 */
export function buildMarkdownExport(input: {
  book: Book;
  chapters: Chapter[];
  paragraphs: Paragraph[];
}): BuiltMarkdownExport {
  const chapters = sortedChapters(input.chapters);
  const byChapter = paragraphsByChapter(input.paragraphs);
  const lines: string[] = [
    `# ${input.book.title.trim() || "Untitled"}`,
    "",
    `*${authorsLine(input.book)}*`,
  ];
  if (input.book.description?.trim()) {
    lines.push("", input.book.description.trim());
  }
  lines.push("", "---", "");

  for (const ch of chapters) {
    const title = escapeMdHeading(ch.title);
    lines.push(`## ${ch.index + 1}. ${title}`, "");
    const paras = byChapter.get(ch.id) ?? [];
    if (!paras.length) {
      lines.push("*(empty chapter)*", "");
      continue;
    }
    for (const p of paras) {
      lines.push(p.text.trim(), "");
    }
  }

  lines.push("---", "", `_Exported from Libris AI_`);

  return {
    markdown: lines.join("\n").trim() + "\n",
    chapterCount: chapters.length,
    suggestedFilename: `${bookBasename(input.book)}.md`,
  };
}

/**
 * Phase 6 thin: minimal EPUB 3 package (text chapters, no images).
 * Caller zips `files` — keep `mimetype` uncompressed when possible.
 */
export function buildEpubExport(input: {
  book: Book;
  chapters: Chapter[];
  paragraphs: Paragraph[];
  exportedAt?: number;
}): BuiltEpubExport {
  const exportedAt = input.exportedAt ?? Date.now();
  const chapters = sortedChapters(input.chapters);
  const byChapter = paragraphsByChapter(input.paragraphs);
  const title = input.book.title.trim() || "Untitled";
  const lang = (input.book.language || "en").slice(0, 16);
  const authors = (input.book.authors ?? []).map((a) => a.trim()).filter(Boolean);
  const creatorXml = (authors.length ? authors : ["Unknown"])
    .map((a) => `    <dc:creator>${escapeXml(a)}</dc:creator>`)
    .join("\n");
  const desc = input.book.description?.trim();
  const descXml = desc
    ? `    <dc:description>${escapeXml(desc)}</dc:description>\n`
    : "";
  const modified = new Date(exportedAt).toISOString().replace(/\.\d{3}Z$/, "Z");
  const bookId = escapeXml(input.book.id || `libris-${exportedAt}`);

  const chapterFiles = chapters.map((ch, i) => {
    const n = String(i + 1).padStart(3, "0");
    const href = `chapter-${n}.xhtml`;
    const id = `ch${n}`;
    const paras = byChapter.get(ch.id) ?? [];
    const body =
      paras.length > 0
        ? paras.map((p) => `    <p>${escapeXml(p.text)}</p>`).join("\n")
        : `    <p><em>(empty chapter)</em></p>`;
    const xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${escapeXml(lang)}" lang="${escapeXml(lang)}">
<head>
  <meta charset="utf-8" />
  <title>${escapeXml(ch.title || `Chapter ${i + 1}`)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css" />
</head>
<body>
  <section class="chapter">
    <h1>${escapeXml(`${i + 1}. ${ch.title || `Chapter ${i + 1}`}`)}</h1>
${body}
  </section>
</body>
</html>
`;
    return { href, id, title: ch.title || `Chapter ${i + 1}`, xhtml };
  });

  const manifestItems = [
    `    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav" />`,
    `    <item id="css" href="styles.css" media-type="text/css" />`,
    ...chapterFiles.map(
      (c) =>
        `    <item id="${c.id}" href="${c.href}" media-type="application/xhtml+xml" />`,
    ),
  ].join("\n");

  const spineItems = chapterFiles.map((c) => `    <itemref idref="${c.id}" />`).join("\n");

  const navLis = chapterFiles
    .map(
      (c) =>
        `        <li><a href="${c.href}">${escapeXml(c.title)}</a></li>`,
    )
    .join("\n");

  const contentOpf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">${bookId}</dc:identifier>
    <dc:title>${escapeXml(title)}</dc:title>
${creatorXml}
    <dc:language>${escapeXml(lang)}</dc:language>
${descXml}    <meta property="dcterms:modified">${modified}</meta>
    <meta name="generator" content="Libris AI" />
  </metadata>
  <manifest>
${manifestItems}
  </manifest>
  <spine>
${spineItems}
  </spine>
</package>
`;

  const navXhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${escapeXml(lang)}" lang="${escapeXml(lang)}">
<head>
  <meta charset="utf-8" />
  <title>Contents</title>
  <link rel="stylesheet" type="text/css" href="styles.css" />
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>${escapeXml(title)}</h1>
    <ol>
${navLis}
    </ol>
  </nav>
</body>
</html>
`;

  const stylesCss = `body {
  margin: 1.2em;
  font-family: Georgia, "Times New Roman", serif;
  line-height: 1.55;
  color: #1c1917;
}
h1 {
  font-size: 1.35em;
  line-height: 1.25;
  margin: 0 0 1em;
}
p {
  margin: 0 0 0.85em;
  text-indent: 1.1em;
}
.chapter h1 + p {
  text-indent: 0;
}
nav ol {
  padding-left: 1.25em;
}
nav a {
  color: inherit;
}
`;

  const containerXml = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml" />
  </rootfiles>
</container>
`;

  const files: BookExportFile[] = [
    {
      path: "mimetype",
      bytes: utf8("application/epub+zip"),
      storeUncompressed: true,
    },
    { path: "META-INF/container.xml", bytes: utf8(containerXml) },
    { path: "OEBPS/content.opf", bytes: utf8(contentOpf) },
    { path: "OEBPS/nav.xhtml", bytes: utf8(navXhtml) },
    { path: "OEBPS/styles.css", bytes: utf8(stylesCss) },
    ...chapterFiles.map((c) => ({
      path: `OEBPS/${c.href}`,
      bytes: utf8(c.xhtml),
    })),
  ];

  return {
    files,
    chapterCount: chapters.length,
    suggestedFilename: `${bookBasename(input.book)}.epub`,
  };
}

export function createBookTextExportRecord(input: {
  kind: BookTextExportKind;
  filename: string;
  chapterCount: number;
  exportedAt?: number;
}): BookTextExportRecord {
  return {
    kind: input.kind,
    filename: input.filename,
    chapterCount: input.chapterCount,
    exportedAt: input.exportedAt ?? Date.now(),
  };
}

/** Newest first, keep 8. */
export function recordBookTextExport(
  prev: BookTextExportRecord[] | undefined,
  record: BookTextExportRecord,
): BookTextExportRecord[] {
  return [record, ...(prev ?? [])].slice(0, 8);
}
