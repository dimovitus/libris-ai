# Renderer research — Libris AI Reader

**Date:** 2026-09-11 (P5 decision recorded 2026-09-18)  
**Status:** Research only — **no prototype, no custom renderer started**.  
**P5 gate (2026-09-18):** **CLOSED — stay WebView.** Custom / Skia / Canvas / Godot renderer track **closed for this horizon**. See decision note below + `ICE_CLASS_READER_PLAN.md`.  
**Inputs:** `READER_RENDERING_AUDIT.md`, `READER_RENDERING_REPORT.md` (deferred: two-page + renderer research).  
**Constraint:** Explicit STOP — do not replace WebView craft without approval + requirements gate.  
**Execution plan:** WebView craft + P5 gate sequencing live in `ICE_CLASS_READER_PLAN.md` (P5 fired: stay; do not start a renderer).

---

## Question

Would a dedicated reader renderer (native / Skia / Canvas / WebGL / custom layout engine) **materially** improve text rasterization, glyph positioning, scrolling, page composition, or GPU composition vs today’s Tauri + WebView2/Chromium DOM reader?

---

## Current stack (baseline)

| Layer | Reality |
|-------|---------|
| Shell | Tauri 2 desktop (`apps/desktop/src-tauri`) |
| Content UI | React + CSS in WebView |
| Windows | **WebView2** → Edge/Chromium (Blink + HarfBuzz + Skia) |
| macOS / iOS (future Tauri) | **WKWebView** (WebKit) |
| Android (future Tauri) | **System WebView** (Chromium-family) |
| Reader surface | Continuous HTML `<article>` / `<p>`; Book mode = scrollport page-snaps |
| Moat wiring | Selection, highlights, footnotes, AI overlays, progress (`scrollFrac` + paragraph id) all assume **DOM ranges + layout** |

The product already sits on a **production browser text stack**, not a naive “draw strings in a canvas” path.

---

## Chromium / WebView2 text pipeline (do not assume native wins)

### What WebView2 already does

1. **Shaping:** HarfBuzz (complex scripts, kerning, ligatures, OpenType features).
2. **Fonts on Windows:** DirectWrite for **discovery / metrics** integration; Skia for much of **glyph mask rasterization** and compositing.
3. **Layout:** Blink CSS / inline layout (measure, wrap, indent, hyphenation, bidirectional).
4. **Compositing:** GPU layers, scroll, `will-change`, transforms — same machinery as Edge/Chrome.
5. **Recent quality work (2024–2025):** Chromium/Edge raised Windows **text contrast / gamma** (ClearType tuner awareness + better defaults). WebView2 inherits Edge Chromium updates over time. A custom engine would need to **re-solve** contrast/gamma per OS, or look worse than stock WebView2.

### Implication

A “native DirectWrite TextLayout only” prototype may look closer to WinUI chrome on one machine, but:

- It is **not automatically sharper** than modern Chromium/Skia after contrast work.
- It is **not cross-platform**; Android/iOS would need FreeType/Core Text twins.
- It does **not** give EPUB/CSS fidelity, selection, or accessibility for free.

**Verdict on rasterization:** Replacing WebView to chase glyph pixels is **unlikely to be the highest-leverage Libris win** in 2026. Perceived “webpage feel” in the audit was driven by **layout/typography/paper/chrome**, not missing ClearType.

---

## Dimension-by-dimension

| Dimension | WebView today | Custom renderer claim | Material gain? |
|-----------|---------------|----------------------|----------------|
| **Text rasterization** | Skia + platform font mgr; improving ClearType parity | Hand-tuned DW/CoreText/FreeType | **Low–uncertain** on Windows; high build cost; platform forks |
| **Glyph positioning** | HarfBuzz + CSS; optical sizing via variable fonts | Custom shaping / justification | **Low** unless shipping advanced micro-typography (optical margin, multi-column river control) that CSS still can’t do well |
| **Scrolling** | Native scrollport + compositor; Stage 4 stream | Custom momentum / paging | **Low** for Scroll; Book snaps already JS-on-scrollport |
| **Page composition** | One column; Book = viewport slices | True pages / spreads / widows | **Medium–high for product feel** — but this is **layout policy**, not GPU; can be attempted in DOM first (high risk to progress) |
| **GPU composition** | Already GPU-composited HTML | Canvas/WebGL full-scene | **Negative or neutral** for long text: canvas text often *worse* (no subpixel in many paths, blurry on zoom, costly invalidate) |
| **Selection / AI / notes** | `Range`, highlights, overlays | Rebuild hit-testing + caret | **Large regression risk** |
| **A11y / TTS / find** | Platform + DOM | Reimplement | **Large cost** |

Canvas/WebGL as the **primary** reading surface is a common false upgrade: you lose crisp OS text paths, selection, and accessibility unless you rebuild a browser.

---

## Architecture options (cross-platform)

### A. Stay WebView craft (recommended default)

One React reader, CSS profiles, paper engine, progressive layout polish.

| Pros | Cons |
|------|------|
| One codebase Win / future Android / iOS via Tauri webviews | Book spreads / advanced pagination still hard |
| Keeps selection, AI, footnotes, progress | Glyph feel bounded by each OS webview |
| Matches current Phase 6 / Reader investment | “App web” chrome must be designed away in CSS |

**Cross-platform note:** Expect **small** visual deltas (ClearType vs Core Text greyscale vs Android). Profiles + paper should absorb most of that; do not fork renderers per OS unless measured.

### B. Hybrid: WebView body + native chrome only

Native title bar / system menus; reading pane remains WebView.

| Pros | Cons |
|------|------|
| Slightly less “browser chrome” | Does not fix body typography |
| Low risk | Not a renderer project |

Useful polish later; **orthogonal** to dedicated text engine.

### C. DOM pagination / two-page **inside** WebView

CSS columns, dual articles, or measured page boxes still in HTML.

| Pros | Cons |
|------|------|
| Same text stack quality | Progress, wheel snaps, stream load-more, highlights all need redesign |
| No second rasterizer | Audit/report already marked **high risk** |

**Still not a custom renderer** — and still deferred until a progress model redesign.

### D. Dedicated layout engine (Skia / rusttype / cosmic-text / etc.) behind a canvas or native view

| Pros | Cons |
|------|------|
| Full control of pages, widows, spreads | Multi-year surface area |
| Deterministic page breaks | Must reimplement selection, a11y, find, footnotes, AI anchors |
| Possible shared core Win/Android/iOS | Must beat Chromium quality *and* retain moat features |

Only justified if Libris’s **differentiator** becomes “typesetting engine,” not Read→Understand→Create.

### E. Per-OS native readers (WinUI / SwiftUI / Compose)

Highest fidelity to each OS book app; **triple** cost; breaks shared Book Model UI velocity. Misaligned with Tauri + TS maintainability rule unless platform revenue demands it.

---

## What would actually move ICE-class feel (without new renderer)

Ranked against audit/report evidence:

1. Continue **typography profiles + paper + measure** (shipped).
2. **Local fonts** (kill Google `display=swap` FOUT) + opsz tuning per profile.
3. **Hyphenation / print rhythm** (CSS; profile-scoped).
4. Quiet chrome (optional drop of reader `backdrop-filter`).
5. Live visual QA matrix (paper × profile × DPI).
6. Only then: **DOM pagination research** with a new progress contract.
7. Custom rasterizer — last, gated.

---

## Requirements gate (before any replace / prototype)

Do **not** start a custom renderer (including a “spike” that ships in-tree) until **all** of the following are true and written down with owner approval:

1. **Problem statement:** Named, reproducible defects (screenshots @ 100%/125%/150% DPI) that CSS/font hosting **cannot** fix — not vague “feels webby.”
2. **Hypothesis:** Which pipeline stage fails (raster vs layout vs scroll vs compositing) with a falsifiable test.
3. **A/B protocol:** Side-by-side WebView vs candidate on the **same** face/size/contrast; preference + readability task, n ≥ small internal panel.
4. **Feature parity matrix:** Selection, highlight persistence, footnotes, AI toolbar, TTS, search jump, scroll + Book progress restore, immersive chrome — each must have a design, not a TODO.
5. **Progress model:** New page-id / offset contract (two-page / true pages) reviewed against DB + sync (Phase 6G).
6. **Cross-platform plan:** Windows + Android + iOS strategy (shared engine vs accept WebView forever on mobile).
7. **Cost ceiling:** Time-box (e.g. ≤ 1–2 week **throwaway** spike outside product path) with kill criteria; no silent expansion into Studio/Visual.
8. **STOP rule:** If spike does not beat WebView on raster **and** stay within 2× maintenance of DOM for selection/progress → **abandon**.

Until then: **stay on WebView craft.**

---

## Recommendation

| Decision | Detail |
|----------|--------|
| **Now** | **Stay WebView2/Chromium (Tauri webview).** Continue Reader craft (fonts, hyphenation, paper, chrome). |
| **Not now** | No Canvas/Skia/native text prototype in product tree. |
| **Later (optional)** | If Book **spreads** become a paid retention bet: first design **DOM pagination + new progress**, not a new rasterizer. Only if DOM pagination is proven insufficient, approve a **time-boxed research prototype** under the gate above. |
| **Two-page** | Remains **high-risk / deferred** (report): progress + wheel + stream coupling. |

**One-liner:** Libris’s reading quality gap is mostly **composition and craft**, not missing a proprietary GPU text engine; Chromium already *is* a high-end text + GPU compositor.

---

## P5 decision note (2026-09-18)

**VERDICT: stay WebView — close custom renderer track for this horizon.**

After P0–P4 ICE craft (`ICE_CLASS_READER_PLAN.md`), gate criteria for a spike were **not** met:

- No named, screenshot-backed raster/AA/compositor defect that CSS/font hosting cannot address.
- Remaining residue (Scroll chrome glass, optional DPI matrix, deferred two-page) is **layout/chrome/progress**, not “missing ClearType.”
- Selection / AI / highlights / progress still require DOM; Canvas/WebGL primary text would regress the moat.
- Godot / dedicated Skia / cosmic-text / per-OS native readers remain **out of scope**.

**Spike:** not authorized. Reopen only under the Requirements gate above with owner approval. Until then: WebView craft only; no prototype in-tree.

---

## Explicit non-goals (this document)

- No renderer prototype or dependency added.
- No ROADMAP / Studio / Visual / Phase 6 expansion.
- No change to Book Model persistence contracts.

---

## Related craft this session (optional safe deferred)

See report deferred list. Safest CSS craft (if shipped alongside this research): **hyphenation for Print/Classic** + `lang` on the reading article for dictionary selection — does not touch progress, stream, or AI.
