# @libris/creator

**AI Book Studio** — Wave 4 thin slice.

Modules:

- `book-dna` — basic DNA (genre / tone / length / ending)
- `outline` — short story / novella chapter outline
- `generation` — chapter prose + Co-Author A/B/C (once per scene)
- `continuity` — lite check vs Canon seeds (`readCanonByBound` from `@libris/db` in the app)
- `remix` — tone remix once
- `assemble` — build `NormalizedBook` with `origin: created | remixed`

Shared contract: same `@libris/core` Book Model as the reader.

Spec: [`AI_BOOK_STUDIO.md`](../../AI_BOOK_STUDIO.md) · Roadmap Wave 4.
