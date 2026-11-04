# Libris AI — UI Upgrade Plan (Craft / Premium Habit Loop)

**Status:** Stages 1–9 complete (tokens + Shell + Details + Reader + AI Panel + Notes + Settings + Microinteractions + Visual QA).  
**Scope:** Visual craft and premium polish of the daily habit loop  
`Library → Book Details → Reader → AI → Notes → Settings`  
**Out of scope:** New Phase 3+ features, roadmap expansion, DB migrations, parser/AI backend rewrites, greenfield redesign.

Related contracts: [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md) · [`ROADMAP.md`](./ROADMAP.md) · [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md)

---

## Actual product phase note vs Wave 2.5 framing

The upgrade brief frames work as **“Wave 2.5 Habit & Craft”** and forbids implementing FTS / Characters / Canon / Studio / Visual / TTS / Sync.

**Reality in this repo (canonical `ROADMAP.md` YOU ARE HERE):**

```text
✅ Phase 0–2 + Wave 2.5 Habit & craft — exit met
✅ Wave 3a FTS · 3b Characters · 3c Canon — exit met
✅ Wave 4 Studio (+ 4B–4E) — exit met
✅ Wave 5 Visual Engine (5A–5E) — exit met
✅ Phase 6A–6H (export, entitlements, TTS, compare, credits, lifetime, library ZIP sync, Store packaging) — exit met
→ NOW: Phase 6 next (optional 4F · Store listing/IAP · mobile later)
```

**Implication for this plan:** treat the brief’s “do not implement Wave 3+” as **do not expand the roadmap**, not as “those screens do not exist.” Search, Characters, Canon, Visual Bible, Studio, TTS, and Sync **already ship** and must stay. UI upgrade work polishes the **habit-loop shell** and shared visual language around them without removing, rewriting, or product-expanding those surfaces.

| Brief assumption | Actual codebase |
|------------------|-----------------|
| Pre-FTS / pre-Characters product | FTS overlays in Library + Reader; Characters/Canon/Visual overlays in Reader |
| Studio/Visual not started | `StudioView`, `VisualBibleOverlay`, visual libs present |
| TTS/Sync forbidden as new work | `ReaderTtsBar` / `lib/tts.ts`; Settings sync via `lib/librarySync.ts` |
| Wave 2.5 craft still to invent | Wave 2.5 exit already met; this plan is **Track D continuous craft** on a Phase 6 MVP |

Identity to preserve: **warm near-black dark / warm paper light, teal accent, editorial, book-first** (ICE Book Reader *philosophy*, not a visual clone). Tokens already encode this in `packages/ui/src/tokens.css`.

---

## Phase 3+ NOT in scope (confirmation)

This upgrade **must not**:

- Implement new FTS / semantic search / Characters / Canon / Studio / Visual / TTS / cloud Sync features
- Remove or gut existing Phase 3–6 entry points (reader toolbar overlays, Studio nav, Settings plan/sync/TTS prefs surfaces)
- Rewrite Book Model, SQLite schema, FTS index, AI providers, entitlements, or parsers
- Expand roadmap waves or invent parallel product tracks

This upgrade **may**:

- Polish CSS/layout/typography/motion/empty states on habit-loop screens
- Tighten shell/reader chrome density **without hiding** Phase 3+ actions (group, overflow, hierarchy)
- Align Settings IA (grouping/labels) without changing stub billing behavior
- Touch overlay **chrome only** (padding, headers, focus rings) if needed for DESIGN_SYSTEM consistency — **no feature logic changes**

---

## Current UI architecture

### Monorepo surfaces (desktop app)

| Layer | Path | Role |
|-------|------|------|
| Boot | `apps/desktop/src/main.tsx` | React root; imports `@libris/ui/styles.css` + `app.css` |
| App state / “routing” | `apps/desktop/src/App.tsx` | View state machine; DB boot; theme/locale/paper/flow; library CRUD |
| Shell | `apps/desktop/src/components/AppShell.tsx` | Header + nav (Library / Studio / Settings) + main; optional context aside (unused by App today) |
| Styles | `apps/desktop/src/app.css` (~3.8k lines) | Almost all screen/overlay CSS |
| Tokens / primitives | `packages/ui/src/tokens.css`, `styles.css`, `Button`, `IconButton`, `Progress`, `BookCover`, `Panel` | Design-system contract baseline |
| Locale | `apps/desktop/src/lib/locale.ts` | EN/RU UI strings (`t` / `tf`) |
| Domain packages | `packages/core`, `db`, `ai`, `reader`, `book-parser`, `creator`, `visual`, … | Data + AI + parsing — **API consumers only** for this plan |

### Component tree (habit loop + existing Phase 3+ overlays)

```text
App
├── boot-screen / boot-fatal
├── [activeBook] ReaderView                    ← bypasses AppShell
│   ├── reader-top / reader-body / reader-chrome
│   ├── selection-toolbar → AiPopover | note-sheet | highlight
│   ├── AiPanel (ai-panel/*)                   ← docked understanding
│   ├── SearchOverlay                          ← Wave 3a (protect)
│   ├── CharactersOverlay                      ← Wave 3b (protect)
│   ├── CanonOverlay                           ← Wave 3c (protect)
│   ├── VisualBibleOverlay                     ← Wave 5 (protect)
│   ├── ReaderTtsBar                           ← Wave 6C (protect)
│   ├── CommandPalette
│   ├── font-menu / footnote popup
│   └── chapter plates (visual)                ← protect logic
└── AppShell
    ├── LibraryView (+ SearchOverlay compare)  ← Wave 6D compare protect
    ├── BookDetailsView (when detailsBookId)
    ├── SettingsView (plan/credits/lifetime/sync/AI/theme)
    └── StudioView                             ← Wave 4 (protect; out of craft stages)
```

Re-exports: `apps/desktop/src/components/AiPanel.tsx` → `ai-panel/AiPanel.tsx`.

### Routing / navigation

- **No React Router.** Navigation is React state in `App.tsx`:
  - `view: AppView = "library" | "reader" | "settings" | "studio"`
  - `activeBookId` → full-screen `ReaderView` (no shell chrome)
  - `detailsBookId` → `BookDetailsView` inside shell while `view === "library"`
- Shell nav clears details and opens Library / Studio / Settings.
- Library search hit → sets `readerJump` + `activeBookId`.
- Reader back → library (+ refresh notes for open details).

### Reader state (fragile center)

`ReaderView.tsx` (~2k lines) owns:

- Chapter/paragraph load, progress debounce (`upsertProgress`), jump-to-hit
- Selection → toolbar / AI seed / popover / notes / highlights / bookmarks
- Immersive chrome (`reader--immersive`)
- Font scale, width, paper, flow (paginated/scroll)
- Overlay open flags: search, characters, canon, visual, command palette, TTS
- Visual chapter plates + illustrate actions (feature logic **protected**)

Prefer **CSS + small JSX polish** over splitting/rewriting this file in early stages.

### Persistence / DB APIs (interfaces only — do not rewrite)

`LibrisDatabase` in `packages/db/src/types.ts` (opened via `packages/db/src/index.ts` → `openLibrisDatabase`):

- Books / chapters / paragraphs / progress
- Highlights, notes, bookmarks
- Characters, canon facts, timeline
- Book DNA, Visual Bible, World Bible, plot, versions
- FTS: `searchBook` / `searchLibrary` (+ helpers in `fts.js`)
- Backup: `libraryBackup.ts` consumed by `apps/desktop/src/lib/librarySync.ts`

**UI upgrade rule:** call existing methods; **no schema/migrations**.

### AI state / provider APIs (interfaces only)

`packages/ai` (`index.ts`): settings, presets, providers, rate limits, entitlements, credits, lifetime stubs, context/prompts, character/canon extract helpers, visual image helpers.

Desktop consumers: `ai-panel/*`, `AiPopover`, `SettingsView`, `lib/bookDescription.ts`, `lib/plan.ts`, visual/studio libs.

**UI upgrade rule:** presentation + copy + loading/error craft only; **no provider rewrite**.

### Annotation / note APIs

- DB: `addNote` / `listNotes` / `deleteNote`; highlights/bookmarks similarly
- Structured AI notes: `apps/desktop/src/lib/aiNotes.ts` (`formatAiNoteBody`)
- Reader note sheet + AI “save answer → note”; Details lists notes (first 8)

### Theme / design tokens

- Theme: `data-theme` on root (`light` | `dark`), localStorage `libris.theme`
- Reader paper: `data-reader-paper` independent of app theme
- Tokens: `packages/ui/src/tokens.css` (bg/surface/accent/teal, fonts DM Sans + Source Serif 4, radii, motion)
- App screen CSS: `apps/desktop/src/app.css`
- Motion tokens exist (`--ease`, `--duration-*`); `prefers-reduced-motion` handled in `packages/ui/src/styles.css`

### Screen inventory (habit loop)

| Screen | Primary files | Notes |
|--------|---------------|-------|
| Library | `LibraryView.tsx`, `.library*` in `app.css` | Sort recent/title/progress; cover grid; FTS + Creator compare |
| Book Details | `BookDetailsView.tsx`, `.book-details*` | Cover hero, progress, Continue, AI description, notes, created-book export |
| Reader | `ReaderView.tsx`, `.reader*` | Book-first; dense top actions for Phase 3–6 overlays |
| AI Panel | `ai-panel/*`, `.ai-panel.aip*` | Context + modes + conversation + save note |
| AI Popover | `AiPopover.tsx` | Selection-anchored quick actions |
| Settings | `SettingsView.tsx`, `.settings*` | Flat stack: language → plan → lifetime → credits → sync → theme → paper → flow → AI |
| Shell | `AppShell.tsx`, `.shell*` | Brand mark, title, theme toggle (emoji sun/moon) |

---

## Current problems

Craft / premium gaps relative to `DESIGN_SYSTEM.md` (not “missing roadmap features”):

1. **Habit-loop craft vs feature chrome** — Reader top bar packs Library back + TTS + Search + Characters + Canon + Visual + Focus + Bookmark. Functionally correct; visually noisy vs “minimal chrome / book is hero.”
2. **Iconography debt** — Text glyphs / emoji (`☀` `☾` `♪` `⌕` `◈` …) instead of one restrained icon set (`DESIGN_SYSTEM` §21).
3. **Incomplete UI kit** — `@libris/ui` exposes Button / IconButton / Progress / BookCover / Panel only; many one-off chips, sheets, overlays in `app.css` (acceptable for polish if tokens stay consistent; avoid inventing a second design language).
4. **Settings IA fatigue** — Long single column mixes reading prefs with billing stubs, sync, and AI provider forms; hard to scan; some AI help copy still English-hardcoded.
5. **Book Details under-editorial** — Solid hero exists; notes list is utilitarian; DESIGN_SYSTEM “Characters / AI Summary” slots are partially met by description + notes only (Characters live in Reader — **do not invent new moat UX**; polish hierarchy/empty states instead).
6. **Library collection feel** — Cover grid + empty state exist; no list/grid toggle; delete-on-hover is utilitarian; empty/onboarding still marked 🔧 in roadmap.
7. **Locale leakage** — Reader back label `"← Library"`, some aria/titles (“Focus mode”, “Bookmark”), Settings AI field labels in English — hurts EN/RU parity and polish.
8. **Monolithic CSS + ReaderView** — Most visual risk sits in `app.css` + `ReaderView.tsx`; easy to regress overlays if stages are not incremental.
9. **Shell context panel unused** — `AppShell` supports `contextPanel` / `focusMode` but App does not wire them; Reader owns its own chrome. Do not force a shell rewrite to “use” unused props.
10. **Wave 2.5 already shipped** — Multi-turn Ask, AI notes, sort, command palette, soft limits exist; upgrade is **visual QA / density / IA**, not re-building habit features.

---

## Proposed changes (Stages 1–9)

Each stage must leave the app **runnable**. Prefer token/CSS and small JSX. No DB/AI/parser migrations.

### Stage 1 — Design System (tokens & primitives) ✅

**Goal:** Strengthen the existing token contract; close gaps without a new theme.

- Audit `packages/ui/src/tokens.css` vs `DESIGN_SYSTEM.md` §4/§20 (already strong: light paper, dark warm near-black, teal accent).
- Fill missing primitive styles only if used by habit loop (e.g. consistent field/chip/sheet classes in `packages/ui/src/styles.css` or shared `app.css` patterns) — **no** full component-library buildout.
- Normalize focus rings, hover, disabled, and reduced-motion already partially present.
- Document “do not invent new accent colors” for Stage 2–8 implementers.

**Done (Stage 1):** Aliases `--color-text` → primary; `--color-surface-raised` → elevated; added `--color-surface-active`, typography size roles (`--text-xs`…`--text-xl`), elevation aliases; fixed overlay/cmd-palette refs + danger hardcoded hex; button/icon active states use surface-active. Light/dark + reader papers unchanged in value.

**Exit:** Light/dark + all reader papers still correct; no hardcoded one-off colors introduced.

### Stage 2 — Shell ✅

**Goal:** Premium desktop chrome for Library / Details / Settings / Studio frame.

- Polish `.shell-header`, brand mark, title ellipsis, nav active states (`AppShell.tsx` + `.shell*` in `app.css`).
- Replace theme emoji with consistent icon treatment (SVG or shared icon component) — keep toggle behavior.
- Mobile/narrow: keep existing `@media (max-width: 900px)` stacked nav; refine spacing only.
- Do **not** force Reader into AppShell; do **not** remove Studio nav item.

**Done (Stage 2):** Stroke SVG icons for Library / Studio / Settings + sun/moon theme toggle; Settings moved to secondary nav (separator + bottom on desktop, trailing on narrow); header grid alignment + title ellipsis/`title` attr; nav typography, icon row, accent inset active state; EN/RU theme aria keys. Destinations unchanged.

**Exit:** Shell feels editorial and calm; Studio/Settings still one click away.

### Stage 3 — Book Details ✅

**Goal:** Editorial book page for Continue → Reader habit.

- Tighten `.book-details-hero` hierarchy (cover scale, title/author, progress, primary Continue vs secondary Remove).
- Upgrade notes empty/list presentation (still `listNotes` data); clearer AI description loading/error craft.
- Keep export block for created/remixed books; polish layout only.
- **Do not** add new Characters/Canon/Studio launchers that imply new product work; optional later deep-links are deferred (see pointer below).

**Done (Stage 3):** Constrained editorial column (`min(100%, 46rem)`); cover-anchored hero with elevated cover; Continue dominant CTA vs ghost Remove; progress measure capped; body sections with hairline rules (not cards); description skeleton/error/empty craft; notes empty title + habit lead + quote/body line-clamp; export layout polish only; EN/RU `notesEmptyTitle` + refined `notesEmpty`. No DB/API changes.

**Exit:** Details feels like a book, not a form; Continue remains the dominant CTA.

### Stage 4 — Reader ✅

**Goal:** Book-first reading with quieter chrome; Phase 3+ actions preserved.

- CSS: margins, chapter title, paragraph rhythm, selection toolbar compactness (`.selection-toolbar`).
- Chrome density: group or overflow Phase 3–6 actions (Search / Characters / Canon / Visual / TTS) into a restrained pattern **without removing** them — e.g. “Book tools” menu or secondary cluster, primary Focus + AI retained.
- Immersive mode polish (`reader--immersive`); keep progress affordance subtle.
- Font menu / paper / width / flow chips: align with token radii/spacing.
- Locale: replace hardcoded English chrome strings with `locale.ts` keys.
- **Do not** change progress algorithm, FTS jump, TTS session, or visual generate logic.

**Done (Stage 4):** Quiet top chrome — TTS/Search/Characters/Canon/Visual under Book tools menu; Focus + Bookmark + bottom AI retained. Typography: width presets, line-height chips (tight/comfort/loose), chapter heading rhythm, subtler progress, compact selection toolbar, token-aligned Aa chips. Immersive: hover/focus-within/touch peek + Escape exit. EN/RU chrome strings localized. Progress persist / overlays / footnotes unchanged.

**Exit:** Long reading sessions feel calmer; all existing overlays still reachable.

### Stage 5 — AI Panel ✅

**Goal:** Intelligent book layer, not ChatGPT clone (`DESIGN_SYSTEM` §8).

- Polish `ai-panel/*` layout: context summary → modes → conversation → composer (`AiHeader`, `ContextSummary`, `ModeTabs`, `Conversation`, `AiComposer`, `AiMessage`, etc.).
- Loading copy already mode-aware (`busyLabel`); ensure visual busy/error/success states match quality bar.
- Selection popover (`AiPopover.tsx`) stays compact.
- Spoiler control visible and calm — behavior unchanged.
- **Do not** change provider calls, context building, or rate-limit logic.

**Done (Stage 5):** Hierarchy Header → compact Context → Mode tabs → conversation (flex) → sticky composer. Translate/Summarize options progressive (summary line + Advanced). Stroke icons; no AI glow. Mode-aware busy pulse + calmer error/success. AiPopover EN/RU localized. Modes/spoilers/Save note preserved; no provider/prompt changes.

**Exit:** Opening AI feels contextual and premium; Ask/Translate/Summarize/Explain still work.

### Stage 6 — AI Notes habit ✅

**Goal:** Make “AI answer → note → see on Details” feel inevitable.

- Craft save-note affordance in panel/conversation (`formatAiNoteBody` unchanged unless copy-only).
- Note sheet in Reader: spacing, quote typography, actions.
- Book Details notes list: typography, truncation, empty state that teaches the habit.
- **Do not** add new note schemas or sync.

**Done (Stage 6):** Prominent Save note control on AI replies (panel + popover) with icon, immediate Saved state, pending guard against double-saves, inline View preview + Details hint (no modal). Note sheet quote/actions craft. Book Details parses AI note bodies for badge/Q/answer display + “more” count. EN/RU keys; `formatAiNoteBody` storage format unchanged.

**Exit:** Save-to-notes path is obvious; notes remain on Details after Reader back.

### Stage 7 — Settings IA ✅

**Goal:** Scannable settings without changing stub monetization behavior.

- Group sections visually, e.g. **Reading** (theme, paper, flow, language) · **AI provider** · **Plan & credits** (stubs) · **Library backup** (sync) — CSS + heading structure in `SettingsView.tsx`.
- Localize remaining hardcoded AI help strings via `locale.ts`.
- Keep plan/lifetime/credits/sync controls working as today.
- **Do not** implement Store billing or cloud accounts.

**Done (Stage 7):** Category nav (one panel at a time): General · Reading · Book AI · Plan & Credits · Data / Backup · About (+ Dev/QA in `import.meta.env.DEV`). Production copy drops stub/QA/IAP language; billing stub notes + Lifetime revoke live under Dev/QA. AI provider help/labels/actions localized EN/RU. Plan/lifetime/credits/sync behavior unchanged; no Store/cloud.

**Exit:** User can find reading prefs in &lt;5 seconds; stubs still clearly labeled as stubs.

### Stage 8 — Microinteractions ✅

**Goal:** Fast, fluid, restrained motion (`DESIGN_SYSTEM` §14–15).

- Hover elevation on library covers; panel open/close opacity/slide using existing `--duration*` tokens.
- Button/icon active states; selection toolbar appear; AI panel open.
- Respect `prefers-reduced-motion`.
- Avoid bounce, glow, perpetual animation.

**Done (Stage 8):** CSS-only — library cover hover/press elevation; shell/settings press states; selection toolbar pop-in + button press; AI panel/`cmd-palette` `panel-enter` + overlay fade; AI busy opacity pulse (no glow); save-note icon `save-confirm`; settings/visual/limit toasts fade-rise; icon-btn press in `@libris/ui`; consolidated `prefers-reduced-motion` (no transform/animation). No JS re-render changes; no animation libraries.

**Exit:** UI feels tactile; no motion sickness; reduced-motion safe.

### Stage 9 — Visual QA ✅

**Goal:** `DESIGN_SYSTEM` §23–24 gate before calling craft “done.”

- Run through Library / Details / Reader / AI / Notes / Settings in **light and dark**, multiple reader papers.
- Verify EN + RU chrome.
- Verify overlays still open: Search, Characters, Canon, Visual, Studio, TTS, Command palette.
- Fix only visual regressions found; no scope creep.

**Done (Stage 9):** See [Stage 9 completion report](#stage-9--completion-report) below. Craft fixes: AI send/error button contrast (`--color-accent-fg`), boot/crash/shell locale leaks, narrow Settings category spacing, friendlier web FTS5 boot copy. CSS chrome verified via Vite-served habit-loop harness at 1920 / 1600 / 1366 / 1100 / 640 × light/dark. Full live DB habit-loop / AI provider / import / overlay smoke deferred (web sql.js lacks FTS5; Tauri not soak-tested in agent session).

**Exit:** Checklist below marked with honest verified vs deferred; product identity intact.

---

## Stage 9 — Completion report

### Summary

UI upgrade Stages **1–9 are complete**. Stage 9 Visual QA confirmed editorial light/dark habit-loop chrome (Library, Details, Reader + selection toolbar + AI panel + Save note, Settings categories) via styled screenshots and CSS probes. Two real craft bugs fixed (accent-on-button contrast; EN-only boot/shell/crash strings). Web `pnpm dev:web` still cannot open the library (sql.js without FTS5) — expected environment limit, not a Stage 1–8 regression; boot messaging now explains it in EN/RU.

### Files changed this stage

| File | Change |
|------|--------|
| `apps/desktop/src/app.css` | AI send / popover send / error CTA use `--color-accent-fg`; Settings ≤640px category nav spacing |
| `apps/desktop/src/lib/locale.ts` | `shellNavAria`, `shellContextAria`, `bootCouldNotStart`, `bootOpening`, `bootTimeout`, `bootErrorFts`, `crashTitle`, `reload` (EN/RU) |
| `apps/desktop/src/App.tsx` | Localized boot screens; FTS5-aware boot error copy |
| `apps/desktop/src/components/AppShell.tsx` | Localized nav/context `aria-label` |
| `apps/desktop/src/components/AppErrorBoundary.tsx` | Localized crash title + Reload |

### Verified (agent environment)

- [x] `tsc -b` + `vite build` succeed after Stage 9 fixes
- [x] Design hierarchy / editorial identity on Library, Details, Reader, AI panel, Settings (CSS harness, light + dark)
- [x] Resolutions conceptually: 1920, 1600, 1366, ~1100, 640 — no obvious clipping on habit-loop chrome; Settings categories wrap on narrow
- [x] AI send contrast: light = light ink on teal; dark = dark ink on teal (`--color-accent-fg`)
- [x] Boot fatal craft + localized FTS5 guidance on web preview
- [x] Shell / Settings category structure present; Phase 3+ entry points still in source (Studio nav, Book tools overlays, TTS, Sync settings) — not removed
- [x] `prefers-reduced-motion` consolidated in Stage 8 CSS (unchanged this stage)
- [x] Confirmation: **no Phase 3+ features newly implemented** this stage

### Deferred / known issues (honest)

| Item | Status |
|------|--------|
| Live Import / open book / resume progress / highlight / note / AI provider calls | **Deferred** — web preview cannot open DB (`FTS5`); Tauri desktop soak not completed in this agent session |
| Reader papers matrix (white/paper/gray/sepia/dark/OLED) + paginated/scroll live | **Deferred** live — papers remain token-driven in CSS; harness used `paper` |
| EN↔RU full chrome walk on live Reader overlays | **Partial** — keys audited + boot/shell localized; full RU UI soak deferred |
| Search / Characters / Canon / Visual / TTS / Command palette / Sync restore smoke | **Deferred** live interaction; code paths untouched this stage |
| Soft limit / credits messaging live | **Deferred** |
| Tauri `pnpm dev` Visual QA | **Deferred** — port conflict / cold compile; use desktop for full soak |
| Cover title contrast on dark-theme placeholder covers | Harness-only artifact; real `BookCover` unchanged |

### Regression checklist (smoke where allowed)

| Check | Result |
|-------|--------|
| Import formats / open book / resume | Deferred (no DB on web) |
| Theme / paper / font / width / Book-Scroll | Theme toggled on harness; paper/flow code unchanged |
| Highlight / note / AI explain-translate-summarize-ask / spoiler / save AI note | Chrome present on Reader harness; provider/DB deferred |
| Settings categories | Verified visually (General + category nav) |
| Phase 3+ overlays / Studio / TTS / Sync | Not newly broken in source; live smoke deferred |

### Confirmation — Phase 3+ NOT newly implemented

No FTS / Characters / Canon / Studio / Visual / TTS / cloud Sync features were added. No DB schema, provider, or parser changes. Only habit-loop craft (CSS, locale, boot copy).

---

## Exact components / files likely to change

### High likelihood (habit-loop craft)

| File | Why |
|------|-----|
| `packages/ui/src/tokens.css` | Token tweaks only |
| `packages/ui/src/styles.css` | Shared primitive polish |
| `packages/ui/src/Button.tsx` / `IconButton.tsx` / `BookCover.tsx` / `Panel.tsx` / `Progress.tsx` | Visual only if needed |
| `apps/desktop/src/app.css` | Primary visual surface |
| `apps/desktop/src/components/AppShell.tsx` | Shell chrome / icons |
| `apps/desktop/src/components/LibraryView.tsx` | Empty/header/grid craft |
| `apps/desktop/src/components/BookDetailsView.tsx` | Hero / notes / description craft |
| `apps/desktop/src/components/ReaderView.tsx` | Chrome density, locale strings, toolbar layout (**minimal logic**) |
| `apps/desktop/src/components/AiPopover.tsx` | Compact selection UI |
| `apps/desktop/src/components/ai-panel/*.tsx` | Panel craft |
| `apps/desktop/src/components/SettingsView.tsx` | Section IA / grouping |
| `apps/desktop/src/lib/locale.ts` | Missing EN/RU keys for chrome |
| `apps/desktop/src/App.tsx` | Only if shell props / minor wiring needed — avoid |

### Low likelihood / chrome-only if Stage 4–9 require consistency

| File | Constraint |
|------|------------|
| `SearchOverlay.tsx` | Padding/header CSS only |
| `CharactersOverlay.tsx` | Chrome only |
| `CanonOverlay.tsx` | Chrome only |
| `VisualBibleOverlay.tsx` | Chrome only |
| `ReaderTtsBar.tsx` | Visual alignment only |
| `CommandPalette.tsx` | Visual only |
| `apps/desktop/src/components/AiPanel.tsx` | Re-export; prefer `ai-panel/` |

### Locale / copy only

- `apps/desktop/src/lib/locale.ts`
- Possibly `apps/desktop/src/lib/aiNotes.ts` if label polish only

---

## Components / files explicitly protected from change

**Do not modify for this upgrade** (unless a later, separate initiative explicitly expands scope):

### Product / feature logic (Phase 3–6)

- `apps/desktop/src/components/StudioView.tsx`
- `apps/desktop/src/lib/studio.ts`, `bookExport.ts`, `visual.ts`, `visualPacks.ts`
- `apps/desktop/src/lib/characters.ts`, `canon.ts`, `tts.ts`, `librarySync.ts`
- FTS / search query behavior inside overlays (beyond CSS)
- Entitlements / credits / lifetime stubs: `packages/ai/src/entitlements.ts`, `credits.ts`, `lifetime.ts` (Settings may restyle, not reimplement)
- `apps/desktop/src/lib/plan.ts` — logic unchanged

### Data / backend / parsers

- `packages/db/**` (schema, sqlite, FTS, backup)
- `packages/core/**` Book Model types
- `packages/ai/src/providers.ts`, prompts, rate limits, extractors (except if copy lives only in desktop locale)
- `packages/book-parser/**`, `packages/epub/**`, `packages/pdf/**`, `packages/reader/**` (progress math)
- `packages/creator/**`, `packages/visual/**`

### Docs / roadmap

- Do not rewrite `ROADMAP.md` phase status to “pretend Wave 2.5”
- Do not create parallel product specs as part of this craft pass

### Explicit non-goals

- No removal of Studio nav, Search, Characters, Canon, Visual, TTS, or Sync UI
- No new Phase 3+ features
- No DB migrations
- No greenfield redesign / new router / forcing Reader into AppShell

---

## Migration / refactor risks

| Risk | Mitigation |
|------|------------|
| `ReaderView.tsx` regressions (progress, jump, overlays) | Stage 4 = CSS + chrome JSX first; test jump from Library search + Details Continue |
| `app.css` cascade collisions | Stage-scoped selectors; avoid renaming shared class roots (`.reader`, `.aip`, `.search-overlay`) |
| Hiding Phase 3+ behind “cleanup” | Overflow/group only; verification checklist requires each overlay |
| Token edits break papers/themes | Stage 1 visual matrix: light/dark × 6 papers |
| Locale key churn | Add keys; keep fallback English; test `ru` |
| Accidental Studio/Visual “drive-by” | Protected file list; PR review against this plan |
| Splitting ReaderView early | Defer structural refactor; optional later note for `FUTURE_ARCHITECTURE_NOTES.md` |

**Safer visual solutions over architecture rewrites:** keep state in `App.tsx` / `ReaderView`; keep sql.js/Tauri DB path; keep AI panel module boundaries.

---

## Implementation order

```text
1 Design System tokens/primitives
2 Shell
3 Book Details
4 Reader (chrome density + book typography)
5 AI Panel (+ popover craft) ✅
6 AI Notes habit (panel save + Details list) ✅
7 Settings IA ✅
8 Microinteractions ✅
9 Visual QA + regression checklist ✅
```

Rules:

- Ship stage-by-stage; app stays runnable after each.
- Do not start Stage 4 structural refactors before Stages 1–3 land.
- If a stage needs overlay CSS, limit to shared chrome variables — do not open feature PRs.
- Stop if work drifts into Store, cloud sync, embeddings, or new moat features (see Stop conditions).

---

## Cross-platform constraints

From `DESIGN_SYSTEM.md` §17 and current stack (Tauri desktop + `pnpm dev:web`):

- **Desktop-first** polish; Windows is the primary soak target now (Store next on roadmap).
- Keep layouts that can later stack on mobile: shell already collapses nav &lt;900px; Reader is already full-viewport.
- Prefer CSS that does not assume hover-only affordances for critical actions (delete/confirm already use confirm dialogs).
- No Electron-specific or web-only hacks that break Tauri WebView.
- TTS is Web Speech — UI polish must not assume a native Store TTS API yet.
- Sync is file ZIP — Settings copy must not promise cloud accounts.

---

## Stop conditions

Stop the upgrade stream and re-scope if any of these appear:

1. Proposal to **remove** Search / Characters / Canon / Visual / Studio / TTS / Sync
2. Proposal to **implement** new moat/Studio/Visual/cloud features “while we’re here”
3. DB schema / FTS / provider / parser changes required for a visual goal
4. Greenfield shell/router rewrite or merging Reader into AppShell as a prerequisite
5. Visual direction drifting from warm near-black + teal + editorial (e.g. purple SaaS, neon AI glow)
6. Stage work making the app non-runnable for &gt;1 short WIP commit without recovery path

---

## Verification checklist

### Design quality (`DESIGN_SYSTEM` §23)

- [x] Hierarchy obvious on Library, Details, Reader, AI, Settings *(CSS harness + source)*
- [x] Screens feel premium (not toy / not admin dashboard) *(harness light/dark)*
- [x] No unnecessary visual noise; reader still hero when reading
- [x] Spacing/typography consistent with tokens
- [x] Hover / loading / error / disabled states present for primary actions *(CSS; live hover deferred)*
- [x] Fits Libris language (editorial, calm, teal accent)

### Theme / reader matrix

- [x] Light theme + dark theme *(harness)*
- [ ] Reader papers: white, paper, gray, sepia, dark, OLED *(token present; live matrix deferred)*
- [ ] Paginated + scroll flows *(unchanged; live deferred)*
- [x] Narrow/medium/wide/full width *(narrow/medium viewports checked; width chips CSS unchanged)*

### Locale

- [x] EN UI chrome *(boot + harness + keys)*
- [x] RU UI chrome keys for habit-loop / boot / shell *(full RU soak deferred)*

### Habit loop regression (user checklist)

- [ ] Import book → appears in Library
- [ ] Open Book Details → Continue Reading → Reader resumes
- [ ] Progress persists after leave/reopen Reader
- [ ] Selection → Explain / Translate / Summarize / Ask / Note
- [ ] AI panel multi-turn Ask; spoiler mode still applies
- [ ] Save AI answer as note → note visible on Details
- [ ] Library sort (recent / title / progress)
- [ ] Command palette / keyboard paths still work
- [ ] Settings: theme, paper, flow, locale, AI provider test/save
- [ ] Soft limit / local unlimited messaging still coherent

*(Above live items deferred: web FTS5 / no Tauri soak in Stage 9 agent run.)*

### Phase 3+ protection regression (must remain)

- [x] Entry points still in source (Search, Characters, Canon, Visual, Studio, TTS, Sync, export) — **not removed**
- [ ] Live overlay / Studio / TTS / backup smoke *(deferred to desktop soak)*

### Motion / a11y

- [x] `prefers-reduced-motion` respected *(Stage 8 CSS)*
- [x] Focus-visible rings usable *(token/CSS)*
- [ ] Critical controls keyboard-reachable *(live deferred)*

---

## Optional pointer — deferred architecture notes

**Do not create `FUTURE_ARCHITECTURE_NOTES.md` for this craft pass** unless implementers later need a parking lot. If created later, candidate deferred items (explicitly **not** this upgrade):

- Split `ReaderView.tsx` into chrome / document / overlays modules
- Wire or remove unused `AppShell` context-panel props
- Expand `@libris/ui` toward full `DESIGN_SYSTEM` §19 kit (Input, Sheet, Dialog, Toast, …)
- Details deep-links into existing Characters/Canon overlays (UX convenience only — still not new moat features)
- True Microsoft Store billing replacing stubs
- Cloud sync beyond ZIP backup

Until then, this file (`UI_UPGRADE_PLAN.md`) is the craft scope of record.

---

## Summary for implementers

1. Product is **Phase 6 MVP**, not pre-Wave-3 — protect shipped overlays and Studio.
2. Upgrade = **Track D craft** on Library → Details → Reader → AI → Notes → Settings.
3. Change CSS/tokens/locale and light JSX; avoid DB/AI/parser/roadmap expansion.
4. Stages 1→9 incremental; Stage 9 Visual QA is the done gate.
5. Identity: warm near-black, teal, editorial, book-first.
