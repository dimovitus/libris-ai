# MAJOR PRODUCT UPDATE: AI READER + AI BOOK CREATOR

UI Studio surfaces must follow [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md) (§11–13). Phase order: [`ROADMAP.md`](./ROADMAP.md).

Это важное расширение исходной концепции проекта.

Проект больше не должен рассматриваться только как AI-читалка.

Конечная концепция:

> **AI-native platform for reading, understanding, creating and remixing books.**

Рабочее название проекта пока остаётся **Libris AI**, но архитектура и UI должны допускать дальнейшее переименование.

---

# 1. НОВАЯ ПРОДУКТОВАЯ ИДЕЯ

Продукт объединяет два основных мира:

## READ

Пользователь читает собственные книги:

* EPUB
* PDF
* FB2
* TXT
* и другие форматы в будущем.

## CREATE

Пользователь может создавать собственные книги с помощью AI.

Дополнительно:

## UNDERSTAND

AI понимает книгу, контекст, персонажей, события, темы и прогресс чтения.

## REMIX

Пользователь может перерабатывать созданный материал:

* менять стиль;
* менять тон;
* менять жанровые особенности;
* менять структуру;
* менять финал;
* расширять главы;
* сокращать;
* переписывать;
* адаптировать формат.

Главная концепция:

```text
READ
  ↓
UNDERSTAND
  ↓
CREATE
  ↓
REMIX
  ↓
READ
```

Это должна быть единая экосистема, а не несколько случайно связанных AI-инструментов.

---

# 2. ОСНОВНОЙ UX-ПРИНЦИП

Главный объект приложения — **книга**.

Книга может быть:

1. импортированной пользователем;
2. созданной пользователем;
3. переработанной пользователем;
4. изучаемой пользователем вместе с AI.

AI должен ощущаться не как отдельный ChatGPT-клон, а как интеллект, встроенный внутрь книги.

Не строить UX по принципу:

> «Слева книга, справа огромный чат».

Нужен принцип:

> **Book first, AI when needed.**

---

# 3. НОВЫЙ ГЛАВНЫЙ РАЗДЕЛ: AI BOOK STUDIO

В приложении должен существовать отдельный раздел:

## AI Book Studio

Он отвечает за создание новых книг.

Основные этапы:

```text
IDEA
↓
GENRE
↓
STYLE
↓
WORLD
↓
CHARACTERS
↓
PLOT
↓
STRUCTURE
↓
CHAPTERS
↓
SCENES
↓
DRAFT
↓
CONTINUITY CHECK
↓
EDITORIAL PASS
↓
FINAL BOOK
```

НИКОГДА не пытаться генерировать большую книгу одним гигантским prompt.

Генерация должна быть многоэтапной и контролируемой.

---

# 4. BOOK CREATOR: НАСТРОЙКИ

Пользователь должен иметь визуальный конструктор книги.

Основные параметры:

## Genre

* Fantasy
* Dark Fantasy
* Sci-Fi
* Horror
* Thriller
* Mystery
* Romance
* Drama
* Historical
* Adventure
* Comedy
* Literary Fiction
* и другие.

## Subgenres

Позволять выбирать несколько поджанров.

Например:

```text
Fantasy
+ Horror
+ Mystery
```

## Tone

Например:

```text
Darkness
Hope
Seriousness
Humor
Tension
Melancholy
Whimsy
```

## Writing characteristics

Параметры:

* sentence complexity;
* vocabulary complexity;
* metaphor density;
* description density;
* dialogue density;
* internal monologue;
* pacing;
* narrative intimacy;
* emotional intensity;
* experimentalism.

## Point of View

* First person
* Second person
* Third person limited
* Third person omniscient
* Multiple POV

## Length

Поддерживать:

* short story;
* novella;
* novel;
* long novel;
* custom target.

Пользователь должен иметь возможность указывать приблизительное количество:

* слов;
* глав;
* страниц.

Важно:

страницы являются приблизительной целью, потому что фактическое число страниц зависит от шрифта, размера страницы и оформления.

## Ending

Не ограничиваться happy/bad.

Поддержать:

* Happy
* Bittersweet
* Tragic
* Open
* Twist
* Pyrrhic victory
* Hopeful
* Bleak
* Unexpected
* AI decides

Дополнительные sliders:

```text
Hope
Closure
Surprise
Emotional impact
```

## Content intensity

Параметры:

* violence;
* romance;
* horror;
* profanity;
* emotional intensity;
* mature themes.

Эти параметры должны быть реализованы как настройки художественного контента, а не как безусловная генерация запрещённого содержания.

---

# 5. BOOK DNA

Создать концепцию:

## Book DNA

Это компактный структурированный профиль книги.

Например:

```text
Genre: Dark Fantasy
Subgenres: Horror, Mystery

Darkness: 90%
Mystery: 80%
Romance: 30%
Violence: 70%
Humor: 15%

Pacing: 85%
Description: 75%
Dialogue: 55%

Hope: 15%
Surprise: 90%
Closure: 40%

POV: Third Person Limited
Ending: Tragic
Target: 100,000 words
```

Book DNA должна храниться в структурированном формате и использоваться генератором.

AI не должен полагаться только на тексты предыдущих prompt.

---

# 6. WORLD BUILDER

Перед написанием большой книги AI должен уметь создать World Bible.

Структура может включать:

```text
World
├── Countries
├── Cities
├── Cultures
├── Religions
├── Factions
├── Politics
├── Technology
├── Magic
├── History
├── Geography
└── Rules
```

Пользователь должен иметь возможность вручную менять любую часть.

Важно:

AI должен уважать явно заданные пользователем правила мира.

---

# 7. CHARACTER SYSTEM

Каждый персонаж должен быть отдельной сущностью.

Пример:

```text
Character
├── Name
├── Aliases
├── Age
├── Appearance
├── Personality
├── Motivation
├── Goals
├── Fears
├── Relationships
├── Backstory
├── Secrets
├── Arc
└── Current State
```

Каждый персонаж должен иметь relationship graph.

Например:

```text
Anna
 ├── loves → Mark
 ├── hates → Victor
 └── trusts → Elena
```

AI должен учитывать состояние персонажей на текущей стадии книги.

---

# 8. PLOT ENGINE

Создание книги должно происходить через структурированный сюжет.

Например:

```text
Book
→ Parts
→ Acts
→ Chapters
→ Scenes
→ Beats
```

Каждая сцена может хранить:

```text
Scene
├── Location
├── Time
├── Characters
├── Goal
├── Conflict
├── Turning Point
├── Outcome
├── Foreshadowing
└── Required Facts
```

Это необходимо для уменьшения логических ошибок длинных генераций.

---

# 9. CANON / CONTINUITY ENGINE

Очень важная часть продукта.

У книги должен существовать **Canon**.

Canon включает:

* факты мира;
* факты персонажей;
* уже произошедшие события;
* отношения;
* правила;
* раскрытые и нераскрытые секреты;
* timeline;
* foreshadowing;
* unresolved plot threads.

После генерации каждой крупной части делать проверку:

```text
Draft
↓
Continuity Check
↓
Canon violations?
↓
Timeline problems?
↓
Character inconsistencies?
↓
World-rule violations?
↓
Fix / Accept
```

Цель:

Не допускать ситуации, когда персонаж сначала боится огня, а через несколько глав спокойно живёт внутри огненного храма без объяснения.

---

# 10. AI MEMORY GRAPH

Исходная идея AI Memory Graph теперь становится общей инфраструктурой и для чтения, и для создания.

Структура:

```text
Book
├── Chapters
├── Scenes
├── Paragraphs
├── Characters
├── Locations
├── Events
├── Themes
├── Concepts
├── Quotes
├── Relationships
├── Timeline
├── Canon
└── User Notes
```

Для импортированной книги граф извлекается.

Для новой книги граф создаётся постепенно во время разработки.

Это одна из ключевых технологий продукта.

---

# 11. СОЗДАНИЕ КНИГИ ДОЛЖНО БЫТЬ ИНТЕРАКТИВНЫМ

Не только:

> Generate

Нужен режим:

## AI Co-Author

Пользователь может совместно работать с AI.

Пример:

```text
User:
"В дверь постучали три раза."

AI suggests:

A. Вошёл Виктор.
B. Никого не оказалось.
C. Стучал человек, которого Елена считала погибшим.

[Choose A]
[Choose B]
[Choose C]
[Write my own]
```

Выбор пользователя становится частью Canon.

---

# 12. РЕЖИМ «SURPRISE ME»

Добавить специальные элементы случайности.

Например:

```text
Surprise Me
```

AI получает свободу изменить:

* поворот;
* персонажа;
* событие;
* концовку;
* второстепенную линию.

Но обязан соблюдать основные ограничения Book DNA и Canon.

---

# 13. REMIX ENGINE

Для созданной книги пользователь должен иметь возможность делать:

* rewrite style;
* change tone;
* alter pacing;
* expand chapter;
* compress chapter;
* change POV;
* change ending;
* increase/decrease romance;
* increase/decrease horror;
* create alternate ending;
* create alternate timeline;
* turn prose into screenplay;
* turn prose into synopsis.

Важно:

Remix не должен уничтожать исходную версию.

Использовать version history.

Пример:

```text
Book
├── Original
├── Darker Version
├── Alternate Ending
└── First Person Version
```

---

# 14. VERSIONING

Книга должна поддерживать версии.

Минимально:

```text
Original
↓
Revision 1
↓
Revision 2
↓
Alternate Ending
```

Пользователь должен иметь возможность:

* сравнить версии;
* откатиться;
* создать branch;
* назвать версию;
* удалить экспериментальную версию.

---

# 15. READER И CREATOR ДОЛЖНЫ ИСПОЛЬЗОВАТЬ ОБЩУЮ МОДЕЛЬ КНИГИ

Это критически важно для архитектуры.

Reader и Creator не должны иметь две совершенно разные модели данных.

Должен существовать единый:

## Book Model

Импортированная книга:

```text
Book
→ parse
→ normalize
→ index
→ knowledge extraction
```

Созданная книга:

```text
Book
→ world building
→ plot building
→ generation
→ knowledge extraction
```

В обоих случаях результат должен быть одной и той же логической сущностью:

```text
Book
├── metadata
├── content
├── chapters
├── scenes
├── characters
├── locations
├── events
├── timeline
├── themes
├── notes
└── AI context
```

---

# 16. UX / NAVIGATION

Главная навигация приложения может выглядеть примерно так:

```text
LIBRARY

📚 Books

✦ AI

   Chat with Book
   Generate Book
   Summarize
   Translate
   Study

✍ AI BOOK STUDIO

📝 Notes

⚙ Settings
```

Но не перегружать интерфейс.

AI Book Studio должен ощущаться отдельной творческой рабочей областью.

---

# 17. MONETIZATION IMPACT

Эта функция потенциально является одним из главных источников монетизации.

Reader может привлекать пользователей.

AI tools удерживают пользователя.

Book Creator способен стимулировать оплату.

Потенциальная модель:

## Free

* Reader;
* library;
* notes;
* limited AI;
* маленькая генерация;
* ограниченное количество credits.

## Pro

Ориентир:

$6.99/month
или
$59.99/year

## Creator / Power

Ориентир:

$12.99–19.99/month

Более высокий уровень должен включать:

* большие generation limits;
* длинные книги;
* advanced Book DNA;
* World Builder;
* Character System;
* advanced AI memory;
* Remix;
* higher AI limits;
* premium models.

В будущем возможно использование credits.

Пример:

```text
AI Generation
= credits

Short story
= low cost

Novel
= high cost
```

Однако систему credits не нужно реализовывать в MVP без необходимости.

---

# 18. BUSINESS RULE

Не делать приложение зависимым от продажи самих книг.

Пользователь предоставляет:

* собственные книги;
* собственные тексты;
* собственные проекты.

Продукт продаёт:

* software;
* AI capabilities;
* storage/sync;
* advanced creation features.

---

# 19. ARCHITECTURE REQUIREMENT

Все новые функции проектировать так, чтобы не пришлось переписывать core в будущем.

Предусмотреть отдельные модули:

```text
core/
├── book-model
├── chapters
├── scenes
├── characters
├── locations
├── events
├── timeline
├── canon
├── themes
├── notes
└── versions

ai/
├── providers
├── prompts
├── context-engine
├── retrieval
├── generation
├── summarization
├── translation
├── continuity
└── book-creator

reader/
├── epub
├── pdf
├── annotations
├── progress
└── rendering

creator/
├── book-dna
├── world-builder
├── character-builder
├── plot-builder
├── outline-builder
├── generation-ui
└── remix

search/
├── full-text
├── semantic
└── hybrid

storage/
├── sqlite
├── files
├── embeddings
└── sync
```

Названия модулей можно адаптировать к фактическому стеку, но принцип сохранять.

---

# 20. DEVELOPMENT PRIORITY

ВАЖНО: не реализовывать весь Studio сейчас.

**Канонический порядок:** [`ROADMAP.md`](./ROADMAP.md) — Phase **4** Book Studio (после Phase 2–3).

```text
0 Craft → 1 Durable → 2 Pro AI → 3 Moat → 4 Studio ← you are here in docs
→ 5 Visual → 6 Scale
```

Studio thin slice = Wave 4 in ROADMAP (short story loop first, not full novel).  
World Bible = Wave **4B** (places / factions / rules; deeper trees later).  
Plot = Wave **4C** (acts / scenes / beats; node canvas later).

---

# 21. PRODUCT QUALITY BAR

Проект должен выглядеть как настоящий коммерческий продукт.

Не создавать:

* toy UI;
* giant chatbot screens;
* random AI buttons;
* непоследовательные компоненты;
* хрупкую архитектуру;
* одноразовые hacks.

Каждая крупная функция должна иметь:

* понятную UX-модель;
* typed data model;
* error handling;
* loading state;
* empty state;
* persistence;
* graceful failure.

AI должен быть надёжным и предсказуемым настолько, насколько это возможно.

---

# 22. КЛЮЧЕВОЕ ВИДЕНИЕ

Конечный продукт должен позволять человеку:

```text
IMPORT A BOOK
      ↓
READ IT
      ↓
ASK ABOUT IT
      ↓
UNDERSTAND IT
      ↓
TAKE NOTES
      ↓
BUILD IDEAS
      ↓
CREATE A NEW BOOK
      ↓
EDIT IT WITH AI
      ↓
REMIX IT
      ↓
READ THE RESULT
```

Это не просто ebook reader.

Это:

> **A creative intelligence layer for books.**

Главная цель:

Создать приложение, которое объединяет чтение и создание текста в одном интеллектуальном пространстве.

Не превращать продукт в бесконечный набор AI-функций.

Каждая новая возможность должна усиливать центральную петлю:

**READ → UNDERSTAND → CREATE → REMIX.**

---

# 23. INSTRUCTION TO CURSOR

При дальнейшей разработке всегда учитывай эту расширенную концепцию.

Не ломай текущий MVP ради будущих функций.

Но проектируй core так, чтобы AI Book Studio, Book DNA, Canon, Memory Graph и Remix Engine можно было добавить без переписывания всей системы.

При предложении архитектурных решений оценивай:

1. User value
2. Technical maintainability
3. Scalability
4. Monetization potential
5. Cross-platform compatibility

Всегда предпочитай решение, которое помогает превратить проект в настоящий долгосрочный продукт.

Главная цель не:

> «написать много кода».

Главная цель:

> **построить продукт, которым люди захотят пользоваться, а затем платить за него.**
