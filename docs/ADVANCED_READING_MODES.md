# Advanced Reading Modes

## Надёжность чтения — 2026-10-02

Этот раздел обновляет ограничения исторического отчёта ниже. Быстрое чтение сохраняет точное слово локально при изменении позиции: глава, абзац, смещение слова, текст слова и признак завершённой главы. При восстановлении повреждённые записи игнорируются; изменившийся текст возвращает к началу абзаца. Более новая позиция обычного чтения имеет приоритет. Точная позиция хранится на текущем устройстве в localStorage и не входит в ZIP-бэкап; общая БД по-прежнему получает главу/абзац при возврате к книге. Недоступность локального хранилища явно отображается.

Обратный шаг проходит реальные границы групп и предложений. Повторный Escape не запускает параллельное сохранение; клавиатурное управление не меняет позицию во время сохранения/загрузки и не обрабатывает IME/системные сочетания.

Проверено: `pnpm check` — 34 reader/core + 21 AI/persistence тест, TypeScript. Изолированный браузерный fixture: группы «Один.» → «Два три.» → «Четыре пять шесть семь», обратный шаг, выход/повторное открытие и reload без выхода с восстановлением точного слова. Production frontend и native EXE успешно собраны (`tauri build --no-bundle`). Полный native прогон шести режимов и реальный провайдер этим тестом не покрыты.

## Приоритет пользователя — 2026-10-01

### Native checkpoint — 2026-10-01

Проверена актуальная release-сборка в Windows: библиотека → книга → быстрое чтение → запуск ведения по строкам → продвижение текста → пауза пробелом → Home → возврат Esc → повторное открытие. Сохранились выбранный режим, скорость 250 слов/мин и глава 4; показ не возобновляется сам. Визуально подтверждены отсутствие наложений в панели с длинным названием главы и порядок «В библиотеку» → «Быстрое чтение» с разделителем. Это проверка классической читалки и режима ведения; полный native прогон остальных пяти режимов и стандартной читалки остаётся следующим шагом. Точное слово между сеансами по-прежнему не сохраняется.

Libris Play отложен прямым запросом пользователя. **Speed Reading теперь активная реализация**, исключение из исторического брифа ниже. Добавлены шесть способов показа текста: RSVP с фиксированной выделенной буквой, группы по 2–12 слов, ведение по фрагментам до 10 слов, маска текущего фрагмента, выделение первой половины слов, краткий показ (65% интервала виден, 35% скрыт). Это доступные режимы, не заявление о реализации всех существующих методик скорочтения. Ранее существовавшая автопрокрутка обычной читалки сохранена.

Общий экран доступен кнопкой «Быстрое чтение» из классического и стандартного вида. Скорость 60–1200 слов/мин, дополнительные паузы на пунктуации, выбор главы, позиция, старт/пауза и ручной шаг. Выделение начала слов — ручное чтение без таймера. Пробел, стрелки, Home/End работают при фокусе на тексте; Esc сохраняет позицию и возвращает к книге. После ухода из окна показ приостанавливается, главы не переключаются автоматически. Группы не пересекают абзацы и окончания предложений.

Настройки сохраняются локально. При возврате к книге сохраняются глава и текущий абзац в общей БД; точное слово не сохраняется, при закрытии всего приложения напрямую текущая сессия быстрого чтения может потеряться. Используется извлечённый текст главы; OCR, схема страницы PDF, упражнения на понимание и адаптивная оценка скорости не реализованы. Эффективность методик не обещается.

Проверка: TypeScript, 7 тестов токенизации/границ/тайминга/Unicode и существующей клавиатуры; production frontend и native EXE успешно собраны. Локальный UI на тестовой книге: RSVP start/pause, группы, маска, выделение слов, клавиша End, выбор второй главы и возврат к ней в классической читалке. Screenshot API дважды завершился timeout: визуальная проверка и запуск нового native EXE остаются непроверенными. Остальной документ ниже — исходная будущая архитектура; его запрет на Speed Reading заменён этим прямым запросом.

**STATUS: FUTURE / NOT IMPLEMENTED**  
**Канон фаз:** [`ROADMAP.md`](../ROADMAP.md)  
**Не NOW.** Не сдвигает Libris Play и не даёт права на UI, схемы, флаги или код.

Документ описывает **семью** будущих опытов чтения и понимания. Это архитектура продукта, не backlog спринта.

---

## 0. Explicit status

| Claim | Status |
|-------|--------|
| Product rationale + taxonomy | ◇ docs only |
| Focus Reading / Авточтение / Study / Parallel / Recap / Companion | ⬜ not implemented |
| ReaderMode enum / types | ⬜ not implemented |
| Persistence schemas | ⬜ not implemented |
| Sidebar destinations for these modes | ⬜ must not be added as a first move |

**Active product front remains Libris Play.** Next shippable slice (unchanged):

1. Persist Play adaptation draft before Start  
2. Native Tauri restart / smoke  
3. Real-provider quality validation  
4. Richer Game Bible / freeform actions afterward  

Classic chrome is parallel Track D craft, only when explicitly prioritized. Illustrations UI stays gated off.

---

## 1. Product rationale

Libris already has a durable Reader plus Understanding tools (Ask, Translate, Summarize, spoiler shield, FTS, Characters, thin Canon/Timeline). The risk of “more buttons” is real.

These modes exist to deepen **READ** and **UNDERSTAND**, not to replace:

```text
READ → UNDERSTAND → CREATE → REMIX → DRAW
```

Conceptual overlay (not a new north star):

```text
READ
    ├── Focus Reading
    ├── Auto Read
    └── Parallel Translation

UNDERSTAND
    ├── Smart Recap
    ├── Reference Companion
    └── Libris Study

CREATE        → Studio
REMIX         → Condense, Libris Play / derived experiences
DRAW          → Visual (UI currently gated)
```

**Quality bar:** each primary mode must improve reading, comprehension, learning, or returning to the book. If it only adds a destination, it stays in Parking Lot.

---

## 2. Mode taxonomy

### A. Top-level product spaces *(already conceptually present)*

Library · Reader · Studio · Libris Play

Do **not** add a new sidebar item for every reading capability.

### B. Reader modes / reader tools *(default home)*

| Capability | Likely shape |
|------------|----------------|
| Focus Reading | **Rendering mode** inside Reader |
| Auto Read | **Rendering / motion mode** inside Reader |
| Parallel Translation | **Rendering layout mode** inside Reader |
| Smart Recap | **Tool / prompt** at resume (not a layout) |
| Reference Companion | **Panel / sheet** (not a layout) |

### C. Specialized future workspaces

**Libris Study** may grow into a dedicated workspace. **Start** as a reader-linked capability (chapter → session), not a fifth nav peer to Library/Studio/Play.

---

## 3. Focus Reading

| | |
|--|--|
| EN | Focus Reading |
| RU | Режим погружения |

### User problem

Chrome (toolbar, AI, nav) competes with the page. Long sessions need the book to dominate without trapping the user.

### Product value

Hours of comfortable reading. Differentiator vs “chat bolted to a page.”

### Reuses

Reader chrome, progress, command palette, existing hide-chrome / fullscreen patterns, selection + AI (when chrome returns).

### New systems

Focus preferences; optional line/paragraph emphasis; dimming that does not rewrite CONTENT.

### MVP (future)

- Auto-hide non-essential chrome; book text + minimal progress  
- Controls return on pointer/touch/explicit command (never hover-only)  
- Content unchanged  

### Out of scope

Rewriting the book; hiding Close/Back with no keyboard/command path; requiring a mouse.

### Risks

Inaccessible hidden controls; mobile with no hover; fighting Classic vs Modern chrome.

### Dependencies

Durable Reader (Phase 1) ✅. DESIGN_SYSTEM visual QA.

### Why not NOW

Play stabilization first. Focus is craft on an already-working reader.

**Behaviors (later, not a checklist to ship at once):** fullscreen; line/paragraph focus; dim surroundings; minimal progress.

---

## 4. Auto Read

| | |
|--|--|
| EN | Auto Read |
| RU | Авточтение / Автопрокрутка |

### User problem

Hands-free continuous reading without tapping “next page” or jerking the scroll.

### Product value

Dedicated-reader feel; accessibility for long sessions; pairs later with TTS (not a substitute for Wave 6C TTS).

### Reuses

Reader scroll/pagination (`readerFlow`), progress persistence, chapter boundaries, existing Listen/TTS as optional companion later.

### New systems

Frame-stable motion clock (not naive `setInterval` jumps); speed model; pause/resume; optional sleep timer.

### MVP (future)

Start / Pause; one speed control (Slower ← → Faster); keyboard/button nudge; resume last speed; stop must be obvious.

### Out of scope

AI narrator; audiobook export; “speed reading” RSVP as v1.

### Risks

Jank, layout thrash, lost reading position, conflict with paginated ICE vs scroll, vestibular / reduced-motion.

### Dependencies

Stable Reader layout (Phase 1 + ICE). Research timing vs column/page flow.

### Why not NOW

Needs motion architecture, not a timer hack. Play first.

**Quality:** movement must be frame-stable. Architecture should support precise speed/timing. **Do not implement now.**

---

## 5. Libris Study

| | |
|--|--|
| EN | Libris Study |
| RU | Режим изучения |

### User problem

Nonfiction / textbooks / dense chapters are hard to *retain*. Summarize is not practice.

### Product value

UNDERSTAND as active learning: ideas → questions → answers → review. Distinct from Ask (conversation) and Summarize (passive digest).

### Pipeline (full vision — not one wave)

```text
BOOK / CHAPTER
    → KEY IDEAS
    → DEFINITIONS
    → QUESTIONS
    → FLASHCARDS
    → QUIZ
    → REVIEW
```

### Reuses

AI providers (Track P); FTS / paragraph IDs; notes; spoiler bound; chapter selection; optional Characters/Canon for named entities.

### New systems

Study session persistence; question/answer records; source locators on every generated item; later: flashcards, spaced review, glossary.

### Thin MVP (future — one slice)

Select chapter → generate key ideas → generate 5–10 questions **with source refs** → user answers → AI checks → save session.

Do **not** ship flashcards + MCQ + spaced repetition + glossary in the same wave.

### Source traceability (required)

```text
Question: Why does X happen?
Source: Chapter 5 · paragraph / location
→ Show source · Jump to passage · Explain answer
```

No detached quiz bank without locators. Avoid hallucinated study material.

### Out of scope (v1)

Course LMS; multi-book exams; Study as sidebar peer to Play; Book Club.

### Risks

Hallucinated Q&A; spoilers in later-chapter questions; cost (cloud AI); treating Study as “more Summarize.”

### Dependencies

Wave 2 AI ✅, Wave 3a FTS ✅, chapter model ✅. Spaced review later.

### Why not NOW

Larger UX + persistence than Focus/Recap; after Play. Parking Lot “Study/Exam” is this family, not a competing spec.

---

## 6. Parallel Translation

| | |
|--|--|
| EN | Parallel Translation |
| RU | Параллельный перевод |

### User problem

Selection Translate is one-shot. Learners and bilingual readers want **aligned** original + translation while turning pages.

### Product value

Deepens READ for foreign-language books without a second app.

### Reuses

Existing Translate modes (Literal / Natural / Literary / Simple); Reader paragraphs; spoiler-irrelevant for translation of visible text.

### New systems

Layout (desktop columns vs mobile stack); **alignment unit** (paragraph default; sentence optional after research); cache of translated blocks; language pair prefs.

### Alignment

Not two unrelated blobs:

```text
source block  ↕  translated block
```

Prefer paragraph/section if sentence-level ruins literary quality. Granularity is a research question — do not freeze it in a schema now.

### Future view modes

Original only · Translation only · Parallel · Translate selection (already exists as tool).

### MVP (future)

Visible chapter/page: paragraph-aligned original | translation; switch Original / Parallel; reuse current translator settings.

### Out of scope (v1)

Full Language Learning Mode (tap-word SRS, frequency decks). Whole-book pretranslate as default (cost).

### Risks

Layout shift vs ICE two-column; cost; alignment drift; EPUB/PDF later.

### Dependencies

Wave 2 Translate ✅. Reader layout stability.

### Why not NOW

Layout + cache + cost; Play first. Language Learning is **secondary** on this foundation.

---

## 7. Smart Recap

| | |
|--|--|
| EN | Smart Recap |
| RU | Напомнить, что было |

### User problem

Returning after days: “Where was I, and what do I need to remember *to continue*?”

### Product value

Resume habit. Distinct from **Summarize** (literary/structural digest) and **Ask** (open Q&A).

Example prompt:

> You last read this book 12 days ago. Recap?  
> [ 30 sec ] [ 2 min ] [ Detailed ]

Possible content: recent events; character state; unresolved questions; location/situation; relationships; last objective — **only up to current position**.

### Position-aware

```text
BOOK KNOWLEDGE
    → CURRENT READING POSITION
    → ALLOWED CONTEXT
    → RECAP
```

Reuse spoiler shield / progress / Canon. Do **not** invent a second spoiler engine.

### Reuses

Progress, spoiler modes, thin Canon/Timeline, Characters, FTS, Ask/Summarize providers.

### New systems

Recap length presets; optional recap history; resume CTA into Reader at saved position.

### MVP (future)

If last-open is older than N days: offer recap → 30s/2min using allowed context → Continue reading.

### Out of scope

Full-book summaries; analysis essays; future spoilers; replacing Summarize.

### Risks

Spoiler leaks; recap that is just chapter summarize; stale Canon.

### Dependencies

Wave 2 spoilers ✅, Wave 3b/3c moat ✅ (quality). Usable thin even with progress-only context.

### Why not NOW

High value but secondary to Play. Natural after Play when returning to READ retention.

---

## 8. Reference Companion

| | |
|--|--|
| EN | Reference Companion |
| RU | Справочник книги / Помощник по книге *(naming not finalized)* |

### User problem

Names, places, terms appear; the reader needs **what is known so far**, not Wikipedia and not a spoiler wiki.

Example: tap «Армитаж» → Henry Armitage, librarian, first seen ch. 2, facts **up to current chapter**.

Possible sections: Characters · Locations · Terms · Timeline · Relationships · Notes.

### Reuses *(mandatory — no second parser)*

```text
BOOK INTELLIGENCE (Characters, Canon, Timeline, FTS, Book DNA where useful)
    → REFERENCE COMPANION
```

Not: Reader → independent extraction stack.

### Spoiler safety *(essential)*

| Layer | Meaning |
|-------|---------|
| Safe at position | Facts allowed by current shield / chapter bound |
| Full book | Only if user explicitly chooses Full spoilers |

Must not leak future identities, deaths, betrayals, later relationships.

### New systems

Entity click targets in text or a lookup; panel (desktop) / sheet (mobile); bound vs full toggle reusing existing spoiler prefs.

### MVP (future)

Open companion on character/term from current chapter → spoiler-safe dossier → jump to mention (FTS).

### Out of scope (v1)

New graph DB; Character Lens arc UI; Timeline Exploration canvas.

### Risks

Duplicate Characters UI; spoiler bugs; noisy term highlighting.

### Dependencies

Wave 3a–3c ✅. Quality scales with Canon completeness.

### Why not NOW

Moat exists; Companion is a **surface**, not a new moat. After Play.

---

## 9. Secondary candidates (Parking Lot — one line each)

| Idea | Definition | Likely dependency | Why not NOW |
|------|------------|-------------------|-------------|
| **Character Lens** | Follow one character: appearances, scenes, arc | Characters / Canon / Timeline | Extra surface on 3b; Play first |
| **Timeline Exploration** | Interactive chronology with jump-to-source | Thin Timeline (3c) | Canvas/UX; 3c is list-thin |
| **Reading Replay** | *User* journey (sessions, highlights, AI notes) — not book timeline | Notes, progress, AI notes | Telemetry/history product; not READ quality v1 |
| **Quote Mode** | Capture/share quotes with location | Highlights / notes | Nice-to-have |
| **Notebook Mode** | Book-centric notebook beyond notes sheet | Notes | Overlaps notes; avoid dual systems |
| **Research Mode** | Work across many books: passages, terms, citations | Multi-book FTS (6D) + later retrieval | Needs mature cross-book retrieval |
| **Edition Compare** | Compare editions/versions of the *same* work | VERSIONS / Condense compare | Different from 6D multi-book phrase search |
| **Read Aloud fullscreen** | Immersive TTS chrome | Wave 6C TTS | TTS exists; skin later |
| **Bedtime Mode** | Dim, warm paper, auto-stop | Reader paper + Auto Read/TTS | Comfort skin |
| **Speed Reading** | RSVP / rapid serial | Reader rendering | Accessibility/quality risk; not Focus |
| **Presentation Mode** | Cast/present a passage | Reader | Niche |
| **Language Learning Mode** | Word tap, known/learning, frequency, decks | Parallel Translation | Secondary on Parallel; not a primary mode |

Do not expand these into full specs until a primary mode is sticky.

---

## 10. Existing-system reuse map

| Mode | Reuse | Do not duplicate |
|------|--------|------------------|
| Focus | Reader chrome, palette | New reader engine |
| Auto Read | `readerFlow`, progress | Naive timers; new paginator |
| Study | Providers, FTS, notes, spoilers | Detached quiz corpus |
| Parallel Translation | Translate modes, paragraphs | Second translator |
| Smart Recap | Progress + spoiler + Canon | Second spoiler model |
| Reference Companion | Characters, Canon, Timeline, FTS | New extraction pipeline |

One Book Model forever: **CONTENT · CANON · MEMORY · VISUAL BIBLE · VERSIONS**. These modes must not fork CONTENT.

---

## 11. Reader-mode architecture (considerations only)

Conceptual:

```text
Reader
  → ReaderMode?  NORMAL | FOCUS | AUTO_READ | PARALLEL_TRANSLATION
  → ReaderTools  Recap, Companion, Study entry, existing AI panel
```

**Do not implement enums/types now.**

Not every capability is a rendering mode. Recap and Companion are tools/panels. Study may be a session workspace linked from the Reader.

Requirements if/when implemented:

- No unnecessary book rerenders  
- Preserve position, highlights, notes, selection, AI context  
- Classic vs Modern chrome: modes follow chrome, not a third skin  
- ICE layout vs standard reader: Auto Read / Parallel need explicit design per layout  

---

## 12. Spoiler considerations

| Mode | Spoiler stance |
|------|----------------|
| Focus / Auto Read | N/A (same text) |
| Parallel Translation | Visible text only |
| Smart Recap | **Hard bound** to current position |
| Reference Companion | Safe-at-position vs Full, user-explicit |
| Study | Questions only from selected/allowed chapters |

Reuse Libris spoiler shield + Canon flags. Companion and Recap fail the product if they leak ahead.

---

## 13. Mobile-aware UX (planned, not now)

Desktop-first; mobile is Phase 6 Parking Lot. Modes must not assume: permanent sidebars, hover, mouse, keyboard-only, large screen.

| Capability | Desktop | Mobile (later) |
|------------|---------|----------------|
| Companion | Side panel | Bottom sheet / full-screen card |
| Parallel | Two columns | Stacked or switchable blocks |
| Focus | Auto-hide chrome | Tap to reveal; large targets |
| Recap | Modal / inline card | Same, full-width |
| Study | Linked workspace | Full-screen session |

Critical functions never hover-only.

---

## 14. Persistence implications *(no schemas now)*

| Eventually persist | Notes |
|--------------------|--------|
| Focus on/off, last used | Local prefs |
| Auto Read speed | Local prefs |
| Parallel language + view mode | Per book or global — decide later |
| Study sessions / answers / progress | Needs storage when Study ships |
| Recap history | Optional; not required for MVP |
| Companion | Prefer live query of Canon; persist UI open state only if useful |

Do not add tables in this task.

---

## 15. Priority tiers *(no dates)*

**After Play is stable.** Classic chrome does not jump the queue.

### Tier A — high value / natural reader extensions

Focus Reading · Auto Read · Smart Recap · Reference Companion  

Improve reading in-place; reuse current systems; low product fragmentation.

### Tier B — strategic AI modes

Libris Study · Parallel Translation  

Strong value; heavier UX, alignment/cost, persistence.

### Tier C — exploration / later

Character Lens, Timeline Exploration, Reading Replay, Language Learning, Research Mode, Speed Reading, and the rest of §9.

---

## 16. Dependencies

```text
Phase 1 Reader ──────────────► Focus, Auto Read
Phase 2 Translate/Summarize ─► Parallel, Recap (providers)
Phase 3a FTS ────────────────► Companion jump, Study sources
Phase 3b/3c Characters/Canon ► Companion quality, Recap quality
Wave 6C TTS ─────────────────► optional Read Aloud / bedtime later
Wave 6D multi-book ──────────► Research Mode later
Libris Play (ACTIVE) ────────► must finish current slice first
```

Nothing here unblocks Play. Play does not wait on these modes.

---

## 17. Accessibility

- Keyboard path for every critical control  
- Screen readers where practical  
- `prefers-reduced-motion` for Auto Read / Focus dimming  
- Font scaling and contrast (paper vs leather chrome)  
- Touch targets  
- Focus must not hide chrome with no way back  
- Auto Read must be easy to **stop**  

---

## Change control

Edits to this family: update this file **and** a row in `ROADMAP.md` (FUTURE / Parking Lot). Do not create a second phase list. UI, when eventually built, goes through `DESIGN_SYSTEM.md`.
