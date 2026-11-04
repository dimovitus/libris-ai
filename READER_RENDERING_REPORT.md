# Reader rendering report — Libris AI

**Date:** 2026-09-11  
**Status:** STOP after this report — **no custom renderer started**.  
**Execution plan (2026-09-17):** ICE-class craft track continues in `ICE_CLASS_READER_PLAN.md` (audit matrix + optimized P0–P5 + next slice). This report remains the profile/paper ship record.

---

## Deliverables

| Artifact | Path |
|----------|------|
| Audit | `READER_RENDERING_AUDIT.md` |
| Report | `READER_RENDERING_REPORT.md` (this file) |
| ICE craft plan | `ICE_CLASS_READER_PLAN.md` |

---

## Profiles shipped

| Id | EN | RU | Intent |
|----|----|----|--------|
| `modern` | Modern | Современная | Default; spacing rhythm, Stage 4-adjacent |
| `print` | Print | Печатная | First-line indent, tight para gap, narrower measure |
| `classic` | Classic | Классика | Literary indent + calmer heading rhythm |
| `eink` | E-Ink | E-Ink | Slightly more tracking, quieter ink mix |
| `night` | Night | Ночная | Softened ink via `color-mix` (no blur/opacity on glyphs) |

Persist: `localStorage` key `libris.readingTypography` (compatible additive pref).

Wired in **Aa** menu (`data-reading-profile` on `.reader`).

---

## Paper engine

| Id | Label EN / RU | Notes |
|----|---------------|-------|
| `white` | White / Белая | Soft off-white `#f7f6f3`, not `#fff` |
| `paper` | Warm paper / Тёплая | Softened ink |
| `cream` | Cream / Кремовая | **New** |
| `gray` | Gray / Серая | Softened |
| `sepia` | Sepia / Сепия | Softened |
| `dark` | Dark / Тёмная | Softened |
| `oled` | OLED / OLED | Near-black `#0a0a0a`, not pure `#000` |

Nearly invisible micro-dot SVG texture on `.reader` (feel before notice). No parchment stains, no text blur / text-shadow / heavy CSS filters on glyphs.

---

## What changed (before → after)

| Factor | Before | After |
|--------|--------|-------|
| Typography control | Scattered width / LH / size only | Central `ReadingTypographyProfile` + CSS vars |
| Pure #000/#FFF paper | White `#fff`, OLED `#000` | Softened defaults |
| Cream paper | Missing | Added (Aa + Settings) |
| Paper surface | Flat fill | Subtle micro-dot fiber |
| Ink | Near-black `#1a1814` | Softened per paper; Night/E-Ink mix ink |
| Measure | medium 36rem; full = unbounded | Profile-aware; full capped ~52rem |
| Large-screen gutters | Thin `4vw` pad | Stronger inline pad; Book mode extra gutter |
| Paragraph rhythm | Gap only (blog) | Print/Classic indent OR Modern spacing |
| Chapter headings | Fixed clamp + margin | Profile vars for size / tracking / margin |
| Book two-page | N/A | **Not shipped** (see decision) |
| Scroll continuous stream | Stage 4 | Preserved |

---

## Book mode — two-page decision

**Decision: do not ship two-page spread in this pass.**

Reasons:

1. Progress is single-column `scrollFrac` + paragraph id restore.
2. Paginated wheel turns snap by `clientHeight` of one scrollport.
3. Chapter stream / load-more assume one continuous article.
4. Risk of breaking resume / highlights / footnotes outweighs craft gain.

**Shipped instead:** single-page Book mode gutter/margin polish (`paginated` body pad block/inline).

Two-page remains deferred with custom-renderer research later.

---

## Files changed

- `READER_RENDERING_AUDIT.md` (new)
- `READER_RENDERING_REPORT.md` (new)
- `apps/desktop/src/lib/readingTypography.ts` (new)
- `apps/desktop/src/components/ReaderView.tsx`
- `apps/desktop/src/components/SettingsView.tsx`
- `apps/desktop/src/lib/locale.ts` (EN/RU)
- `apps/desktop/src/app.css` (reader profiles, measure, paper texture, Book gutters)
- `packages/ui/src/tokens.css` (paper colors + cream)

---

## Verification

| Check | Result |
|-------|--------|
| Desktop typecheck (`pnpm exec tsc -b`) | **Pass** (exit 0) |
| Live visual / Tauri run | **Not run** — no active app session in this environment; **code-level QA only** |
| Scroll continuous stream | No logic changes to stream/load-more |
| Progress / highlights / notes / AI / footnotes | Untouched structurally |
| Custom renderer | **Not started** |

---

## Known issues / follow-ups

- Aa menu is taller (profiles + papers); scrollable `max-height` applied.
- Paper texture uses SVG `fill-opacity` on dots (background only) — not glyph softening.
- Chrome still uses `backdrop-filter: blur` on top bar (pre-existing Stage 4 glass; not applied to text).
- Google Fonts `display=swap` FOUT remains (deferred; not a profile task).
- Live visual QA of all paper × profile matrix still recommended on desktop.

---

## Deferred (incl. renderer research later)

- Two-page Book spread
- Custom / native / GPU / Canvas renderer **prototype** (research shipped: `RENDERER_RESEARCH.md` — stay WebView)
- Local font hosting (FOUT / self-host Source Serif)
- Hanging punctuation
- Removing chrome backdrop blur (optional craft pass)

### Follow-up craft (2026-09-11, post-STOP)

- Print/Classic `hyphens: auto` + `lang` on `.reader-article` (dictionary hint from app locale)
- `font-optical-sizing: auto` on reading article

---

## Confirmation

**No custom renderer was started.** Work stops at this report per MASTER DIRECTIVE.
