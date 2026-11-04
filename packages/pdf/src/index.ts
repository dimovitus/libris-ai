import {
  createBookId,
  createChapterId,
  createParagraphId,
  type Book,
  type Chapter,
  type NormalizedBook,
  type Paragraph,
} from "@libris/core";
import * as pdfjs from "pdfjs-dist";

function paragraphsFromPageText(bookId: string, chapterId: string, text: string): Paragraph[] {
  const chunks = text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/[ \t]+/g, " ").replace(/\n+/g, " ").trim())
    .filter((p) => p.length > 0);

  if (!chunks.length && text.trim()) {
    return [
      {
        id: createParagraphId(),
        bookId,
        chapterId,
        index: 0,
        text: text.replace(/\s+/g, " ").trim(),
      },
    ];
  }

  return chunks.map((t, index) => ({
    id: createParagraphId(),
    bookId,
    chapterId,
    index,
    text: t,
  }));
}

export function setPdfWorkerSrc(workerSrc: string): void {
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
}

export async function parsePdf(
  data: ArrayBuffer | Uint8Array,
  options?: { sourcePath?: string; title?: string },
): Promise<NormalizedBook> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const loadingTask = pdfjs.getDocument({ data: bytes });
  const doc = await loadingTask.promise;

  const meta = await doc.getMetadata().catch(() => null);
  const info = (meta?.info ?? {}) as Record<string, unknown>;
  const titleFromMeta =
    (typeof info.Title === "string" && info.Title.trim()) ||
    options?.title ||
    "Untitled PDF";
  const authorFromMeta =
    typeof info.Author === "string" && info.Author.trim() ? info.Author.trim() : "Unknown";

  const now = Date.now();
  const bookId = createBookId();
  const book: Book = {
    id: bookId,
    title: titleFromMeta,
    authors: [authorFromMeta],
    format: "pdf",
    origin: "imported",
    sourcePath: options?.sourcePath,
    importedAt: now,
    updatedAt: now,
  };

  const chapters: Chapter[] = [];
  const paragraphs: Paragraph[] = [];

  const pagesPerChapter = 10;
  const pageCount = doc.numPages;
  const chapterCount = Math.max(1, Math.ceil(pageCount / pagesPerChapter));

  for (let c = 0; c < chapterCount; c++) {
    const chapterId = createChapterId();
    const startPage = c * pagesPerChapter + 1;
    const endPage = Math.min(pageCount, (c + 1) * pagesPerChapter);
    chapters.push({
      id: chapterId,
      bookId,
      index: c,
      title: chapterCount === 1 ? "Document" : `Pages ${startPage}–${endPage}`,
    });

    const pageTexts: string[] = [];
    for (let p = startPage; p <= endPage; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const strings = content.items
        .map((item) => ("str" in item ? String(item.str) : ""))
        .filter(Boolean);
      const pageText = strings.join(" ").replace(/\s+/g, " ").trim();
      if (pageText) pageTexts.push(pageText);
    }

    const joined = pageTexts.join("\n\n");
    const paras = paragraphsFromPageText(bookId, chapterId, joined);
    if (!paras.length) {
      paragraphs.push({
        id: createParagraphId(),
        bookId,
        chapterId,
        index: 0,
        text: "(No extractable text on these pages)",
      });
    } else {
      paragraphs.push(...paras);
    }
  }

  await doc.destroy();
  return { book, chapters, paragraphs };
}
