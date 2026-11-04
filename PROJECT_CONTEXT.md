# PROJECT CONTEXT: AI-NATIVE BOOK PLATFORM

Ты работаешь над коммерческим продуктом, а не просто demo или pet-project.

**North star (расширение 2026):** Libris AI — не только AI-читалка, а платформа

> **READ → UNDERSTAND → CREATE → REMIX** (+ visual layer)

Спеки:

* **Roadmap (чеклист фаз):** [`ROADMAP.md`](./ROADMAP.md)
* **UI/UX contract (обязательный):** [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md)
* AI Book Studio — [`AI_BOOK_STUDIO.md`](./AI_BOOK_STUDIO.md)
* Visual Book Engine — [`VISUAL_BOOK_ENGINE.md`](./VISUAL_BOOK_ENGINE.md)
* Libris Condense / Сокращённое издание — MVP shipped; follow-ups in [`docs/LIBRIS_CONDENSE.md`](./docs/LIBRIS_CONDENSE.md)
* **IN DEVELOPMENT** — Libris Play / Interactive Adaptation (P2b ✅; P2c 🔧 mechanics in code; next: persist draft before Start → native smoke → real-provider quality): [`docs/LIBRIS_PLAY.md`](./docs/LIBRIS_PLAY.md)
* **FUTURE / NOT IMPLEMENTED** — Advanced Reading Modes (Focus, Auto Read, Study, Parallel Translation, Recap, Companion): [`docs/ADVANCED_READING_MODES.md`](./docs/ADVANCED_READING_MODES.md)

Studio thin slice (Wave 4) + World Bible (4B) + Plot (4C) + Continuity/Editorial (4D) + Remix (4E) shipped; Visual Engine through Wave 5E (packs / illustrated export); Phase 6A–6H shipped. **Product note:** paid plan / Lifetime / credits UX removed — Studio, Condense, export, multi-book open to all; illustrations / Visual Bible UI gated off (`ILLUSTRATIONS_UI_ENABLED`, code kept).  
Core — единый объект книги:

```text
BOOK → CONTENT + CANON + MEMORY + VISUAL BIBLE + VERSIONS
```

---

## 1. ИДЕЯ ПРОДУКТА

Мы создаём современную кроссплатформенную AI-платформу для книг: чтение, понимание, создание и remix.

Рабочее название: **Libris AI** (имя может измениться; архитектура не должна быть привязана к бренду).

Главная идея:

> Это не «читалка с ChatGPT сбоку».
> Это AI-native layer for books — интеллект внутри книги: контекст, персонажи, события, прогресс чтения; позже — создание и remix.

Пользователь должен ощущать, что у него есть интеллектуальный помощник, который действительно «читает книгу вместе с ним» — а затем может помочь создать новую.

Поддерживаемые форматы в перспективе:

* EPUB
* PDF
* FB2
* TXT
* MOBI
* Markdown
* другие форматы в будущем
* **created / remixed books** (нативный Book Model, не только импорт)

## 2. ОСНОВНАЯ ПРОДУКТОВАЯ ИДЕЯ

Чтение всегда остаётся главным действием.

AI не должен постоянно мешать интерфейсу.

Основной UX:

Книга → выделение текста → компактные AI-действия:

* Explain
* Translate
* Summarize
* Ask AI
* Add Note

AI должен быть контекстным.

Например пользователь пишет:

> «Почему он так поступил?»

Система должна понимать, кто именно имеется в виду, исходя из текущей сцены и контекста книги.

## 3. KILLER FEATURES

Приоритетные AI-функции:

### AI Book Chat

Разговор с книгой с учётом:

* текущей страницы;
* текущего абзаца;
* текущей главы;
* предыдущего прочитанного контекста;
* персонажей;
* событий;
* пользовательских заметок.

### Spoiler Protection

AI должен знать прогресс пользователя.

Ответы не должны автоматически раскрывать события, которые пользователь ещё не прочитал.

Пример:

> «Причина становится известна позже. Показать спойлер?»

Режимы:

* Safe / No Spoilers
* Current Chapter
* Entire Book

### Translation

Перевод выделенного текста.

Режимы:

* Literal
* Natural
* Literary
* Simple

Дополнительно:

* объяснение перевода;
* объяснение слов;
* объяснение грамматики.

### Summarization

Уровни:

* sentence
* paragraph
* scene
* chapter
* part
* whole book

Стили:

* TL;DR
* 5 bullets
* Detailed
* Plot-focused
* Character-focused
* Themes
* No spoilers

### Semantic Search

Пользователь может искать не только слова.

Примеры:

> «Где впервые обсуждается предательство?»

> «Покажи все сцены, связанные со страхом»

> «Где Пол разговаривал с Джессикой о будущем?»

### Character Intelligence

Для каждого персонажа потенциально хранить:

* имя;
* aliases;
* первое появление;
* связи;
* события;
* упоминания;
* текущий статус;
* описание;
* timeline.

AI должен уметь отвечать:

> «Что мы знаем об этом персонаже на данный момент?»

строго с учётом прогресса пользователя.

### Timeline

Автоматическое извлечение:

* событий;
* дат;
* последовательности;
* персонажей;
* мест.

### AI Notes

Выделенный текст может превращаться в структурированную заметку.

Например:

Quote → Meaning → Themes → Characters → Chapter

## 4. AI MEMORY GRAPH

Это одна из самых важных архитектурных идей проекта.

Не ограничиваться примитивным RAG вида:

document → chunks → embeddings → similarity search.

Книга должна постепенно превращаться в структурированную модель знаний:

Book
├── Chapters
│   ├── Scenes
│   ├── Paragraphs
│   └── Events
├── Characters
│   ├── Relationships
│   ├── Appearances
│   └── Timeline
├── Locations
├── Themes
├── Quotes
├── Concepts
└── User Notes

AI должен уметь использовать как semantic retrieval, так и структурированный контекст.

## 5. АРХИТЕКТУРНЫЙ ПОДХОД

Никогда не связывать AI напрямую с конкретным форматом EPUB/PDF.

Pipeline:

Raw Document
↓
Document Parser
↓
Normalized Book Model
↓
Chapter / Scene / Paragraph / Sentence
↓
Knowledge Extraction
↓
Embeddings + Full Text Search + Knowledge Graph
↓
Context Engine
↓
AI Provider

Это позволит позже легко добавлять новые форматы.

## 6. AI PROVIDER ABSTRACTION

Не привязывать архитектуру к одному AI-провайдеру.

Нужен единый abstraction layer.

В перспективе поддержать:

* OpenAI
* Anthropic
* Google Gemini
* Ollama
* LM Studio
* OpenAI-compatible endpoints
* другие провайдеры

Пользователь должен иметь возможность выбрать модель.

## 7. LOCAL-FIRST

Очень желательно строить архитектуру с local-first принципом.

Книга пользователя не должна автоматически отправляться в облако.

Потенциальная схема:

Local books

* Local SQLite
* Local search
* Local embeddings
* Optional local LLM
* Optional cloud AI

Поддержка Ollama особенно важна.

Это может стать сильной частью позиционирования:

> Your books. Your data. Your AI.

## 8. ТЕХНОЛОГИЧЕСКИЙ СТЕК

Предпочтительный основной стек:

* Tauri 2
* React
* TypeScript
* SQLite

Для EPUB использовать зрелый reader/rendering stack.

Для PDF использовать PDF.js или эквивалентное решение.

Для поиска:

* SQLite FTS5
* vector search / embeddings
* гибридный retrieval

Не использовать чрезмерно сложные технологии без необходимости.

Главный принцип:

> Простая архитектура, которую можно реально поддерживать одним небольшим разработчиком.

## 9. CROSS-PLATFORM STRATEGY

Первая главная платформа:

### Windows

После проверки продукта:

* Microsoft Store
* Android
* macOS
* Linux
* потенциально iOS

Не пытаться одновременно идеально поддержать все платформы на первом этапе.

## 10. MONETIZATION

Проект изначально должен быть спроектирован как коммерческий продукт.

Предварительная модель:

### Free

* полноценное чтение;
* библиотека;
* bookmarks;
* highlights;
* notes;
* ограниченное количество cloud AI запросов.

### Pro

Ориентир:

$6.99/month

или

$59.99/year

Функции:

* AI Book Chat;
* translation;
* summaries;
* semantic search;
* spoiler protection;
* character intelligence;
* advanced AI notes;
* knowledge graph;
* cloud AI.

### Ultimate / Creator

Ориентир:

$12.99–19.99/month

Для power users и **AI Book Studio** (см. `AI_BOOK_STUDIO.md`):

* более высокие AI limits;
* более сильные модели;
* deep book analysis;
* advanced TTS;
* multi-book analysis;
* расширенная AI memory;
* Book DNA / World Builder / Plot Engine;
* Remix + versioning;
* long-form generation.

Подробности тарифов Creator: `AI_BOOK_STUDIO.md` §17.

### Early Founder Lifetime

Для первых пользователей можно протестировать:

$39.99–49.99 one-time (QA label in Settings: $44.99).

**Wave 6F ✅:** stub activate on-device → Creator entitlements forever; Store IAP later.

**Wave 6G ✅:** file ZIP library backup / restore (account-less); cloud sync later.

ВАЖНО:

Не строить бизнес вокруг продажи самих книг.

Продукт продаёт инструменты работы пользователя с его книгами.

## 11. ПРОДУКТОВАЯ ФИЛОСОФИЯ

Главная задача:

Не создать «ещё один PDF reader».

Нужно создать продукт, который заставляет пользователя подумать:

> «После этой читалки мне неудобно читать обычным способом».

AI должен ощущаться частью чтения, а не дополнительным chatbot window.

Главные качества:

* fast;
* clean;
* beautiful;
* contextual;
* private;
* extensible;
* commercially viable.

## 12. MVP / ROADMAP

Не строить весь vision сразу.

**Канон:** [`ROADMAP.md`](./ROADMAP.md) (фазы 0–6 + Waves + Parking Lot).

```text
0 Craft Shell → 1 Durable Reader → 2 Pro Understanding
→ 3 Knowledge Moat → 4 Studio → 5 Visual → 6 Platform Scale
```

Ближайшие волны: **Phase 6H** Microsoft Store packaging ✅ → next Platform thin (Store listing/IAP or mobile) · optional **4F** Long-form.

**UI:** [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md).
## 13. КОММЕРЧЕСКИЙ ПРИНЦИП

Не добавляй функции только потому, что они технически интересные.

Для каждой крупной функции задавай вопрос:

> Does this increase user value, retention, differentiation, or willingness to pay?

Мы хотим построить настоящий продукт.

Не нужно:

* overengineering;
* бесконечное добавление фич;
* сложность ради сложности;
* архитектура enterprise-scale без необходимости.

## 14. РАЗРАБОТКА ЧЕРЕЗ CURSOR

Работай как senior product engineer.

Перед крупными изменениями:

1. Изучи существующую архитектуру.
2. Не ломай работающие функции.
3. Переиспользуй существующие компоненты.
4. Не создавай дублирующие abstraction layers.
5. Пиши maintainable TypeScript.
6. Делай компоненты модульными.
7. Добавляй типы.
8. Учитывай Windows-first UX.
9. Держи архитектуру готовой к mobile/cross-platform.
10. Не привязывай core business logic к UI.

Если задача большая, разбивай её на небольшие последовательные этапы.

## 15. DESIGN PRINCIPLES

Интерфейс должен быть:

* минималистичным;
* современным;
* спокойным;
* ориентированным на текст;
* быстрым;
* без визуального шума.

Книга всегда должна оставаться визуальным центром.

AI-panel должен открываться по необходимости.

Избегай ощущения:

> «ChatGPT wrapped in an ebook reader».

Мы строим:

> «A new kind of reader.»

## 16. САМОЕ ВАЖНОЕ

Всегда держи в голове три уровня:

PRODUCT
→ что получает пользователь?

TECH
→ как сделать это надёжно?

BUSINESS
→ почему человек будет возвращаться и платить?

Любое решение оценивай сразу по этим трём направлениям.

Конечная цель проекта:

Создать кроссплатформенную AI-читалку, которую можно вывести на рынок, получить первых пользователей, монетизировать через подписку и постепенно превратить в полноценный коммерческий продукт.

Не относись к проекту как к игрушке.

Относись к нему как к потенциальному продукту, который должен зарабатывать деньги.
