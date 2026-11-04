import type { BookFormat, NormalizedBook } from "@libris/core";
import { parseEpub } from "@libris/epub";
import { parsePdf } from "@libris/pdf";
import { parseFb2 } from "./fb2.js";
import { parseTxt } from "./txt.js";

/** File picker accept string for library import. */
export const IMPORT_ACCEPT =
  ".epub,.pdf,.fb2,.fb2.zip,.fbz,.txt,application/epub+zip,application/pdf,application/x-fictionbook+xml,text/plain";

export function detectFormat(filename: string, mime?: string): BookFormat | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".epub") || mime === "application/epub+zip") return "epub";
  if (lower.endsWith(".pdf") || mime === "application/pdf") return "pdf";
  if (
    lower.endsWith(".fb2") ||
    lower.endsWith(".fb2.zip") ||
    lower.endsWith(".fbz") ||
    mime === "application/x-fictionbook+xml" ||
    mime === "application/fb2+xml"
  ) {
    return "fb2";
  }
  if (lower.endsWith(".txt") || mime === "text/plain") return "txt";
  if (lower.endsWith(".mobi") || lower.endsWith(".azw") || lower.endsWith(".azw3")) return "mobi";
  return null;
}

export async function parseBookFile(
  data: ArrayBuffer | Uint8Array,
  options: { filename: string; mime?: string; sourcePath?: string },
): Promise<NormalizedBook> {
  const format = detectFormat(options.filename, options.mime);
  if (!format) {
    throw new Error(`Unsupported file type: ${options.filename}`);
  }

  switch (format) {
    case "epub":
      return parseEpub(data, { sourcePath: options.sourcePath });
    case "pdf": {
      const title = options.filename.replace(/\.pdf$/i, "");
      return parsePdf(data, { sourcePath: options.sourcePath, title });
    }
    case "fb2":
      return parseFb2(data, {
        sourcePath: options.sourcePath,
        filename: options.filename,
      });
    case "txt":
      return parseTxt(data, {
        sourcePath: options.sourcePath,
        filename: options.filename,
      });
    case "mobi":
      throw new Error(
        "MOBI/AZW is not supported yet. Convert to EPUB or FB2 (Calibre), then import.",
      );
    default:
      throw new Error(`Parser for ${format} is not implemented yet`);
  }
}

export { parseEpub, parsePdf, parseFb2, parseTxt };
