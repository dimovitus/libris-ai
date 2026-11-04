import { test } from "node:test";
import assert from "node:assert/strict";
import { iceSpreadMetrics, iceSpreadForOffset, icePageMetrics, icePageRange } from "../src/lib/icePagination.ts";

test("page counter excludes the blank half of an odd last spread", () => {
  const metrics = icePageMetrics(632, 976, 2);
  assert.equal(metrics.pages, 3);
  assert.equal(metrics.count, 2);
  assert.equal(icePageRange(0, 2, metrics.pages), "1–2 / 3");
  assert.equal(icePageRange(1, 2, metrics.pages), "3 / 3");
  assert.equal(icePageMetrics(632, 288, 2).pages, 1);
  assert.equal(icePageMetrics(632, 632.4, 2).pages, 2);
  assert.equal(icePageRange(0, 2, 1), "1 / 1");
});

test("single columns and resized layouts count actual pages", () => {
  assert.equal(icePageMetrics(332, 1108, 1).pages, 3);
  assert.equal(icePageRange(2, 1, 3), "3 / 3");
  assert.equal(icePageMetrics(632, 0, 2).pages, 1);
  // CSS viewport widths are fractional; rounding them creates phantom pages in long chapters.
  const width = 1185.21875;
  assert.equal(icePageMetrics(width, 11 * (width + 56) / 2 - 56, 2).pages, 11);
});

test("an odd final column can align as a full spread without clamping", () => {
  // 632px viewport: two 288px columns, 56px gaps; three columns end at 976px.
  const metrics = iceSpreadMetrics(632, 976);
  assert.equal(metrics.count, 2);
  assert.equal(metrics.stride, 688);
  assert.equal(metrics.tail + 1 - 632, 688);
  assert.equal(iceSpreadForOffset(688, metrics.stride, metrics.count), 1);
});

test("rounding does not create phantom spreads and narrow windows advance one column", () => {
  assert.equal(iceSpreadMetrics(632, 632.4).count, 1);
  const narrow = iceSpreadMetrics(332, 1108);
  assert.equal(narrow.count, 3);
  assert.equal(iceSpreadForOffset(776, narrow.stride, narrow.count), 2);
  assert.equal(iceSpreadForOffset(-10, narrow.stride, narrow.count), 0);
});
