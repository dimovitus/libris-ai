import type { BookPlot } from "./types.js";

/** Empty Book Plot ready for Studio 4C drafting / persistence. */
export function defaultBookPlot(bookId = ""): BookPlot {
  return {
    bookId,
    summary: "",
    acts: [],
    updatedAt: Date.now(),
  };
}

/** True when the plot has enough structure to constrain outline / prose. */
export function hasBookPlotContent(plot: BookPlot | null | undefined): boolean {
  if (!plot) return false;
  if (plot.summary.trim()) return true;
  return plot.acts.some(
    (a) =>
      Boolean(a.title.trim()) ||
      Boolean(a.summary.trim()) ||
      a.scenes.some(
        (s) =>
          Boolean(s.title.trim()) ||
          Boolean(s.goal?.trim()) ||
          Boolean(s.conflict?.trim()) ||
          s.beats.some((b) => Boolean(b.text.trim())),
      ),
  );
}
