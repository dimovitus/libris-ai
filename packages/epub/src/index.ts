import { unzipSync, strFromU8 } from "fflate";
import {
  createBookId,
  createChapterId,
  createParagraphId,
  type Book,
  type Chapter,
  type NormalizedBook,
  type Paragraph,
} from "@libris/core";

function decodeXml(bytes: Uint8Array): string {
  return strFromU8(bytes);
}

function getAttr(tag: string, name: string): string | undefined {
  const re = new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, "i");
  return tag.match(re)?.[1];
}

function resolvePath(base: string, rel: string): string {
  if (!rel || rel.startsWith("/")) return rel.replace(/^\//, "");
  const parts = base.split("/").filter(Boolean);
  parts.pop();
  for (const seg of rel.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg && seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<\/div>/gi, "\n")
    .replace(/<\/h[1-6]>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function paragraphsFromText(bookId: string, chapterId: string, text: string): Paragraph[] {
  const chunks = text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  return chunks.map((t, index) => ({
    id: createParagraphId(),
    bookId,
    chapterId,
    index,
    text: t,
  }));
}

function findContainerPath(files: Record<string, Uint8Array>): string {
  const container = files["META-INF/container.xml"];
  if (!container) throw new Error("Invalid EPUB: missing META-INF/container.xml");
  const xml = decodeXml(container);
  const rootfile = xml.match(/<rootfile\b[^>]*>/i)?.[0];
  const fullPath = rootfile ? getAttr(rootfile, "full-path") : undefined;
  if (!fullPath) throw new Error("Invalid EPUB: no rootfile path");
  return fullPath;
}

interface SpineItem {
  id: string;
  href: string;
  title?: string;
}

function parseOpf(
  opfXml: string,
  opfPath: string,
): {
  title: string;
  authors: string[];
  language?: string;
  description?: string;
  spine: SpineItem[];
  coverHref?: string;
} {
  const title =
    opfXml.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i)?.[1]?.trim() ||
    opfXml.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ||
    "Untitled";

  const authors: string[] = [];
  const creatorRe = /<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/gi;
  let m: RegExpExecArray | null;
  while ((m = creatorRe.exec(opfXml))) {
    const name = m[1].trim();
    if (name) authors.push(name);
  }

  const language = opfXml.match(/<dc:language[^>]*>([\s\S]*?)<\/dc:language>/i)?.[1]?.trim();
  const description = opfXml
    .match(/<dc:description[^>]*>([\s\S]*?)<\/dc:description>/i)?.[1]
    ?.replace(/<[^>]+>/g, "")
    .trim();

  const manifest = new Map<string, { href: string; mediaType: string; properties?: string }>();
  const itemRe = /<item\b[^>]*>/gi;
  while ((m = itemRe.exec(opfXml))) {
    const tag = m[0];
    const id = getAttr(tag, "id");
    const href = getAttr(tag, "href");
    const mediaType = getAttr(tag, "media-type") || "";
    const properties = getAttr(tag, "properties");
    if (id && href) {
      manifest.set(id, {
        href: resolvePath(opfPath, href),
        mediaType,
        properties,
      });
    }
  }

  const spine: SpineItem[] = [];
  const itemrefRe = /<itemref\b[^>]*>/gi;
  while ((m = itemrefRe.exec(opfXml))) {
    const idref = getAttr(m[0], "idref");
    if (!idref) continue;
    const entry = manifest.get(idref);
    if (!entry) continue;
    if (!/html|xml/i.test(entry.mediaType) && !entry.href.match(/\.(x?html?|xml)$/i)) continue;
    spine.push({ id: idref, href: entry.href });
  }

  let coverHref: string | undefined;
  for (const entry of manifest.values()) {
    if (entry.properties?.includes("cover-image")) {
      coverHref = entry.href;
      break;
    }
  }
  if (!coverHref) {
    const metaCover = opfXml.match(/<meta\b[^>]*name=["']cover["'][^>]*>/i)?.[0];
    const coverId = metaCover ? getAttr(metaCover, "content") : undefined;
    if (coverId && manifest.has(coverId)) coverHref = manifest.get(coverId)!.href;
  }

  return { title, authors, language, description, spine, coverHref };
}

function guessMime(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  return "application/octet-stream";
}

function toDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const b64 = btoa(binary);
  return `data:${mime};base64,${b64}`;
}

function chapterTitleFromHtml(html: string, fallback: string): string {
  const h =
    html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ||
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  if (!h) return fallback;
  const cleaned = stripHtml(h).split("\n")[0]?.trim();
  return cleaned || fallback;
}

export async function parseEpub(
  data: ArrayBuffer | Uint8Array,
  options?: { sourcePath?: string },
): Promise<NormalizedBook> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const files = unzipSync(bytes) as Record<string, Uint8Array>;

  const opfPath = findContainerPath(files);
  const opfBytes = files[opfPath];
  if (!opfBytes) throw new Error(`Invalid EPUB: missing OPF at ${opfPath}`);
  const meta = parseOpf(decodeXml(opfBytes), opfPath);

  const now = Date.now();
  const bookId = createBookId();

  let coverDataUrl: string | undefined;
  if (meta.coverHref && files[meta.coverHref]) {
    coverDataUrl = toDataUrl(files[meta.coverHref], guessMime(meta.coverHref));
  }

  const book: Book = {
    id: bookId,
    title: meta.title,
    authors: meta.authors.length ? meta.authors : ["Unknown"],
    language: meta.language,
    description: meta.description,
    coverDataUrl,
    format: "epub",
    origin: "imported",
    sourcePath: options?.sourcePath,
    importedAt: now,
    updatedAt: now,
  };

  const chapters: Chapter[] = [];
  const paragraphs: Paragraph[] = [];

  meta.spine.forEach((item, index) => {
    const chapterId = createChapterId();
    const htmlBytes = files[item.href];
    const html = htmlBytes ? decodeXml(htmlBytes) : "";
    const title = chapterTitleFromHtml(html, `Chapter ${index + 1}`);
    chapters.push({
      id: chapterId,
      bookId,
      index,
      title,
      href: item.href,
    });
    const text = stripHtml(html);
    if (text) {
      paragraphs.push(...paragraphsFromText(bookId, chapterId, text));
    } else {
      paragraphs.push({
        id: createParagraphId(),
        bookId,
        chapterId,
        index: 0,
        text: "(Empty chapter)",
      });
    }
  });

  if (!chapters.length) {
    throw new Error("EPUB has no readable spine items");
  }

  return { book, chapters, paragraphs };
}
