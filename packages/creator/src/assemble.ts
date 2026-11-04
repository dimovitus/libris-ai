import type {
  Book,
  BookDna,
  BookOrigin,
  Chapter,
  NormalizedBook,
  Paragraph,
} from "@libris/core";
import {
  createBookId,
  createChapterId,
  createParagraphId,
} from "@libris/core";
import type { ChapterDraft } from "./generation.js";

export interface AssembleCreatedBookInput {
  title: string;
  premise: string;
  dna: BookDna;
  chapters: ChapterDraft[];
  origin?: BookOrigin;
  language?: string;
  authors?: string[];
  /** When remixing, keep lineage hint in description. */
  remixedFromTitle?: string;
}

function splitProseToParagraphs(prose: string): string[] {
  const normalized = prose.replace(/\r\n/g, "\n").trim();
  if (!normalized) return ["(empty chapter)"];
  const blocks = normalized
    .split(/\n\s*\n/)
    .map((b) => b.replace(/\n/g, " ").trim())
    .filter(Boolean);
  if (blocks.length > 0) return blocks;
  // Single block — soft-split long runs.
  const sentences = normalized.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [normalized];
  const out: string[] = [];
  let buf = "";
  for (const s of sentences) {
    const piece = s.trim();
    if (!piece) continue;
    if ((buf + " " + piece).trim().length > 420 && buf) {
      out.push(buf.trim());
      buf = piece;
    } else {
      buf = buf ? `${buf} ${piece}` : piece;
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out.length ? out : [normalized];
}

/** Build a NormalizedBook ready for db.saveNormalizedBook (origin created|remixed). */
export function assembleCreatedBook(input: AssembleCreatedBookInput): {
  normalized: NormalizedBook;
  dna: BookDna;
} {
  const now = Date.now();
  const bookId = createBookId();
  const origin = input.origin ?? "created";
  const descParts = [
    input.premise.trim() || undefined,
    input.remixedFromTitle
      ? `Remixed from “${input.remixedFromTitle}”.`
      : undefined,
  ].filter(Boolean);

  const book: Book = {
    id: bookId,
    title: (input.title.trim() || "Untitled").slice(0, 200),
    authors: input.authors?.length ? input.authors : ["You"],
    language: input.language,
    description: descParts.join(" ") || undefined,
    format: "libris",
    origin,
    importedAt: now,
    updatedAt: now,
  };

  const chapters: Chapter[] = [];
  const paragraphs: Paragraph[] = [];

  input.chapters.forEach((draft, index) => {
    const chapterId = createChapterId();
    chapters.push({
      id: chapterId,
      bookId,
      index,
      title: draft.title.trim() || `Chapter ${index + 1}`,
    });
    const parts = splitProseToParagraphs(draft.prose);
    parts.forEach((text, pIndex) => {
      paragraphs.push({
        id: createParagraphId(),
        bookId,
        chapterId,
        index: pIndex,
        text,
      });
    });
  });

  return {
    normalized: { book, chapters, paragraphs },
    dna: input.dna,
  };
}
