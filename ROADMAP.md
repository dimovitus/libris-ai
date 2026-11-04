# LIBRIS AI — MASTER ROADMAP

## Текущий этап Libris Play · 2026-10-05

AI-создание базовых характеристик разделено по системам: D&D — стандартный набор,
GURPS/Fuzion — покупка с точным бюджетом, FATAL — отдельные неизменяемые броски.
Пользовательский d100 без правил создания заполняется вручную. 92 теста проходят.
Добавлена одна попытка исправления недопустимого AI-ответа; для GURPS AI выбирает
из рассчитанных приложением распределений. Живой Gemini прошёл бюджет 50 очков.
Это ещё не полный лист персонажа. Следующий этап: сохранение происхождения
характеристик и правила класса/предыстории, затем полный бюджет навыков и снаряжения.
Актуальный охват: [PLAY_AI_CHARACTER.md](docs/PLAY_AI_CHARACTER.md).
Ниже сохранена история предыдущих этапов; их формулировки «следующий этап» исторические.

## Libris Play · 2026-10-04

Снаряжение теперь имеет необязательный тип: предмет, оружие, броня, расходник.
Тип сохраняется и виден в игре; боевых бонусов сам по себе не даёт.
Следующий этап: параметры оружия/брони и применение в системных боевых действиях,
с отдельной версией механики и тестами воспроизведения ходов.

GURPS: купленные поправки Basic Speed/Basic Move настраиваются в листе, сохраняются
и учитываются в нагрузке. Отдельно показана стоимость очков; 81 тест проходит.
Следующий незакрытый этап: типы снаряжения и модификаторы от преимуществ/состояния.

GURPS: добавлены базовые производные параметры и справочная нагрузка 0–4,
Move/Dodge по весу. Неизвестный вес и превышение 10×BL обрабатываются отдельно.
80 тестов проходят. Дальше: настраиваемые вторичные параметры и типы снаряжения;
автоматические штрафы только после появления соответствующих типов действий.

Добавлен учёт веса для всех профилей и базовая переноска D&D по размеру и STR.
Неизвестный вес отмечается отдельно; расчёт справочный, без автоматических штрафов.
Следом: правила нагрузки остальных систем, типы снаряжения и производные ресурсы.

Завершён слой проверок RPG v2: навыки D&D/GURPS/Fuzion/FATAL и custom d100,
правила бросков, вероятности, сохранение и совместимость с v1. 77 тестов проходят.
Источники, точный охват и ограничения: [RPG_RULES_V2.md](docs/RPG_RULES_V2.md).
Следующий этап: типизированное снаряжение и производные ресурсы, затем отдельные
модули боя/состязаний и развития. Полная совместимость с настольными системами
пока не заявляется.

**Единственный канон фаз.** Спеки: [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md) · [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md) · [`AI_BOOK_STUDIO.md`](./AI_BOOK_STUDIO.md) · [`VISUAL_BOOK_ENGINE.md`](./VISUAL_BOOK_ENGINE.md)

---

## Operating system (как думать)

```text
VALUE LOOP
  READ → UNDERSTAND → CREATE → REMIX → DRAW

SHIP RULE
  Каждая волна = одна измеримая ценность для пользователя.
  Не начинать Studio/Visual, пока Pro Understanding не удерживает.

DATA RULE
  Один Book Model навсегда:
  CONTENT · CANON · MEMORY · VISUAL BIBLE · VERSIONS

COST RULE
  Дешёвое (чат/перевод) → раньше.
  Дорогое (роман/картинки) → позже + credits.

WAVE RULE
  Фаза = стратегия. Wave = 1–2 недели shippable slice.
  Не запихивать всю Phase 3 в одну волну.
```

### Phase map (стратегия — стабильна)

| Phase | Name | User pays for | Gate to next |
|-------|------|---------------|--------------|
| **0** | Craft Shell | trust / hours of reading | feels premium, not toy |
| **1** | Durable Reader | Free core | books safe; import→read→annotate |
| **2** | Understanding | **Pro** | Ask/Translate/Summarize/Spoiler worth paying |
| **3** | Knowledge Moat | Pro+ | Characters/Canon/Search beat Ctrl+F |
| **4** | Book Studio | **Creator** | short story end-to-end, not one-shot novel |
| **5** | Visual Engine | Creator credits | Style Lock + scene gens consistent |
| **6** | Platform Scale | Store / sync / mobile | retention proven on desktop |

> Нумерация 0–6 = оптимизация прежних 1–5: UI craft → Phase 0; Understanding разрезан на **value (2)** и **moat (3)**; Studio/Visual/Scale сдвинуты. **Ничего не выброшено** (Parking Lot).

### Tracks (параллельно фазам)

| Track | Role | Start with |
|-------|------|------------|
| **I** Infra | SQLite file, FTS, embeddings, assets, sync | FTS before Characters; embeddings optional |
| **P** Providers | Ollama, Anthropic, Gemini, model picker | with Phase 2 |
| **M** Monetization | limits → Pro → Creator → credits | hard Free/Pro/Creator at 6B; Store later |
| **X** Distribution | Store, Android, macOS… | after Phase 2 retention |
| **D** Design | `DESIGN_SYSTEM.md` craft | continuous; Phase 0 baseline |

---

## YOU ARE HERE

```text
✅ Phase 0  Craft Shell — baseline done
✅ Phase 1  Durable Reader — Wave 1 + FB2/TXT
✅ Phase 2  Pro Understanding v1 — Wave 2 exit met (polish = continuous)
✅ Wave 2.5 Habit & craft — exit met
✅ Wave 3a  Find Anything (FTS) — exit met (soak continuous)
✅ Wave 3b  Characters — exit met
✅ Wave 3c  Thin Canon & Timeline — exit met
✅ Wave 4  Studio Thin Slice — exit met (CREATE loop)
✅ Wave 5A Style Lock + Visual Bible — exit met (persist + portrait lock + scene prompts)
✅ Wave 5B Portrait/scene image gen — exit met (mock + OpenAI Images; assets in Visual Bible)
✅ Wave 5C Dynamic Illustrations — exit met (per-chapter plates + key-chapter map under Style Lock)
✅ Wave 5D Consistency checks — exit met (Style Lock QA + regenerate / warn in Visual Bible)
✅ Wave 5E packs / illustrated export — exit met (asset ZIP + illustrated HTML from Visual Bible)
✅ Wave 4B World Bible — exit met (places / factions / rules → Studio outline + chapters)
✅ Wave 4C Plot — exit met (acts / scenes / beats → outline + chapters)
✅ Wave 4D Continuity full — exit met (categorized check + Fix + Editorial pass)
✅ Wave 4E Remix full — exit met (style / POV / ending / tone branches + VERSIONS)
✅ Phase 6 thin — Export EPUB/MD from created books — exit met
✅ Wave 6B Hard Free / Pro / Creator entitlements — exit met (billing stub; Store later)
✅ Wave 6C Reader TTS (system / Web Speech) — exit met (AI narrator later)
✅ Wave 6D Multi-book compare (FTS) — exit met (Creator; plain library search stays free)
✅ Wave 6E Credits packs — exit met (stub purchase; extends daily AI/Visual caps)
✅ Wave 6F Early Founder Lifetime — exit met (stub activate → Creator forever; Store later)
✅ Wave 6G Library sync (file backup) — exit met (ZIP backup / restore; no cloud accounts)
✅ Wave 6H Microsoft Store packaging — exit met (offline WebView2 merge config + About checklist; listing/IAP later)
→ NOW     Libris Play (user priority reaffirmed 2026-10-03): complete the reliable gameplay loop, then versioned RPG skills/modifiers. Intent confirmation and cancellable gameplay AI implemented; 69 regression tests pass. Native restart and real-provider quality remain open. Reliability audit backlog is retained in docs/AUDIT_2026-10-02.md.
           Quality pass 2026-10-02: exact-word local resume/autosave and reverse group navigation implemented; isolated browser exit/reopen/reload verified. `pnpm check`: 55 passing tests plus TypeScript. Native checkpoint still covers classic guided playback only; remaining five modes and standard-reader native checks remain open.
→ LATER   Other Advanced Reading Modes (docs only); protected credentials and backup reliability; polish / soak Phase 3–4; mobile; AI narrator; deeper multi-book AI; cloud sync; Store IAP; re-enable illustrations UI
```

| Mark | Meaning |
|------|---------|
| ✅ | Done (MVP quality) |
| 🔧 | Partial / continuous polish |
| ⬜ | Not started |
| ◇ | Types/docs only |
| 🅿️ | Parked (not forgotten) |

---

## WAVE PLAN (ближайшие 90 дней)

Операционная единица = **Wave**, не «вся фаза».

### Why this split (оптимизация)

| Было | Проблема | Стало |
|------|----------|-------|
| Wave 3 = FTS + Characters + Timeline + Canon + Context | слишком толсто; нет weekly ship | **3a Search → 3b Characters → 3c Canon** |
| Сразу Moat после Wave 2 | Pro UI есть, но привычка слабая | **Wave 2.5** — retention/craft перед дорогим графом |
| Formats / EPUB viewer в Phase 1 forever | шум vs money | demand-driven Parking Lot; FB2/TXT уже ✅ |
| Embeddings вместе с FTS | cost + latency без доказанного поиска | FTS first; semantic **после** Characters sticky |

**Critical insight (unchanged):** Phase 2 money **не** ждёт EPUB viewer / embeddings.  
Phase 3 moat **нужен** для качественного Studio/Visual.  
Не начинать Wave 4, пока Wave 3b Characters не sticky.

---

### Wave 1 — Durable Free Reader *(closes Phase 1)* ✅

**Why first:** без надёжного хранения любой AI = демо на песке.

| Item | Status |
|------|--------|
| Native SQLite on disk (Tauri) — replace sql.js+localStorage | ✅ I |
| Delete book / basic library management | ✅ |
| Notes sheet polish (already replaced `prompt`) | 🔧 |
| Book details page (cover, %, Continue, notes entry) | ✅ D |
| Empty/onboarding still premium | 🔧 D |
| FB2 + TXT import (demand pull) | ✅ |

**Exit:** reopen app → books & progress still there; delete works; no quota fear. ✅

**Parked from this wave:** EPUB WYSIWYG, PDF page viewer, MOBI, Studio, images.

---

### Wave 2 — Pro Understanding v1 *(opens Phase 2 money)* ✅

**Why before graph:** Translate/Summarize/Spoiler продают Pro без Memory Graph.

| Item | Status |
|------|--------|
| Translate modes: Literal / Natural / Literary / Simple | ✅ |
| Explain translation (lightweight) | ✅ |
| Summarize: level + style + no-spoilers flag | ✅ |
| Spoiler Shield UI: Safe / Chapter / Book | ✅ |
| Ask AI + selection context (keep improving) | 🔧 |
| Ollama preset + OpenAI-compatible polish | ✅ P |
| Soft AI rate limits (prep Track M) | ✅ M (client soft cap; local exempt) |

**Exit:** Explain / Translate / Summarize / Ask + clear spoiler mode; Ollama one-click. ✅

---

### Wave 2.5 — Habit & Craft *(closes Phase 2 sticky)* ✅

**Why insert:** Wave 2 features существуют; пользователь ещё не «живёт» в Pro. Дешевле укрепить WTP, чем сразу строить граф.

| Item | Status |
|------|--------|
| Multi-turn Ask in panel (short thread, same context) | ✅ |
| Structured AI Notes (save answer → note on selection) | ✅ |
| Library sort (recent / title / progress) — no collections yet | ✅ |
| Command palette / keyboard: open AI, next chapter | ✅ D |
| DESIGN_SYSTEM visual QA pass on Library / Reader / AI | ✅ D (baseline; Track D continuous) |
| Soft limit UX copy (Free→Pro narrative, local unlimited) | ✅ M |
| Provider error recovery (Ollama offline hint already; retry) | ✅ P |

**Exit:** daily path Library → read → AI action → optional note feels inevitable; no “toy panel” smell. ✅

**Explicitly NOT in 2.5:** FTS, Characters, embeddings, Studio, EPUB WYSIWYG.

---

### Wave 3a — Find Anything *(Phase 3 start)*

**Why first moat slice:** поиск = мгновенная ценность; дешевле Characters; кормит Context Engine позже.

| Item | Status |
|------|--------|
| FTS5 index on paragraphs (+ chapter titles) | ✅ I |
| In-reader / library search UX (query → jump to hit) | ✅ |
| Spoiler-aware search (bound = current shield / chapter) | ✅ |
| Reindex on import / delete | ✅ I |

**Exit:** search finds phrase across book faster and smarter than Ctrl+F; respects spoiler bound. 🔧 (shipped; soak / edge polish continuous)

**Park:** embeddings / hybrid semantic until 3b sticky.

---

### Wave 3b — Characters *(Phase 3 core retention)*

**Why next:** Character Mode = Pro+ story; нужен для Studio continuity и Visual portraits.

| Item | Status |
|------|--------|
| Character entity table (name, aliases, firstSeenChapter) | ✅ |
| Extract / confirm characters for current book (AI-assisted, editable) | ✅ |
| Character Mode: “what we know so far” under spoiler shield | ✅ |
| Mentions → jump to passage (uses FTS from 3a) | ✅ |
| Context Engine lite: resolve “он/она” from scene + cast | ✅ |

**Exit:** open a character → spoiler-safe dossier; jump to mentions. ✅

---

### Wave 3c — Thin Canon & Timeline *(Phase 3 unlock for Studio)* ✅

**Why last moat slice:** Canon без Characters = пустые факты; Studio continuity ждёт этого.

| Item | Status |
|------|--------|
| Thin Canon: facts bound to chapter index + spoiler flag | ✅ |
| Timeline v1: chapter-scoped events (user + AI propose) | ✅ |
| Continuity hooks API for Studio (read Canon by bound) | ✅ |
| Visual Bible types stay additive (no gen yet) | ◇ |

**Exit:** Canon stores chapter-scoped facts; Timeline shows “so far”; Studio can query bound. ✅

**Unlocks:** Wave 4 Studio Thin Slice.

---

### Wave 4 — Studio Thin Slice *(Phase 4 start)* ✅

**Not full novel factory.** Prove CREATE loop.

| Item | Status |
|------|--------|
| Studio workspace (progressive disclosure) | ✅ |
| Book DNA basic (genre/tone/length/ending) | ✅ |
| Outline → generate **short story / novella chapter-by-chapter** | ✅ |
| Co-Author A/B/C once per scene | ✅ |
| Continuity check lite vs Canon | ✅ |
| Result opens in same Reader (`origin: created`) | ✅ |

**Exit:** create short work → read it in Libris → remix tone once. ✅

**Park full World Bible / long novel / Surprise Me chaos** until this works.

**Gate:** Wave 3b done; 3c preferred. ✅

---

### Wave 4B — World Bible *(CREATE depth)* ✅

**Why next after Visual thin:** 4A proves the loop; World Bible is the CREATE-depth gap before Plot engine (4C).

| Item | Status |
|------|--------|
| World Bible types (places / factions / rules + systems/history notes) | ✅ |
| Persist `world_bible` on Book Model (peer to DNA / Visual Bible) | ✅ |
| Studio step: generate + manual edit (locked rules survive regenerate) | ✅ |
| Inject into outline / co-author / chapter prose prompts | ✅ |
| Save + remix copy World Bible with created book | ✅ |
| Eng/Ru locale + DESIGN_SYSTEM Studio panel | ✅ |
| Mock/dev path without paid API | ✅ |

**Exit:** Idea → DNA → World Bible → outline → chapters that respect places/factions/locked rules. ✅

**Explicitly NOT in 4B:** full country/culture trees, Plot acts/beats (4C), full continuity editorial (4D), novel-length (4F).

---

### Wave 4C — Plot Engine *(CREATE structure)* ✅

**Why next after World Bible:** setting constraints without acts/scenes/beats still leave outline free-form; Plot is the structure pass before chapter prose.

| Item | Status |
|------|--------|
| Plot types (acts / scenes / beats + goal/conflict/turn/outcome) | ✅ |
| Persist `book_plot` on Book Model (peer to DNA / World Bible) | ✅ |
| Studio step: generate + manual edit (locked beats survive regenerate) | ✅ |
| Inject into outline / co-author / chapter prose prompts | ✅ |
| Save + remix copy Plot with created book | ✅ |
| Eng/Ru locale + DESIGN_SYSTEM Studio panel | ✅ |
| Mock/dev path without paid API | ✅ |

**Exit:** Idea → DNA → World Bible → Plot → outline → chapters that honor mapped scenes/beats. ✅

**Explicitly NOT in 4C:** node-editor plot canvas (Parking Lot / late), full continuity editorial (4D), novel-length (4F).

---

### Wave 4D — Continuity + Editorial *(CREATE quality)* ✅

**Why next after Plot:** structure without a real Fix/Accept continuity + editorial pass still lets draft contradictions and DNA drift into the Reader.

| Item | Status |
|------|--------|
| Full continuity check vs Canon + Timeline + cast + World rules + Plot | ✅ |
| Categorized issues (canon / timeline / character / world / plot / editorial) + warn/info | ✅ |
| Fix continuity rewrite → re-check (mock/dev path included) | ✅ |
| Editorial pass (DNA-aligned polish; apply notes in Studio) | ✅ |
| Open threads carried into later chapter prompts; Canon/Timeline persist on save | ✅ |
| Eng/Ru locale + DESIGN_SYSTEM Studio panel | ✅ |
| Mock/dev path without paid API | ✅ |

**Exit:** After each chapter draft → Continuity (full categories) → Fix or Accept → optional Editorial → next chapter / save. ✅

**Explicitly NOT in 4D:** full remix/versioning (4E), novel-length cost controls (4F), Memory Graph extraction.

---

### Wave 4E — Remix + Versions *(CREATE remixed branches)* ✅

**Why next after Continuity:** quality drafts without style/POV/ending branches still leave the REMIX loop thin (tone-once only).

| Item | Status |
|------|--------|
| Remix axes: style / POV / ending (+ tone presets) | ✅ |
| Persist VERSIONS lineage (`book_versions`: root / parent / label / dimension) | ✅ |
| Each branch = new library book `origin: remixed` (original preserved) | ✅ |
| Open remixed result in same Reader | ✅ |
| Done-step Studio UI: pick axis → create branch → version list | ✅ |
| Copy World Bible + Plot onto remixed book | ✅ |
| Eng/Ru locale + DESIGN_SYSTEM Studio panel | ✅ |
| Mock/dev path without paid API | ✅ |

**Exit:** Save short work → branch style / POV / ending (and tone) → open remixed book in Reader → Original still in library + version list. ✅

**Explicitly NOT in 4E:** novel-length cost controls (4F), compare/diff UI, delete experimental version from Studio, Memory Graph extraction, Phase 6 sync/Store.

---

### Wave 5 — Visual Thin Slice *(Phase 5 start)*

| Item | Status |
|------|--------|
| Persist Visual Bible + Style Lock | ✅ 5A |
| Portrait lock for 1 character | ✅ 5A text + ✅ 5B portrait image |
| Generate Scene from selection (uses Style Lock + refs) | ✅ 5B (Style-Locked prompt + image asset) |
| Credit/cost hook | ✅ 5B soft daily cloud image credits (billing later) |
| Dynamic Illustrations (per-chapter / key-chapter map) | ✅ 5C |
| Consistency checks vs Visual Bible | ✅ 5D |
| Packs / illustrated export | ✅ 5E (ZIP pack + HTML; plain EPUB/MD → 6A ✅) |

**Exit:** same character look across 3 scenes; no random restyle. ✅ (Style Lock + consistencyKey; mock deterministic / OpenAI when keyed)

**Gate:** Wave 3b Characters + Wave 4 thin story exist. ✅ (Wave 4 met)

#### Wave 5B — Portrait / scene image wiring ✅

| Item | Status |
|------|--------|
| Wire portrait image gen against locked Visual Bible | ✅ |
| Wire scene image gen from selection | ✅ |
| Persist assets (`portraitAssetId` / `assetId` data URLs) | ✅ |
| Mock/dev path without paid API | ✅ |
| Soft credits UX | ✅ (cloud soft cap; local/mock unlimited) |
| Eng/Ru locale + DESIGN_SYSTEM panel | ✅ |

**Explicitly NOT in 5B:** Dynamic Illustrations (5C), consistency QA (5D), export packs (5E).

#### Wave 5C — Dynamic Illustrations ✅

| Item | Status |
|------|--------|
| Per-chapter illustration under Style Lock (pick key moment) | ✅ |
| In-reader chapter plate + Visual Bible chapter map | ✅ |
| Sparse key-chapter batch (roguelite map) | ✅ |
| Persist `source: "chapter"` in Visual Bible | ✅ |
| Mock/dev path without API key | ✅ |
| Eng/Ru locale | ✅ |

**Exit:** open a chapter → Illustrate → plate appears in reader and Visual Bible; key-chapter map grows. ✅

**Explicitly NOT in 5C:** consistency QA (5D), export packs (5E), location gen depth.

#### Wave 5D — Consistency checks ✅

| Item | Status |
|------|--------|
| Heuristic QA vs locked Visual Bible (style / appearance drift, missing Style Lock metadata) | ✅ |
| Optional chat-provider flags (skipped on mock — heuristics only) | ✅ |
| Visual Bible UX: surface issues + Regenerate / Fix flagged | ✅ |
| Mock/dev path without paid APIs | ✅ |
| Eng/Ru locale + DESIGN_SYSTEM panel | ✅ |

**Exit:** change Style Lock or portrait lock after scenes exist → Check consistency → mismatches listed → regenerate under current Bible. ✅

**Explicitly NOT in 5D:** export packs (5E), pixel vision models, location gen depth.

#### Wave 5E — Packs / illustrated export ✅

| Item | Status |
|------|--------|
| Character / scene asset pack ZIP from Visual Bible | ✅ |
| Illustrated HTML export (chapter plates + text, self-contained) | ✅ |
| Persist export history on Visual Bible (`exports[]`) | ✅ |
| Visual Bible UX + Eng/Ru locale | ✅ |
| Works offline from mock/persisted assets (no API) | ✅ |

**Exit:** Style Lock + assets → Export asset pack / illustrated HTML downloads; history listed in Visual Bible. ✅

**Explicitly NOT in 5E:** plain EPUB/MD store export (→ 6A), TTS, sync, Store (Phase 6).

---

## PHASE DETAIL (полный backlog — ничего не упустить)

### Phase 0 — Craft Shell ✅/🔧

| Item | Status |
|------|--------|
| Design tokens light/dark + reader paper | ✅ |
| App Shell (header/nav/settings) | ✅ |
| Library as collection (covers, %, empty) | ✅ |
| Reader book-first + selection bar | ✅ |
| AI panel context-first | ✅ |
| Settings theme + paper | ✅ |
| Component kit growth (Button, Cover, Progress, Panel…) | 🔧 |
| Book Details page | ✅ |
| Command palette / keyboard polish | ✅ Wave 2.5 |

---

### Phase 1 — Durable Reader ✅/🔧

| Item | Status |
|------|--------|
| Windows Tauri desktop | ✅ |
| Library import EPUB/PDF | ✅ |
| Normalized Book Model pipeline | ✅ |
| Chapters / progress / restore | ✅ |
| Highlights / notes / bookmarks | 🔧 |
| Native SQLite file DB | ✅ |
| Library management (delete, sort, collections) | 🔧 delete ✅; sort ✅ Wave 2.5; collections later |
| FB2 + TXT import | ✅ |
| EPUB visual rendering (epub.js/Readium) | 🅿️ after Pro sticky |
| PDF page viewer mode | 🅿️ after Pro sticky |
| MOBI / Markdown | 🅿️ demand |
| DOCX / HTML / CBZ | 🅿️ later |

---

### Phase 2 — Understanding (Pro wedge) ✅/🔧

| Item | Status |
|------|--------|
| Ask AI + ReadingContext | ✅ multi-turn (Wave 2.5) |
| Explain / Translate / Summarize actions | ✅ |
| Translation modes + explain | ✅ |
| Summarize levels + styles | ✅ |
| Spoiler Shield UI | ✅ |
| Structured AI Notes | ✅ Wave 2.5 |
| Provider UX + Ollama | ✅ |
| Anthropic / Gemini adapters | 🅿️ with Track P |
| Soft paywall / limits | ✅ M Wave 2.5 copy |

---

### Phase 3 — Knowledge Moat

| Item | Status | Wave |
|------|--------|------|
| FTS5 | ✅ | 3a |
| Search UX (spoiler-aware) | ✅ | 3a |
| Embeddings + hybrid retrieval | 🅿️ after 3b | — |
| Semantic search | 🅿️ after FTS sticky | — |
| Characters + relationships | ✅ entity + cast (relationships → post-3c) | 3b |
| Timeline | ✅ | 3c |
| Memory Graph extraction | ⬜ | post-3c |
| Canon (facts, secrets, threads, spoiler bounds) | ✅ thin facts + spoiler flag | 3c |
| Study / Language / Research / Book Club / Exam modes | 🅿️ after Phase 2–3 sticky | — |

---

### Phase 4 — Book Studio (Creator)

Full spec: `AI_BOOK_STUDIO.md`

| Slice | Includes | Status |
|-------|----------|--------|
| 4A Thin | DNA basic, chapter loop, co-author, open in Reader | ✅ Wave 4 |
| 4B World | World Bible, factions/rules | ✅ |
| 4C Plot | Acts/scenes/beats engine | ✅ |
| 4D Continuity | Full continuity + editorial | ✅ |
| 4E Remix | Style/POV/ending branches + versioning | ✅ |
| 4F Long-form | Novel-length targets + cost controls | 🅿️ after 4A proven |

---

### Phase 5 — Visual Book Engine

Full spec: `VISUAL_BOOK_ENGINE.md`

| Slice | Includes | Status |
|-------|----------|--------|
| 5A | Style Lock + Visual Bible persistence | ✅ |
| 5B | Portraits + scene gen from selection | ✅ |
| 5C | Dynamic Illustrations (roguelite per chapter) | ✅ |
| 5D | Consistency checks vs Visual Bible | ✅ |
| 5E | Packs / illustrated export | ✅ (ZIP + HTML; plain EPUB/MD → 6A) |

---

### Phase 6 — Platform Scale

| Item | Status |
|------|--------|
| Export EPUB/MD from created books | ✅ (Studio done + Book details; created/remixed) |
| TTS / audiobook + AI narrator | 🔧 6C system TTS ✅ (Web Speech / OS voices); AI narrator later |
| Illustrated export + asset packs | 🔧 5E thin ✅ (ZIP + HTML); full illustrated EPUB later |
| Multi-book analysis | ✅ 6D thin (select books → FTS compare + grouped hits; Creator) |
| Free / Pro / Creator entitlements | ✅ M (hard gates; local plan stub; Store later) |
| Credits for novel + image gen | ✅ M 6E (stub packs extend daily AI/Visual; Store IAP later) |
| Early Founder Lifetime | ✅ M 6F (stub activate → Creator forever; Store IAP later) |
| Sync | ✅ I 6G (file ZIP backup / restore; cloud accounts later) |
| Microsoft Store | 🔧 X 6H (packaging path ✅; Partner Center listing / IAP later) |
| Android / macOS / Linux / iOS | ⬜ X |
| Remaining formats if not earlier | 🅿️ |

#### Wave 6A — Created-book EPUB/MD export ✅

**Why first Platform slice:** closes CREATE → takeaway; no Store/sync needed; reuses Book Model CONTENT.

| Item | Status |
|------|--------|
| Markdown download (chapters + meta) | ✅ |
| Minimal EPUB 3 package (text spine + nav) | ✅ |
| Studio done + Book details for created/remixed | ✅ |
| Export history (local, capped) | ✅ |
| Eng / Ru copy | ✅ |

**Exit:** save a Studio book → Export Markdown / EPUB → file opens elsewhere / re-importable. ✅

**Explicitly NOT in 6A:** hard Free/Pro/Creator entitlements, TTS, sync, Store, mobile, illustrated EPUB with images, multi-book.

#### Wave 6B — Hard Free / Pro / Creator entitlements ✅

**Why next:** soft caps prepared Track M; Platform money needs real Free/Pro/Creator gates before Store.

| Item | Status |
|------|--------|
| Plan model Free / Pro / Creator + local persist | ✅ |
| Tier cloud AI daily hard caps (local/mock unlimited) | ✅ |
| Studio + created-book export → Creator | ✅ |
| Cloud Visual → Creator + hard daily credits | ✅ |
| Settings plan switch (billing stub) Eng/Ru | ✅ |
| Upgrade copy on AI / Studio / Visual / export | ✅ |

**Exit:** Free cannot open Studio / cloud Visual / created export; Pro raises AI cap only; Creator unlocks Studio+Visual+export; Settings can flip tier for QA. ✅

**Explicitly NOT in 6B:** Microsoft Store IAP, Lifetime, paid credit packs, TTS, sync, mobile.

#### Wave 6C — Reader TTS (system / Web Speech) ✅

**Why next:** Phase 6 table order after export + entitlements; READ loop gains offline listen without Store/sync.

| Item | Status |
|------|--------|
| Web Speech / OS voices in reader (prefer localService) | ✅ |
| Listen chapter from visible paragraph + selection Listen | ✅ |
| Pause / resume / stop + rate; Eng/Ru | ✅ |
| Active paragraph highlight + command palette / ⌘⇧L | ✅ |

**Exit:** open a book → Listen → chapter reads aloud with system voice; works offline when OS has local voices. ✅

**Caveat:** quality = installed Windows/macOS voices via WebView; not a packaged neural model.

**Explicitly NOT in 6C:** AI narrator, audiobook file export, sync, Store IAP, credit packs, mobile.

#### Wave 6D — Multi-book compare (FTS) ✅

**Why next:** Phase 6 table order — first open Platform item after export / entitlements / TTS; reuses Wave 3a FTS (no embeddings / AI deep analysis).

| Item | Status |
|------|--------|
| `searchLibrary` bookIds + per-book fair limit | ✅ I |
| Library Compare: pick 2+ books → phrase search | ✅ |
| Grouped hits + per-book counts; jump to passage | ✅ |
| Creator gate (`multiBookCompare`); Find in library stays free | ✅ M |
| Eng / Ru copy | ✅ |

**Exit:** import 2+ books → Compare books → select titles → search phrase → see counts + grouped snippets → open hit in reader. ✅

**Explicitly NOT in 6D:** AI cross-book essays, embeddings/semantic, collections schema, credit packs, Lifetime, sync, Store IAP, mobile.

#### Wave 6E — Credits packs (stub) ✅

**Why next:** Track M after Free/Pro/Creator hard gates; daily caps need purchasable overage before Lifetime / Store.

| Item | Status |
|------|--------|
| Local pack balance (AI + Visual) | ✅ |
| Stub pack catalog + purchase (no Store charge) | ✅ |
| Wire packs into cloud AI rate limit after daily cap | ✅ |
| Wire packs into Creator visual credits after daily cap | ✅ |
| Settings balance + buy UX Eng/Ru | ✅ |
| Exhausted / pack-active copy in AI + Visual | ✅ |

**Exit:** hit daily cloud AI or Visual cap → buy stub pack in Settings → continue until pack balance depletes; local/mock still unlimited. ✅

**Caveat:** stub billing only — balance is device-local; prices are QA labels; Microsoft Store IAP not integrated.

**Explicitly NOT in 6E:** Lifetime, sync, Store IAP, real payments, mobile, novel-length Studio cost metering beyond AI actions.

#### Wave 6F — Early Founder Lifetime (stub) ✅

**Why next:** Track M after credits packs; one-time Early Founder unlock before sync / Store IAP.

| Item | Status |
|------|--------|
| Local Lifetime flag persist | ✅ |
| Stub activate / QA revoke (no Store charge) | ✅ |
| Wire into entitlements → Creator forever while active | ✅ |
| Settings UX Eng/Ru + honest stub caveats | ✅ |
| Price label (~$44.99; PROJECT_CONTEXT range) | ✅ |

**Exit:** Free/Pro device → Activate Lifetime in Settings → Studio / Visual / export / multi-book unlock as Creator; revoke returns to stored plan chips. ✅

**Caveat:** stub billing only — flag is device-local; no Microsoft Store IAP / receipt; price is a QA label.

**Explicitly NOT in 6F:** sync, Store IAP, real payments, unlimited AI beyond Creator caps, mobile.

#### Wave 6G — Library sync (file backup) ✅

**Why next:** Phase 6 table Sync (Track I) after monetization stubs; ship real device-to-device library move without cloud accounts / Store.

| Item | Status |
|------|--------|
| Versioned ZIP (`libris-library-backup` v1) | ✅ I |
| Export books + progress / notes / canon / Studio / Visual | ✅ |
| Restore replace-all + FTS rebuild | ✅ |
| Settings UX Eng/Ru + honest non-cloud caveat | ✅ |
| Exclude plan / Lifetime / credits / API keys | ✅ |

**Exit:** Settings → Download library backup → ZIP downloads → Restore from backup on same or other device → library (with reading state) returns. ✅

**Caveat:** file-based only — not live cloud sync; no accounts; money stubs stay device-local and are never in the ZIP.

**Explicitly NOT in 6G:** Microsoft Store IAP, cloud accounts, merge/diff sync, mobile, automatic background sync.

#### Wave 6H — Microsoft Store packaging ✅

**Why next:** Phase 6 Track X after sync; ship Store-ready Windows packaging without waiting on Partner Center enrollment / IAP.

| Item | Status |
|------|--------|
| `tauri.microsoftstore.conf.json` (offline WebView2) | ✅ X |
| Bundle publisher + Store descriptions in `tauri.conf.json` | ✅ X |
| `pnpm bundle:msstore` script (build + Store merge bundle) | ✅ |
| Settings → About Store checklist Eng/Ru + silent `/S` · `/quiet` | ✅ |
| Honest caveat (listing / signing / IAP still open) | ✅ |

**Exit:** Settings → About shows Store packaging checklist ready; `pnpm bundle:msstore` uses offline WebView2 merge config; publisher ≠ product name. ✅

**Caveat:** packaging thin slice only — not a live Microsoft Store listing; no code-signed upload; plan / Lifetime / credits stay device-local stubs until Store IAP.

**Explicitly NOT in 6H:** Partner Center publish, code signing CI, Store IAP receipts, mobile, cloud sync, AI narrator.

---

## PARKING LOT (явно отложено, не потеряно)

| Idea | Earliest | Why wait |
|------|----------|----------|
| EPUB WYSIWYG / Readium | after Wave 2.5 | text model enough for AI; polish ≠ Pro |
| PDF page viewer | after Wave 2.5 | same |
| Embeddings / hybrid search | after Wave 3b | FTS proves need; then cost |
| Full World Bible | Wave 4B | ✅ thin places/factions/rules; deeper trees later |
| One-click full novel | never as v1 | continuity hell; use multi-step |
| Dynamic Illustrations | Wave 5C | ✅ |
| Consistency checks | Wave 5D | ✅ |
| Study/Exam/Book Club modes | after Play | see Advanced Reading Modes — Study is FUTURE; not NOW |
| Node-editor plot canvas | late / post-4C | MVP list UI shipped in 4C; Figma-style canvas later |
| Mobile | Phase 6 | Windows retention first |
| Credits system | Wave 6E | ✅ stub packs; Store IAP later |
| CBZ / DOCX / HTML / MOBI / MD | demand-driven | FB2/TXT already shipped |

---

## FUTURE → ADVANCED AI READING / DERIVED EDITIONS

**Не NOW как фаза.** Не сдвигает Phase 6 Store / ICE craft как единственный приоритет — но **Condense MVP thin slice** начат по запросу («начинай»).

| Idea | Status | Spec |
|------|--------|------|
| **Libris Condense** / Сокращённое издание / Abridged Edition («Укоротизатор») | **MVP + follow-ups shipped** (mapping · pause/resume · continuity · side-by-side Compare · fiction/nonfiction · export · DB checkpoints) | [`docs/LIBRIS_CONDENSE.md`](./docs/LIBRIS_CONDENSE.md) |

**Shipped (thin):** Book Details → Create Abridged Edition; pages/% → global word budget (`LIBRIS_REFERENCE_PAGE_WORDS_RESEARCH`); Auto/Fiction/Nonfiction + modes that actually differ (prompts / extractive / weighted allocation); async job phases ANALYZING→ALLOCATING→CONDENSING→CONTINUITY→ASSEMBLING→COMPLETED/FAILED/CANCELLED/PAUSED; derived book `origin: abridged` + `sourceBookId` + `condenseMap`; side-by-side Compare overlay + Jump to original; pause/resume via DB `condense_checkpoints` (+ localStorage cache); thin continuity (name heuristic + optional junction AI); MD/EPUB export for abridged (Creator); open in reader; Creator gate; mock extractive offline. Summarize unchanged.

**Still FUTURE:** Compare Restore / Show More, richer genre importance maps, length re-condense, library nesting polish, cloud checkpoint sync, CREDITS beyond Creator.

---

## LIBRIS PLAY → INTERACTIVE BOOKS / ADVANCED DERIVED EXPERIENCES

**Активировано пользователем 2026-09-19:** начать разработку LIBRIS_PLAY.
Первая волна **P1 — deterministic text engine foundation**. Использует существующие модели Characters / Canon / Timeline / World Bible; отдельный parser не создаётся.

| Idea | Status | Spec |
|------|--------|------|
| **Libris Play** / Interactive Adaptation / Интерактивная адаптация книги | **ACTIVE RPG by user 2026-10-02 — P2b ✅; P2c unfinished** | [`docs/LIBRIS_PLAY.md`](./docs/LIBRIS_PLAY.md) |

**Concept:** отдельный product mode (не AI Panel / Ask AI / Studio) — превратить доступную книгу в text-first интерактивную игру в её мире. Canon vs Remix; Game Bible из book intelligence; **AI narrates, Libris owns state**; RPG mode с pluggable `RpgRuleset` (Libris Native + compatible third-party systems later). Visual/audio — после text MVP.

**P1 implemented:** `packages/core/src/play.ts` — confirmed source knowledge snapshot; trusted versioned scenarios; atomic actions; bounded stats/inventory; quest transitions; Canon/Remix branch facts; player knowledge projection; seeded checks; replay save codec pinned to scenario/ruleset versions. Regression tests: `packages/core/tests/play.test.mjs`.

**P1 scope:** engine and portable save format, not a playable app release. No AI calls or new dependencies. `libris-text@1` is a minimal text-game mechanic, not full Libris Native RPG.

**P2a implemented:** strict external scenario parser; AI-generated 3–6 scene draft with host-owned canon/identity/initial knowledge; bounded freeform intent mapping to legal choices; stale response guard; read-only desktop book/AI service. Draft remains `needs-content-review`; no automatic start. Availability no longer peeks at the next roll. Verification: 12 core + 9 AI tests; desktop TypeScript passes. Real provider quality is not yet verified.

**P2b implemented:** separate navigation/Book Details entry; source/role/knowledge setup; review/start; choices and bounded freeform; stats/inventory/quest/discovery view; immutable scenario + replay saves in `play_sessions`; compare-and-swap turn updates; publish UI state only after save; quota rollback; library backup v2 includes sessions and accepts v1. Verified: 26 tests, desktop TypeScript, production Vite build, isolated browser setup/review/play/reload/end flow. Full-app web preview blocked by pre-existing sql.js FTS5 limitation; native Tauri smoke and real-provider quality still pending.

**P2c (2026-09-22) PARTIAL:** reachability checks and validated-turn narration bridge are implemented. The player sees persisted turn consequences and a replay-verified decision journal after reload. Verified by core/AI/persistence tests and an isolated UI fixture. **Not done:** real-provider prose/semantic quality; native Tauri restart smoke. Scene prose is still static; **adaptation drafts persist before Start** (2026-09-23: SQLite, review on restore, backup v3; 18 AI/persistence tests and isolated UI reload verified). Richer Game Bible retrieval and newly generated freeform actions follow. Player-facing prose must be reviewed independently of structured knowledge filtering.

**User steering 2026-09-23:** RPG system setup prioritized explicitly: basic ability-check profiles, starting inventory and dice now implemented (see docs/LIBRIS_PLAY.md for limits). Full tabletop adapters, skills, combat and latest-edition parity remain unfinished. Native smoke remains open.

**Checkpoint 2026-09-30:** FATAL supplied-PDF (2004) ability adapter implemented and verified: 20 sub-abilities, five core averages, generation and tabular modifiers. 16 core + 21 AI/persistence tests and TypeScript pass; release EXE built and launched, existing Play turn 1 restored. Isolated browser RPG draft/reload/start/turn/resume passes with retained stats and inventory. Native creation/restart of a new RPG session and real-provider quality remain open; complete these before expanding skills/combat. Details and rules interpretation: `docs/LIBRIS_PLAY.md`.

**Previous Play sequence (before RPG steering):** 1) durable adaptation drafts before Start ✅ · 2) native restart/smoke · 3) real-provider validation · 4) richer Game Bible / freeform.

**Checkpoint 2026-10-03:** Freeform interpretation proposes a legal action for explicit player confirmation; confirmation validates game/scene/version/turn before persistence. Narration and interpretation are cancellable; cancelled late replies cannot mutate gameplay. 69 tests (36 reader/core + 33 AI/persistence/security), TypeScript, isolated browser cancellation → confirmation → inventory gain/cost → ending → reload verified. Native/provider checks remain open.

**Later:** full genre/role catalog, relationships/NPC lifecycle, RPG adapters, scalable save checkpoints, graphical/audio layers.

---

## FUTURE → ADVANCED READING MODES

**STATUS: FUTURE / NOT IMPLEMENTED** (docs only). Spec: [`docs/ADVANCED_READING_MODES.md`](./docs/ADVANCED_READING_MODES.md)

**Не NOW.** Не сдвигает Libris Play. Не sidebar soup: большинство — режимы/инструменты **внутри Reader**.

North star unchanged: **READ → UNDERSTAND → CREATE → REMIX → DRAW**. These deepen READ + UNDERSTAND only.

| Tier | Modes | Role |
|------|--------|------|
| **A** | Focus Reading · Auto Read · Smart Recap · Reference Companion | Natural reader extensions; reuse chrome / progress / spoilers / moat |
| **B** | Libris Study · Parallel Translation | Strategic AI; heavier UX + persistence / alignment |
| **C** | Character Lens, Timeline Exploration, Reading Replay, Language Learning, Research Mode, … | Parking Lot — one-liners in the spec |

| Mode | RU (working) | Lives in | Reuses |
|------|----------------|----------|--------|
| Focus Reading | Режим погружения | Reader **mode** | Reader chrome |
| Auto Read | Авточтение | Reader **mode** | Scroll / pagination |
| Smart Recap | Напомнить, что было | Reader **tool** | Progress + spoilers + Canon |
| Reference Companion | naming TBD | Reader **panel** | Characters / Canon / Timeline / FTS |
| Libris Study | Режим изучения | Reader-linked; workspace only if it outgrows | AI + FTS + notes + source locators |
| Parallel Translation | Параллельный перевод | Reader **layout mode** | Translate + paragraph alignment |

**Explicitly not this work:** production UI, routes, schemas, flags, prompts, Classic chrome implementation, enabling illustrations UI.

Play remains the only active implementation front (order in Play section above).

---

## DEPENDENCY GRAPH (умная)

```text
Phase 0 Craft ──► Phase 1 Durable ──► Phase 2 Pro AI ──► Phase 3 Moat
                      │                      │                │
                      │                   Wave 2.5            │
                      │                   Habit/Craft         │
                      │                      │                │
                      │                      ▼                ├── 3a FTS
                      │                   sticky Pro          ├── 3b Characters
                      └──── Track I SQLite ───────────────────┴── 3c Canon
                                                                     │
                                                                     ▼
                                                              Phase 4 Studio
                                                                     │
                                                                     ▼
                                                              Phase 5 Visual
                                                                     │
                                                                     ▼
                                                              Phase 6 Scale

Track P (providers) starts at Phase 2
Track M (money) soft-gates Phase 2, hard-gates 4–5
Track X follows proven desktop retention
```

**Critical insight:** Phase 2 (money) **не** блокируется EPUB viewer или embeddings.  
Phase 3 (moat) **блокирует** качественный Studio/Visual — но **режется на 3a/3b/3c**.  
Phase 4 **не** ждёт Visual. Visual **ждёт** Characters (3b) + Style Lock.

---

## MONETIZATION ALIGNMENT

| Tier | Unlocks around | Hard caps (6B) |
|------|----------------|----------------|
| Free | Phase 0–1 + limited AI | 40 cloud AI / day; no Studio / Visual cloud / created export |
| Pro (~$6.99) | Phase 2–3 (sell from Wave 2; deepen 2.5–3b) | 200 cloud AI / day; Studio/Visual still Creator |
| Creator (~$12.99–19.99) | Phase 4–5 | 500 cloud AI / day; Studio + export; 40 cloud images / day |
| Credits | heavy Studio + Visual | stub packs extend daily AI/Visual ✅ 6E (Store IAP later) |
| Lifetime | Phase 6 experiment | ✅ 6F stub → Creator forever (Store IAP later) |
| Multi-book compare | Creator (6D) | ✅ thin FTS |

Local / mock providers stay unlimited on every tier.

---

## CHANGE CONTROL

1. Новая фича → строка в Phase Detail **или** Parking Lot.
2. Ближайшая работа → только **Wave Plan**: сейчас **Libris Play** по повторному приоритету пользователя 2026-10-03. Сначала законченный игровой цикл и native-проверка, затем версионированные RPG-навыки; аудит надёжности сохранён в `docs/AUDIT_2026-10-02.md`.
3. Не плодить альтернативные Phase lists в других файлах — ссылка сюда.
4. UI всегда через `DESIGN_SYSTEM.md`.
5. Толстую фазу дроби на Waves; не склеивай Moat в один спринт.
