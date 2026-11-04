# Libris AI

AI-native platform for **reading, understanding, creating, remixing, and illustrating** books.

**North star:** READ → UNDERSTAND → CREATE → REMIX → DRAW

| Doc | Role |
|-----|------|
| [`ROADMAP.md`](./ROADMAP.md) | Phase/wave checklist (source of truth) |
| [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md) | **Mandatory UI/UX contract** |
| [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md) | Product / monetization / engineering |
| [`AI_BOOK_STUDIO.md`](./AI_BOOK_STUDIO.md) | Studio (Phase 4) |
| [`VISUAL_BOOK_ENGINE.md`](./VISUAL_BOOK_ENGINE.md) | Visual (Phase 5) |

```text
0 Craft → 1 Durable Reader → 2 Pro AI → 3 Knowledge Moat
→ 4 Studio → 5 Visual → 6 Platform Scale
Current priorities and verified scope: ROADMAP.md
```

## Develop

```bash
pnpm install
pnpm dev
pnpm dev:web
pnpm check
```

`pnpm check` compiles core and desktop TypeScript, then runs reader, RPG, AI-boundary and persistence regression tests. It stops on the first failed step. It does not call a live AI provider or replace native UI smoke testing.
