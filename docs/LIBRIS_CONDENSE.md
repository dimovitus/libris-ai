# Libris Condense — Сокращённое издание (Abridged Edition)



**STATUS: MVP + FOLLOW-UPS SHIPPED (mapping · pause/resume · continuity · compare · fiction/nonfiction · export · DB checkpoints) · FULL PIPELINE STILL FUTURE**



Канон активной работы: [`ROADMAP.md`](../ROADMAP.md). Этот документ — продуктово-архитектурный бриф + статус реализации.



Внутреннее имя: **Libris Condense**

Пользовательское RU: **Сокращённое издание**

EN: **Abridged Edition**

Неформально: **«Укоротизатор»** книги



---



## Status — shipped vs remaining



### Shipped (vertical MVP + follow-ups)



| Piece | Notes |
|-------|--------|
| Entry UI | Book Details → **Create Abridged Edition** / **Создать сокращённое издание** |
| Target length | Pages **or** % of original → global word budget |
| Reference page | `LIBRIS_REFERENCE_PAGE_WORDS_RESEARCH = 275` — **provisional RESEARCH**, not final |
| Content | **Auto / Fiction / Nonfiction** — thin importance weights + strategy prompts |
| Mode | **Balanced · Plot Focus · Preserve Detail · Core Ideas** (actually differ — prompts + extractive + mild allocation) |
| Pipeline | ANALYZING → ALLOCATING → CONDENSING → **CONTINUITY** → ASSEMBLING → COMPLETED / FAILED / CANCELLED / **PAUSED** |
| Global budget | Weighted chapter allocation (length × fiction/nonfiction importance) |
| Hierarchy | Long chapters split into sections (~12k chars) before AI |
| AI | Existing providers (mock / Ollama / OpenAI-compatible / …); mock uses strategy-aware extractive fallback |
| Derived book | `origin: "abridged"`, `sourceBookId` → source; original immutable |
| **Source map (thin)** | `Book.condenseMap` + DB `condense_map_json`; chapter (+ section char spans) |
| **Compare** | Side-by-side overlay (abridged ‖ original chapter) + Jump to original in Reader |
| **Pause / resume** | Cooperative pause between sections; checkpoint in **DB** `condense_checkpoints` (+ localStorage cache) |
| **Continuity (thin)** | Heuristic name spelling normalize + sentence-close glue; optional AI junction polish when not mocked |
| **Export** | Abridged books use existing MD/EPUB export (Creator) — same path as Studio created/remixed |
| Read | Open abridged edition in Reader |
| Spoiler UX | Explicit whole-book notice before create |
| Entitlement | **Creator** (`plan.condense`) — same class as Studio derived-book generation, not Pro AI panel |
| i18n | EN + RU |
| Summarize | **Unchanged** |



### Still FUTURE / deferred



- Show More Detail / Restore passage in Compare
- Richer genre auto-detect & learned importance maps
- Length validation re-condense, quality harness
- Advanced preserve rules / user instructions
- Library nesting polish (Original → Abridged tree)
- CREDITS / Track M cost model beyond Creator gate
- Calibrated final LIBRIS REFERENCE PAGE (replace RESEARCH constant)
- Cross-device sync of checkpoints (DB is local durable; not cloud yet)



---



## 1. Product definition



Libris AI позволяет взять книгу из библиотеки и создать **новое читаемое сокращённое издание** с целевым объёмом, заданным пользователем.



Пример:



```text
Оригинал: 650 страниц
Запрос:   120 страниц
Результат: связное сокращённое издание ≈ 120 reference pages,
           читаемое внутри Libris как обычная книга
```



Это **не** длинный ответ AI в панели. Результат — отдельная книга (derived edition), с которой можно читать, выделять, заметки, Explain / Translate / Summarize / Ask, прогресс.



---



## 2. Difference from Summarize



Существующий **Summarize** остаётся отдельной функцией и **не** переписывается под Condense.



```text
Summarize:
  BOOK / CHAPTER  →  summary ABOUT the source

Libris Condense:
  ORIGINAL BOOK   →  abridging pipeline  →  NEW SHORTENED BOOK
```



| | Summarize | Condense |
|--|-----------|----------|
| Выход | текст *о* книге | проза *книги* |
| Чтение end-to-end | нет | да |
| Модель | ответ AI | book-level pipeline + global budget |



**Нельзя** проектировать Condense как `summarize(book, maxTokens)`.



---



## 3. User workflow



Точка входа: Book Details → **Create Abridged Edition**.



```text
Сокращённое издание

Целевой объём
[ pages ] или [ % ]

Content: Auto | Fiction | Nonfiction
Mode: Balanced | Plot Focus | Preserve Detail | Core Ideas

[ Создать ] · во время работы: [ Пауза ] [ Отмена ]
при checkpoint: [ Продолжить ] [ Сбросить прогресс ]
```



Spoiler notice: конденсирование обрабатывает **всю** книгу.



На abridged Book Details:



```text
Оригинал
[ К оригиналу ]
Compare · Гл. N: Title  →  side-by-side overlay
Export · Markdown / EPUB  (Creator)
```



---



## 4. Target length model + LIBRIS REFERENCE PAGE



```text
120 reference pages
        ↓
~N words  (N = pages × LIBRIS_REFERENCE_PAGE_WORDS_RESEARCH)
        ↓
global generation budget
```



**RESEARCH constant (provisional):** `275` words / reference page  

(`packages/ai/src/condense.ts` → `LIBRIS_REFERENCE_PAGE_WORDS_RESEARCH`)



Не финальная калибровка под устройство/шрифт — см. §15.



---



## 5–6. Fiction / Nonfiction strategy



**Shipped (thin):**

- UI: Auto / Fiction / Nonfiction
- Auto: keyword heuristic on title+description (+ mode bias: Plot → fiction, Core Ideas → nonfiction)
- Importance weights: fiction boosts setup + payoff chapters; nonfiction boosts mid-body
- Modes change system prompts and mock extractive picking (topic sentences vs plot/dialogue prefer)
- Not a full learned importance map



---



## 7. Global budget allocation



```text
TARGET BOOK LENGTH
        ↓
GLOBAL CONTENT BUDGET
        ↓
ANALYZE BOOK STRUCTURE (chapters)
        ↓
ALLOCATE BUDGET (length × importance weights)
        ↓
CONDENSE INDIVIDUAL SECTIONS  (± pause/resume checkpoints)
        ↓
CONTINUITY PASS (thin)
        ↓
ASSEMBLE + source map
```



---



## 8. Hierarchical AI pipeline



1. STRUCTURAL ANALYSIS — chapter list + word counts  
2. IMPORTANCE MAP — **thin shipped** (fiction/nonfiction weights + mode)  
3. GLOBAL BUDGET PLANNER — weighted allocation  
4. SECTION CONDENSATION — chunked + AI / extractive  
5. CONTINUITY PASS — **thin shipped** (names + glue + optional junction AI)  
6. LENGTH VALIDATION — report result words only  
7. FINAL ASSEMBLY — `NormalizedBook` with `origin: abridged` + `condenseMap`



---



## 9. Derived-book



Book Model (light, non-destructive):



- `BookOrigin` includes `"abridged"`
- optional `sourceBookId` on `Book` + DB `source_book_id`
- optional `condenseMap` on `Book` + DB `condense_map_json` (ADD COLUMN)



Original remains immutable. Deleting the abridged edition does not change the source.



---



## 10. Source mapping + Compare



Stored on derivation:



```ts
condenseMap: {
  version: 1,
  sourceBookId,
  chapters: [{ abridgedChapterIndex, sourceChapterIndex, sourceChapterTitle, sections? }]
}
```



UI: Jump to original · **side-by-side Compare overlay** per mapped chapter.  
Not yet: Restore passage, paragraph-level highlight, Show More Detail.



---



## 11. Local AI / providers



Via `createProviderFromSettings` — mock, Ollama, OpenAI-compatible, cloud presets. Mock → strategy-aware extractive condense + heuristic continuity only.



---



## 12. Long-running job / progress UX



Phases: `ANALYZING` · `ALLOCATING` · `CONDENSING` · `CONTINUITY` · `ASSEMBLING` · `COMPLETED` · `FAILED` · `CANCELLED` · `PAUSED`



- **Cancel** via AbortSignal (may keep last checkpoint if already written).  
- **Pause** cooperative between sections → `CondensePausedError` + durable checkpoint.  
- **Resume** loads matching checkpoint (same source + target + mode + content kind) and continues at next section.  
- **Persistence:** table `condense_checkpoints` (source_book_id PK, checkpoint_json, updated_at) + localStorage mirror for snappy UI.



---



## 13. Quality requirements



Same targets (coherent · continuous · readable). Continuity is best-effort thin pass — not a novel continuity engine.



---



## 14. UX / entitlements



- Entry: Book Details  
- Result: library book + Open in Reader  
- Spoiler: explicit notice  
- Gate: **Creator** (`canAccessCondense` / `plan.condense`)  
- Export abridged: Creator (`canExportCreatedBooks` / `plan.exportCreated`) via `isExportableCreatedBook`



---



## 15. Open technical questions



1. Калибровка **LIBRIS REFERENCE PAGE** (replace RESEARCH 275).  
2. Richer `DerivedBook` / VERSIONS vs current `sourceBookId`.  
3. Finer source mapping + Restore / Show More in Compare.  
4. Stronger genre auto-detect / learned importance.  
5. Length validation ±% / re-condense.  
6. Credits beyond Creator gate.  
7. Parallelism vs local GPU.  
8. Cloud sync of checkpoints.  
9. Spoiler / legal copy polish.  
10. Canon / Characters reuse vs isolate.  
11. Quality eval harness.



---



## Related future editions (one-liner only)



Тот же derived-book каркас позже *может* поддержать Simplified / Study / Translated / Commentary Edition — **не scoped**.



---



## Architectural idea (summary)



```text
Original Libris Book
        ↓
Libris Condense (hierarchical pipeline + global budget + DB checkpoints)
        ↓
Derived Abridged Book  (origin: abridged, sourceBookId, condenseMap)
        ↓
Readable normally · side-by-side Compare · Export MD/EPUB
```



**Code:** `packages/ai/src/condense.ts`, `apps/desktop/src/lib/condense.ts`, `CondenseCompareOverlay`, Book Details section.
