# ICE QA notes — P0 light baseline + P1–P5 craft

**Date:** 2026-09-18  
**Scope:** Ranked “web vs book” defects from code audit + plan (full screenshot × DPI matrix deferred).  
**Linked from:** `ICE_CLASS_READER_PLAN.md`

## Ranked defects (leverage)

| # | Defect | Leverage | Status after P1–P5 |
|---|--------|----------|---------------------|
| 1 | Google Fonts `display=swap` → Source Serif / DM Sans FOUT | High | **Fixed** — self-hosted `@font-face` + `font-display: block` |
| 2 | Default profile Modern = article gap rhythm | High | **Fixed for new prefs** — default **Classic**; saved `libris.readingTypography` kept |
| 3 | Print/Classic density underused / not fully tuned | High | **Tuned** — tracking, indent, LH, measure, weight 430, quieter kicker |
| 4 | Paper fiber near-invisible | Med–High | **Fixed (P2)** — dual-layer fiber + soft edge/sheen; warm/cool/dark tints; ink contrast QA |
| 5 | Book mode = viewport snaps, not composed page | Med | **Fixed (P3 single-page)** — folio gutters, quiet heading/progress; **spread deferred** |
| 6 | Chrome glass (`backdrop-filter` on `.reader-top`) | Med | **Partial (P3 Book)** — solid paper fill in paginated; Scroll still glass |
| 7 | No auto-scroll product surface | Med | **Fixed (P4)** — Scroll-first start/stop/speed; pause on interaction |

## Smoke (manual)

- Cold open: no Georgia→Serif flash; Network has no `fonts.googleapis.com`.
- Aa → Classic / Print: indent + tight para rhythm; Modern still article-like.
- Clear `localStorage.libris.readingTypography` → lands Classic; set Modern → survives reload.
- Selection toolbar, footnotes, AI popover, Book/Scroll, progress unchanged.
- **P2 papers:** cream / warm paper / white / sepia / gray / dark / OLED — fiber feel-before-notice; no dirty parchment; glyphs sharp (no filter on article).
- **P2 × profiles:** Classic + Print + Modern on cream + dark at least — volume without readability drop.
- **P3 Book:** paginated gutters read as opened page (not clipped scroll); title quieter than web hero; % chrome muted; Scroll stream padding/behavior unchanged; no dual-page UI.
- **P4 Motion:** Aa or ··· → Auto-scroll Start (or ⌘⇧A); runs in Scroll; Book Start switches to Scroll; Space pause/resume; `[` `]` speed; wheel/selection/AI pause; progress + chapter stream continue; Esc stops; reduced-motion keeps idle.

## Not done / optional polish (post-P5)

- Full 3 papers × 3 profiles × 100/125/150% screenshot matrix (P0 full — deferred; **not** a renderer trigger).
- Two-page Book spread (deferred — see P3 research in plan; DOM + progress first if ever).
- Scroll-mode chrome glass removal (optional; Book already solid fill).

## P5 gate (2026-09-18)

**VERDICT: stay WebView** — custom renderer track closed for this horizon.

- No measured CSS-exhausted glyph/raster defect after P0–P4; remaining items are chrome / deferred spread / optional matrix.
- Spike **not** authorized; no prototype. See `RENDERER_RESEARCH.md` P5 decision note.
- ICE craft plan **P0–P5 complete**. Further Reader work = CSS/DOM polish or `ROADMAP` Phase 6 — not a new text engine.
