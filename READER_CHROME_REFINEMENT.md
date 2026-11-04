# Reader chrome refinement — 2026-09-18

Audit: ReaderView owns reader state and overlays; app.css owns paper and chrome. Book-mode overrides make progress text 0.7rem at 38% ink opacity. Header actions use font-dependent symbols. Header and footer blend into the paper.

Scope: improve contrast, reuse shared stroke icons, provide subtle raised controls and a clearer progress indicator. Preserve reader typography, width, flow, native selection and all handlers.

Protected: database, parsers, Book Model, AI providers, progress persistence and saved preference keys. No migrations or dependencies.

Order: document audit; update icons and existing CSS; build; inspect actual rendering where available.

Verification pending: Book/Scroll, dark/light paper, narrow desktop, keyboard focus, annotations, AI and restored position. Build success alone does not establish visual or functional QA.

TypeScript and Vite production build passed. Visual QA and live native Reader interaction remain unverified.
