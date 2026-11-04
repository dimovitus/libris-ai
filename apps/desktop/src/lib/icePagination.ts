/** CSS columns advance by a viewport plus the inter-spread gap. */
export function iceSpreadMetrics(viewportWidth: number, contentWidth: number, gap = 56) {
  const stride = Math.max(1, viewportWidth + gap);
  const count = Math.max(1, Math.ceil((contentWidth + gap - 1) / stride));
  return { stride, count, tail: (count - 1) * stride + viewportWidth - 1 };
}

export function iceSpreadForOffset(offset: number, stride: number, count: number): number {
  return Math.min(count - 1, Math.max(0, Math.floor((offset + 1) / Math.max(1, stride))));
}

/** Use the last rendered fragment, not scrollWidth (which is at least a viewport). */
export function icePageMetrics(viewportWidth: number, contentEnd: number, columns: number, gap = 56) {
  const stride = Math.max(1, viewportWidth + gap);
  const pageStride = stride / columns;
  const pages = Math.max(1, Math.ceil((contentEnd + gap - 1) / pageStride));
  const count = Math.ceil(pages / columns);
  return { pages, count, stride, tail: (count - 1) * stride + viewportWidth - 1 };
}

export function icePageRange(spread: number, columns: number, pages: number) {
  const first = Math.min(pages, spread * columns + 1);
  const last = Math.min(pages, first + columns - 1);
  return `${first}${last > first ? `–${last}` : ""} / ${pages}`;
}
