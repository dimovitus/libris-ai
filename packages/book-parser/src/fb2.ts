import {
  createBookId,
  createChapterId,
  createParagraphId,
  type Book,
  type Chapter,
  type NormalizedBook,
  type Paragraph,
} from "@libris/core";

/** Keep reader / IPC responsive for large anthologies. */
const MAX_PARAS_PER_CHAPTER = 120;
const MAX_CHAPTERS = 400;

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function stripTags(xml: string): string {
  return decodeEntities(
    xml
      .replace(/<empty-line\s*\/?>/gi, "\n\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>/gi, "\n\n")
      .replace(/<\/v>/gi, "\n")
      .replace(/<\/title>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/\r/g, "")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
  );
}

function inner(xml: string, tag: string): string | undefined {
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  return xml.match(re)?.[1];
}

function allInner(xml: string, tag: string): string[] {
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "gi");
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) out.push(m[1]);
  return out;
}

function decodeFb2Bytes(bytes: Uint8Array): string {
  const head = new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, 512));
  const encRaw = head.match(/encoding\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
  const enc = encRaw?.replace(/^windows-/i, "windows-") ?? "utf-8";
  for (const e of [enc, "utf-8", "windows-1251", "koi8-r"]) {
    try {
      return new TextDecoder(e).decode(bytes);
    } catch {
      // try next
    }
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

function authorName(authorXml: string): string {
  const first = stripTags(inner(authorXml, "first-name") ?? "");
  const middle = stripTags(inner(authorXml, "middle-name") ?? "");
  const last = stripTags(inner(authorXml, "last-name") ?? "");
  const nick = stripTags(inner(authorXml, "nickname") ?? "");
  const parts = [first, middle, last].filter(Boolean);
  if (parts.length) return parts.join(" ");
  return nick || "Unknown";
}

/** Extract top-level <section>…</section> blocks (O(n), single lowercase pass). */
function splitTopLevelSections(bodyXml: string): string[] {
  const sections: string[] = [];
  const lower = bodyXml.toLowerCase();
  let i = 0;
  while (i < bodyXml.length) {
    const start = lower.indexOf("<section", i);
    if (start < 0) break;
    const openEnd = bodyXml.indexOf(">", start);
    if (openEnd < 0) break;
    let depth = 1;
    let pos = openEnd + 1;
    while (pos < bodyXml.length && depth > 0) {
      const nextOpen = lower.indexOf("<section", pos);
      const nextClose = lower.indexOf("</section>", pos);
      if (nextClose < 0) break;
      if (nextOpen >= 0 && nextOpen < nextClose) {
        depth += 1;
        pos = bodyXml.indexOf(">", nextOpen) + 1;
      } else {
        depth -= 1;
        if (depth === 0) {
          sections.push(bodyXml.slice(start, nextClose + "</section>".length));
          i = nextClose + "</section>".length;
          break;
        }
        pos = nextClose + "</section>".length;
      }
    }
    if (depth !== 0) break;
  }
  return sections;
}

function sectionTitle(sectionXml: string): string {
  const titleBlock = inner(sectionXml, "title");
  if (!titleBlock) return "";
  return stripTags(titleBlock).replace(/\s+/g, " ").trim();
}

function sectionOwnBody(sectionXml: string): string {
  let innerXml = sectionXml.replace(/^<section\b[^>]*>/i, "").replace(/<\/section>\s*$/i, "");
  innerXml = innerXml.replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, "");
  for (const n of splitTopLevelSections(innerXml)) {
    innerXml = innerXml.replace(n, "");
  }
  const ps = allInner(innerXml, "p").map(stripTags).filter(Boolean);
  if (ps.length) return ps.join("\n\n");
  return stripTags(innerXml);
}

function pushChapter(
  bookId: string,
  title: string,
  body: string,
  chapters: Chapter[],
  paragraphs: Paragraph[],
): void {
  const trimmed = body.trim();
  if (!trimmed) return;

  const chunks = trimmed
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const parts: string[][] = [];
  for (let i = 0; i < chunks.length; i += MAX_PARAS_PER_CHAPTER) {
    parts.push(chunks.slice(i, i + MAX_PARAS_PER_CHAPTER));
  }
  if (!parts.length) parts.push([trimmed.replace(/\s+/g, " ")]);

  parts.forEach((partChunks, partIdx) => {
    if (chapters.length >= MAX_CHAPTERS) return;
    const chapterId = createChapterId();
    const label =
      parts.length === 1 ? title : `${title} (${partIdx + 1}/${parts.length})`;
    chapters.push({
      id: chapterId,
      bookId,
      index: chapters.length,
      title: label || `Section ${chapters.length + 1}`,
    });
    partChunks.forEach((text, index) => {
      paragraphs.push({
        id: createParagraphId(),
        bookId,
        chapterId,
        index,
        text,
      });
    });
  });
}

/**
 * Only leaf (or titled content) sections become chapters.
 * Empty wrapper sections are skipped — prevents thousands of empty chapters.
 */
function walkSections(
  sectionXml: string,
  bookId: string,
  chapters: Chapter[],
  paragraphs: Paragraph[],
  titlePrefix = "",
): void {
  if (chapters.length >= MAX_CHAPTERS) return;

  const title = sectionTitle(sectionXml);
  const fullTitle =
    [titlePrefix, title].filter(Boolean).join(" — ") || `Section ${chapters.length + 1}`;

  let innerXml = sectionXml.replace(/^<section\b[^>]*>/i, "").replace(/<\/section>\s*$/i, "");
  innerXml = innerXml.replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, "");
  const nested = splitTopLevelSections(innerXml);

  if (nested.length > 0) {
    const own = sectionOwnBody(sectionXml);
    if (own.trim()) {
      pushChapter(bookId, fullTitle, own, chapters, paragraphs);
    }
    for (const child of nested) {
      walkSections(child, bookId, chapters, paragraphs, title ? fullTitle : titlePrefix);
    }
    return;
  }

  const body = sectionOwnBody(sectionXml);
  pushChapter(bookId, fullTitle, body || "(Empty section)", chapters, paragraphs);
}

function extractCoverDataUrl(xml: string): string | undefined {
  const coverHref =
    xml.match(/<coverpage[\s\S]*?<image[^>]*l:href=["']#([^"']+)["']/i)?.[1] ||
    xml.match(/<coverpage[\s\S]*?<image[^>]*href=["']#([^"']+)["']/i)?.[1];
  if (!coverHref) return undefined;
  const escaped = coverHref.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const binRe = new RegExp(
    `<binary\\b[^>]*id=["']${escaped}["'][^>]*>([\\s\\S]*?)<\\/binary>`,
    "i",
  );
  const m = xml.match(binRe);
  if (!m) return undefined;
  const openTag = m[0].slice(0, m[0].indexOf(">") + 1);
  const ctype = openTag.match(/content-type=["']([^"']+)["']/i)?.[1] || "image/jpeg";
  const b64 = m[1].replace(/\s+/g, "");
  if (!b64) return undefined;
  if (b64.length > 400_000) return undefined;
  return `data:${ctype};base64,${b64}`;
}

function extractMainBody(xml: string): string {
  const bodies = extractBodies(xml);
  const main =
    bodies.find((b) => !b.name || b.name === "" || /^main$/i.test(b.name)) || bodies[0];
  return main?.content ?? "";
}

function extractBodies(xml: string): Array<{ name: string; content: string }> {
  const out: Array<{ name: string; content: string }> = [];
  const re = /<body\b([^>]*)>([\s\S]*?)<\/body>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const name = m[1].match(/\bname\s*=\s*["']([^"']+)["']/i)?.[1]?.trim() ?? "";
    out.push({ name, content: m[2] });
  }
  return out;
}

function footnoteLabelFromId(id: string, title: string, body: string): string {
  const fromTitle = title.match(/\[\s*([^\]]+?)\s*\]/)?.[0];
  if (fromTitle) return fromTitle.replace(/\s+/g, "");
  const fromBody = body.match(/^\[\s*([^\]]+?)\s*\]/)?.[0];
  if (fromBody) return fromBody.replace(/\s+/g, "");
  const digits = id.match(/(\d+[a-z]?)$/i)?.[1];
  if (digits) return `[${digits}]`;
  return `[${id}]`;
}

function extractFb2Footnotes(xml: string): import("@libris/core").BookFootnote[] {
  const bodies = extractBodies(xml);
  const noteBodies = bodies.filter((b) =>
    /notes?|footnotes?|comments?|коммент|примечан|сноск/i.test(b.name),
  );
  const targets = noteBodies.length ? noteBodies : bodies.slice(1);
  const footnotes: import("@libris/core").BookFootnote[] = [];
  const seen = new Set<string>();

  for (const body of targets) {
    const sections = splitTopLevelSections(body.content);
    const chunks = sections.length ? sections : [body.content];
    for (const chunk of chunks) {
      const open = chunk.match(/^<section\b([^>]*)>/i)?.[1] ?? "";
      const id =
        open.match(/\bid\s*=\s*["']([^"']+)["']/i)?.[1]?.trim() ||
        chunk.match(/\bid\s*=\s*["']([^"']+)["']/i)?.[1]?.trim();
      if (!id || seen.has(id)) continue;
      const title = sectionTitle(chunk);
      const bodyText = stripTags(
        chunk
          .replace(/^<section\b[^>]*>/i, "")
          .replace(/<\/section>\s*$/i, "")
          .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, ""),
      )
        .replace(/\s+/g, " ")
        .trim();
      if (!bodyText) continue;
      seen.add(id);
      const label = footnoteLabelFromId(id, title, bodyText);
      const cleaned = bodyText.replace(/^\[\s*[^\]]+\]\s*/, "").trim() || bodyText;
      footnotes.push({ id, label, body: cleaned });
    }
  }

  return footnotes;
}

function extractTitleInfo(xml: string): string {
  const lower = xml.toLowerCase();
  const start = lower.indexOf("<title-info");
  if (start < 0) return "";
  const openEnd = xml.indexOf(">", start);
  if (openEnd < 0) return "";
  const end = lower.indexOf("</title-info>", openEnd);
  if (end < 0) return "";
  return xml.slice(openEnd + 1, end);
}

export async function parseFb2(
  data: ArrayBuffer | Uint8Array,
  options?: { sourcePath?: string; filename?: string },
): Promise<NormalizedBook> {
  let bytes = data instanceof Uint8Array ? data : new Uint8Array(data);

  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const { unzipSync } = await import("fflate");
    const files = unzipSync(bytes);
    const entry =
      Object.keys(files).find((k) => k.toLowerCase().endsWith(".fb2")) ||
      Object.keys(files).find((k) => !k.endsWith("/"));
    if (!entry) throw new Error("ZIP archive does not contain an FB2 file");
    bytes = files[entry];
  }

  const xml = decodeFb2Bytes(bytes);
  if (!/<FictionBook\b/i.test(xml)) {
    throw new Error("Not a valid FictionBook (FB2) file");
  }

  const titleInfo = extractTitleInfo(xml);
  const title =
    stripTags(inner(titleInfo, "book-title") ?? "") ||
    options?.filename?.replace(/\.fb2(\.zip)?$/i, "") ||
    "Untitled";
  const authors = allInner(titleInfo, "author").map(authorName).filter(Boolean);
  const language = stripTags(inner(titleInfo, "lang") ?? "") || undefined;
  const annotationRaw = inner(titleInfo, "annotation");
  const annotation = annotationRaw ? stripTags(annotationRaw).slice(0, 2000) : undefined;
  const coverDataUrl = extractCoverDataUrl(xml);
  const footnotes = extractFb2Footnotes(xml);

  const now = Date.now();
  const bookId = createBookId();
  const book: Book = {
    id: bookId,
    title,
    authors: authors.length ? authors : ["Unknown"],
    language,
    description: annotation,
    coverDataUrl,
    format: "fb2",
    origin: "imported",
    sourcePath: options?.sourcePath,
    footnotes: footnotes.length ? footnotes : undefined,
    importedAt: now,
    updatedAt: now,
  };

  const chapters: Chapter[] = [];
  const paragraphs: Paragraph[] = [];

  const mainBody = extractMainBody(xml);
  const topSections = splitTopLevelSections(mainBody);

  if (topSections.length) {
    for (const sec of topSections) {
      walkSections(sec, bookId, chapters, paragraphs);
    }
  } else {
    const text = stripTags(mainBody.replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, ""));
    pushChapter(bookId, "Body", text || "(No text found in FB2)", chapters, paragraphs);
  }

  if (!chapters.length) {
    const chapterId = createChapterId();
    chapters.push({ id: chapterId, bookId, index: 0, title: "Body" });
    paragraphs.push({
      id: createParagraphId(),
      bookId,
      chapterId,
      index: 0,
      text: "(No text found in FB2)",
    });
  }

  chapters.forEach((ch, i) => {
    ch.index = i;
  });

  return { book, chapters, paragraphs };
}
