# Reader rendering audit — Libris AI

**Scope:** `apps/desktop` Reader only (DOM + CSS + fonts + prefs).  
**Date:** 2026-09-11  
**Constraint:** Existing craft product — diagnose what makes reading feel like a webpage, not invent a custom renderer.

---

## Verdict (before changes)

The Reader is a carefully staged **web article surface**: continuous HTML paragraphs, Google webfonts, flat solid paper fills, rem-based column max-width, and blog-style paragraph spacing (gap, no indent). Stage 4 quieted chrome and added width/line-height chips, but the **body still reads as a webpage column**, not a typeset book page.

---

## 1. DOM / structure

| Factor | Current | Webpage feel |
|--------|---------|--------------|
| Content host | Single `<article class="reader-article">` with `<p class="paragraph">` stream | Classic blog/article DOM |
| Chapter chrome | UI kicker (uppercase + letter-spacing) + centered `<h2>` + optional Illustrate CTA | App/web header, not book folio |
| Book mode | `data-reader-flow="paginated"` — still one column; wheel snaps by `clientHeight` | “Pages” are scrollport slices, not spreads |
| Scroll mode | Continuous chapter stream + auto load-more | Correct for Scroll; webpage-like by design |
| Selection / AI / footnotes | Absolute overlays in reader body | Fine; not the page feel problem |
| Progress model | Paragraph + scrollFrac persistence | Safe; any two-page layout would risk this |

**Two-page spread:** Not present. Implementing it would split measure, change page-turn math, and threaten progress restore. **Defer** — polish single-page Book gutters instead.

---

## 2. Fonts / loading

| Factor | Current | Webpage feel |
|--------|---------|--------------|
| Stack | `--font-reading: "Source Serif 4", Iowan, Palatino, Georgia` | Good bookish face |
| Load | Google Fonts CSS from `index.html` (`display=swap`) | FOUT / web app signature |
| Weights loaded | 400 / 600 / 700 (no 500 optical mid) | Heading jumps to 600 feel “UI bold” |
| UI vs reading | DM Sans for kicker / chrome; Source Serif for body | Mixed systems — intentional, but kicker is web-nav like |
| Optical sizing | Source Serif opsz axis available via Google CSS | Not tuned per profile |
| Smoothing | Body: `-webkit-font-smoothing: antialiased` (ui package) | Screen-soft; e-ink profiles may want greyscale differently later |

---

## 3. CSS typography

| Factor | Current | Webpage feel |
|--------|---------|--------------|
| Base size | `clamp(1.12rem, 1.45vw, 1.26rem)` + inline `fontScale` em | Fluid web type |
| Line-height | tight 1.5 / comfort 1.72 / loose 1.9 | Reasonable; not profile-aware |
| Letter-spacing | `0.005em` fixed on article | Slight UI tracking |
| Paragraph rhythm | `margin-bottom: --reader-para-gap` only; **no first-line indent** | Blog / Medium pattern |
| Indent + spacing | Gap only → both never compete, but never book-indent either | Missing print rhythm |
| Headings | Centered, weight 600, negative tracking, large bottom margin | Editorial web hero title |
| Measure | narrow 26 / medium 36 / wide 44 / **full = 100%** | Full + large monitors = newspaper webpage |
| Large-screen margins | Body pad `clamp(1rem, 4vw, 2rem)` sides | Thin side fields vs book gutter |
| `text-rendering` | Inherited optimizeLegibility from body | OK |
| Hyphenation / hanging punctuation | None | Web default |
| Transforms / zoom | No reader zoom transform; font scale only | Good (no fake GPU soft) |
| Filters / blur on text | None on article | Good |
| Chrome blur | `backdrop-filter: blur(10px)` on top bar | Soft glass UI — not text, but still “app web” |

---

## 4. Color / paper

| Factor | Current | Webpage feel |
|--------|---------|--------------|
| Tokens | `packages/ui` `[data-reader-paper]` → `--reader-bg` / `--reader-fg` | Solid fills only |
| White | `#ffffff` + `#1a1814` | Pure white = browser default page |
| OLED | `#000000` + light fg | Pure black OLED punch, harsh for long read |
| Warm / gray / sepia / dark | Flat hex, no texture | Clean but digital |
| Cream | **Missing** | DESIGN_SYSTEM lists warm paper family; cream gap |
| Soft ink | Near-black `#1a1814` on light papers | High contrast “screen black” |
| Texture | None | Flat LCD slab |

---

## 5. Width / margins / scroll / chrome

| Factor | Current | Notes |
|--------|---------|-------|
| Persistence | `libris.readerWidth`, `libris.lineHeight`, `libris.readerPaper`, `libris.readerFlow` | Compatible; **no typography profile key yet** |
| Book mode body | Same padding as Scroll; scrollbar hidden | Feels like clipped scroll, not a page |
| Scroll mode | Continuous; Stage 4 stream loading | Must not regress |
| Immersive chrome | Opacity hide + hover/peek | Quiet chrome OK |
| Aa menu | Size, line-height, flow, width, papers | No reading **profile** |

---

## 6. Stage 4 craft (baseline to preserve)

From `UI_UPGRADE_PLAN.md` Stage 4:

- Quiet top chrome (tools under menu)
- Width + line-height chips
- Chapter heading rhythm (already improved once)
- Compact selection toolbar
- Immersive peek

**Do not regress** continuous Scroll stream or progress/footnote/AI wiring.

---

## 7. Highest-impact safe levers (implementation order)

1. **ReadingTypographyProfile** (Modern / Print / Classic + E-Ink / Night) → CSS vars on `.reader`
2. **Paper engine:** soften pure #000/#FFF; add Cream; nearly invisible paper texture (no stains, no text blur)
3. **Measure + gutters** on large screens; tame Full width
4. **Paragraph rhythm:** indent **or** spacing per profile (not both excessive)
5. **Book mode:** single-page gutter/margin polish only (no two-page)
6. Wire profile into Aa + `localStorage` + EN/RU labels

---

## 8. Explicit non-goals (this pass)

- Custom / native / GPU / Canvas / WebGL renderer
- DB migrations, Book Model, parser changes
- CSS blur / opacity / text-shadow soft-focus on glyphs
- Roadmap expansion beyond Reader craft
