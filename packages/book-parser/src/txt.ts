import {
  createBookId,
  createChapterId,
  createParagraphId,
  type Book,
  type Chapter,
  type NormalizedBook,
  type Paragraph,
} from "@libris/core";

function decodeText(bytes: Uint8Array): string {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder("utf-8").decode(bytes.slice(3));
  }
  // UTF-16 LE BOM
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes.slice(2));
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder("windows-1251").decode(bytes);
    } catch {
      return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    }
  }
}

function splitChapters(text: string): Array<{ title: string; body: string }> {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!normalized) return [{ title: "Text", body: "" }];

  // Form-feed or markdown-ish chapter markers.
  const byFormFeed = normalized.split(/\n\f\n|\f/).map((b) => b.trim()).filter(Boolean);
  if (byFormFeed.length > 1) {
    return byFormFeed.map((body, i) => {
      const firstLine = body.split("\n")[0]?.trim() ?? "";
      const looksTitle = firstLine.length > 0 && firstLine.length < 80 && !/[.!?]$/.test(firstLine);
      if (looksTitle) {
        return { title: firstLine, body: body.slice(firstLine.length).trim() };
      }
      return { title: `Part ${i + 1}`, body };
    });
  }

  const chapterRe = /(?:^|\n)((?:CHAPTER|Chapter|Глава|ГЛАВА|Часть|ЧАСТЬ)\s+[^\n]{0,80})\n/;
  const parts = normalized.split(chapterRe);
  if (parts.length >= 3) {
    const out: Array<{ title: string; body: string }> = [];
    // parts[0] = preface before first marker
    if (parts[0]?.trim()) {
      out.push({ title: "Beginning", body: parts[0].trim() });
    }
    for (let i = 1; i < parts.length; i += 2) {
      const title = parts[i]?.trim() || `Chapter ${(i + 1) / 2}`;
      const body = parts[i + 1]?.trim() ?? "";
      out.push({ title, body });
    }
    return out;
  }

  // Long plain text → chunk into ~reading-sized chapters.
  const paras = normalized.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (paras.length <= 40) {
    return [{ title: "Text", body: paras.join("\n\n") }];
  }
  const perChapter = 30;
  const out: Array<{ title: string; body: string }> = [];
  for (let i = 0; i < paras.length; i += perChapter) {
    const slice = paras.slice(i, i + perChapter);
    out.push({
      title: `Part ${out.length + 1}`,
      body: slice.join("\n\n"),
    });
  }
  return out;
}

export async function parseTxt(
  data: ArrayBuffer | Uint8Array,
  options?: { sourcePath?: string; filename?: string },
): Promise<NormalizedBook> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const text = decodeText(bytes);
  const title =
    options?.filename?.replace(/\.txt$/i, "").trim() ||
    text.split("\n").find((l) => l.trim())?.trim().slice(0, 80) ||
    "Untitled text";

  const now = Date.now();
  const bookId = createBookId();
  const book: Book = {
    id: bookId,
    title,
    authors: ["Unknown"],
    format: "txt",
    origin: "imported",
    sourcePath: options?.sourcePath,
    importedAt: now,
    updatedAt: now,
  };

  const chapters: Chapter[] = [];
  const paragraphs: Paragraph[] = [];
  const parts = splitChapters(text);

  for (const part of parts) {
    const chapterId = createChapterId();
    chapters.push({
      id: chapterId,
      bookId,
      index: chapters.length,
      title: part.title,
    });
    const chunks = part.body
      .split(/\n\s*\n/)
      .map((p) => p.replace(/\s+/g, " ").trim())
      .filter(Boolean);
    if (!chunks.length) {
      paragraphs.push({
        id: createParagraphId(),
        bookId,
        chapterId,
        index: 0,
        text: part.body.trim() || "(Empty)",
      });
    } else {
      chunks.forEach((t, index) => {
        paragraphs.push({
          id: createParagraphId(),
          bookId,
          chapterId,
          index,
          text: t,
        });
      });
    }
  }

  return { book, chapters, paragraphs };
}
