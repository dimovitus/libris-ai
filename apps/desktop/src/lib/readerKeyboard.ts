export type ReaderKeyAction = "next" | "previous" | "down" | "up" | "chapterNext" | "chapterPrevious" | "start" | "end" | "bookStart" | "bookEnd" | "search";

export function readerKeyAction(e: { key: string; code?: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean; isComposing?: boolean }, scroll: boolean): ReaderKeyAction | null {
  if (e.isComposing || e.altKey) return null;
  if (e.ctrlKey || e.metaKey) {
    if (e.shiftKey) return null;
    if (e.code === "KeyF" || e.key.toLowerCase() === "f") return "search";
    if (e.key === "ArrowRight" || e.key === "PageDown") return "chapterNext";
    if (e.key === "ArrowLeft" || e.key === "PageUp") return "chapterPrevious";
    if (e.key === "Home") return "bookStart";
    if (e.key === "End") return "bookEnd";
    return null;
  }
  if (e.key === " ") return e.shiftKey ? "previous" : "next";
  if (e.shiftKey) return null; // Keep native text selection.
  if (e.key === "Home") return "start";
  if (e.key === "End") return "end";
  if (e.key === "ArrowDown") return scroll ? "down" : "next";
  if (e.key === "ArrowUp") return scroll ? "up" : "previous";
  if (e.key === "ArrowRight" || e.key === "PageDown") return "next";
  if (e.key === "ArrowLeft" || e.key === "PageUp") return "previous";
  return null;
}
