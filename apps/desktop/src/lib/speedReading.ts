export type SpeedMode = "rsvp" | "chunk" | "guide" | "mask" | "bionic" | "flash";
export interface SpeedToken { text: string; paragraphId: string }
export interface SpeedPosition { chapterId: string; paragraphId: string; wordOffset: number; word: string; completed: boolean; updatedAt: number }
export function parseSpeedPosition(raw: string | null): SpeedPosition | null {
  try {
    const p = JSON.parse(raw ?? "null");
    return p && typeof p.chapterId === "string" && typeof p.paragraphId === "string" && typeof p.word === "string" &&
      Number.isSafeInteger(p.wordOffset) && p.wordOffset >= 0 && typeof p.completed === "boolean" &&
      Number.isSafeInteger(p.updatedAt) && p.updatedAt >= 0 ? p : null;
  } catch { return null; }
}
export function speedPosition(tokens: SpeedToken[], index: number, chapterId: string, updatedAt: number): SpeedPosition | null {
  if (!tokens.length) return null;
  const at = Math.max(0, Math.min(tokens.length - 1, index));
  const token = tokens[at];
  const start = tokens.findIndex(t => t.paragraphId === token.paragraphId);
  return { chapterId, paragraphId: token.paragraphId, wordOffset: at - start, word: token.text, completed: index >= tokens.length, updatedAt };
}
export function restoreSpeedPosition(tokens: SpeedToken[], position: SpeedPosition): number {
  const start = tokens.findIndex(t => t.paragraphId === position.paragraphId);
  if (start < 0) return 0;
  const at = start + position.wordOffset;
  if (tokens[at]?.paragraphId !== position.paragraphId || tokens[at]?.text !== position.word) return start;
  return position.completed && at === tokens.length - 1 ? tokens.length : at;
}
/** Walk actual sentence/paragraph groups rather than subtracting the configured size. */
export function previousGroup(tokens: SpeedToken[], index: number, size: number): number {
  let previous = 0;
  for (let start = 0; start < Math.min(index, tokens.length);) {
    previous = start;
    start = groupEnd(tokens, start, size);
  }
  return previous;
}
export function speedTokens(paragraphs: { id: string; text: string }[]): SpeedToken[] {
  return paragraphs.flatMap(p => (p.text.match(/\S+/gu) ?? []).map(text => ({ text, paragraphId: p.id })));
}
export function groupEnd(tokens: SpeedToken[], start: number, size: number): number {
  if (!tokens[start]) return start;
  let end = start + 1;
  while (end < tokens.length && end - start < size && tokens[end].paragraphId === tokens[start].paragraphId && !/[.!?…][»”"')\]]*$/u.test(tokens[end - 1].text)) end++;
  return end;
}
export function exposureMs(tokens: SpeedToken[], start: number, end: number, wpm: number, punctuation: boolean): number {
  const words = Math.max(1, end - start);
  const last = tokens[end - 1]?.text ?? "";
  const pause = !punctuation ? 0 : /[.!?…][»”"')\]]*$/u.test(last) ? 1 : /[,;:—][»”"')\]]*$/u.test(last) ? 0.5 : 0;
  return Math.round(60000 / Math.max(60, Math.min(1200, wpm)) * (words + pause));
}
export function focusParts(word: string): [string, string, string] {
  const chars = Array.from(word);
  const first = chars.findIndex(c => /[\p{L}\p{N}]/u.test(c));
  const length = chars.filter(c => /[\p{L}\p{N}]/u.test(c)).length;
  const pivot = first < 0 ? 0 : first + Math.min(Math.max(0, length - 1), Math.floor(length * 0.35));
  return [chars.slice(0, pivot).join(""), chars[pivot] ?? "", chars.slice(pivot + 1).join("")];
}
