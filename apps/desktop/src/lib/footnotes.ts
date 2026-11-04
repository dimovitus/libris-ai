import type { BookFootnote, Chapter, Paragraph } from "@libris/core";

const REF_RE = /\[(\d+[a-zA-Z]?)\]/g;

export function footnoteKey(labelOrNum: string): string {
  return labelOrNum.replace(/[\[\]]/g, "").trim().toLowerCase();
}

/** Map lookup keys (e.g. "1", "[1]") → footnote. */
export function buildFootnoteIndex(footnotes: BookFootnote[]): Map<string, BookFootnote> {
  const map = new Map<string, BookFootnote>();
  for (const fn of footnotes) {
    map.set(footnoteKey(fn.label), fn);
    map.set(footnoteKey(fn.id), fn);
    const digits = fn.id.match(/(\d+[a-z]?)$/i)?.[1];
    if (digits) map.set(digits.toLowerCase(), fn);
    const labelDigits = fn.label.match(/(\d+[a-z]?)/i)?.[1];
    if (labelDigits) map.set(labelDigits.toLowerCase(), fn);
  }
  return map;
}

/**
 * For books imported before footnotes were stored: scrape note-like chapters.
 */
export function inferFootnotesFromChapters(
  chapters: Chapter[],
  paragraphs: Paragraph[],
): BookFootnote[] {
  const noteChapters = chapters.filter((c) =>
    /примеч|сноск|коммент|notes?|footnotes?|comments?/i.test(c.title),
  );
  if (!noteChapters.length) return [];
  const ids = new Set(noteChapters.map((c) => c.id));
  const out: BookFootnote[] = [];
  const seen = new Set<string>();
  for (const p of paragraphs) {
    if (!ids.has(p.chapterId)) continue;
    const m = p.text.match(/^\s*\[\s*([^\]]+?)\s*\]\s*([\s\S]*)$/);
    if (!m) continue;
    const label = `[${m[1].replace(/\s+/g, "")}]`;
    const key = footnoteKey(label);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: `inferred_${key}`,
      label,
      body: m[2].trim() || p.text.trim(),
    });
  }
  return out;
}

export type ParaPart =
  | { kind: "text"; text: string }
  | { kind: "ref"; marker: string; key: string };

export function splitFootnoteRefs(text: string): ParaPart[] {
  const parts: ParaPart[] = [];
  let last = 0;
  REF_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = REF_RE.exec(text))) {
    if (m.index > last) {
      parts.push({ kind: "text", text: text.slice(last, m.index) });
    }
    parts.push({ kind: "ref", marker: m[0], key: m[1].toLowerCase() });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ kind: "text", text: text.slice(last) });
  return parts.length ? parts : [{ kind: "text", text }];
}
