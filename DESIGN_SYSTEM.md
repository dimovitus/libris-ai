# LIBRIS AI — UI / UX DESIGN DIRECTIVE

**Статус:** обязательный контракт для всего UI/UX.  
Любая UI-задача без соответствия этому документу считается **незавершённой**.

Связано с: [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md) · [`ROADMAP.md`](./ROADMAP.md)

Ты отвечаешь не только за функциональность, но и за визуальное качество продукта.

Libris AI должен выглядеть как **премиальное desktop-приложение**, а не как шаблонный SaaS dashboard.

Главная цель:

> Пользователь должен открыть приложение и сразу почувствовать, что это современный продукт, в котором приятно проводить часы за чтением.

---

# 1. DESIGN PHILOSOPHY

Главные ощущения:

* calm
* premium
* intelligent
* editorial
* cinematic
* modern
* focused
* tactile
* trustworthy

Не создавать визуальный стиль «AI startup landing page».

Не использовать типовой dashboard look.

Не делать интерфейс похожим на:

* admin panel;
* CRM;
* Discord;
* обычный ChatGPT wrapper;
* типичный Tailwind SaaS template.

Libris должен ощущаться как смесь:

> premium ebook reader + editorial software + creative AI workspace.

---

# 2. ПРИОРИТЕТ ИНТЕРФЕЙСА

Главный принцип:

> THE BOOK IS THE HERO.

Когда пользователь читает, текст должен визуально доминировать над интерфейсом.

Никаких огромных sidebar'ов, которые пожирают страницу.

AI появляется по необходимости.

---

# 3. DESIGN LANGUAGE

Использовать:

* аккуратную типографику;
* глубокую визуальную иерархию;
* большие поля;
* умеренные скругления;
* тонкие границы;
* мягкие тени;
* restrained animation;
* subtle blur;
* аккуратные hover states;
* качественные empty states.

Каждый элемент должен выглядеть преднамеренно спроектированным.

Избегать:

* чрезмерных градиентов;
* кислотных цветов;
* огромных glow effects;
* стеклянного UI ради стекла;
* чрезмерных border-radius;
* десятков floating cards;
* визуального шума.

---

# 4. COLOR SYSTEM

Предусмотреть полноценную design token систему.

Минимум:

```text
background
surface
surface-elevated
surface-hover
border
text-primary
text-secondary
text-muted
accent
accent-hover
danger
warning
success
```

Поддержать минимум:

## Dark Theme

Темная, кинематографичная, но не полностью чёрная.

## Light Theme

Тёплая, бумажная, editorial атмосфера.

Важно:

Reader background должен быть отдельно настраиваемым.

Например:

* pure white;
* warm paper;
* soft gray;
* sepia;
* dark gray;
* OLED dark.

---

# 5. TYPOGRAPHY

Типографика является одним из главных элементов продукта.

Reader должен использовать отдельную систему текста.

Предусмотреть:

```text
UI Font
Reading Font
Monospace Font
```

Reading typography должна позволять:

* размер;
* line-height;
* width;
* letter spacing;
* font family;
* paragraph spacing.

Не заставлять пользователя читать слишком широкие строки.

Стремиться к комфортной длинной сессии чтения.

---

# 6. MAIN APP SHELL

Основная структура:

```text
┌───────────────────────────────────────────────┐
│             App Header                        │
├───────────┬───────────────────────┬───────────┤
│           │                       │           │
│ Navigation│       Main Content    │  Context  │
│           │                       │  Panel    │
│           │                       │           │
└───────────┴───────────────────────┴───────────┘
```

Однако панели должны быть collapsible.

Reader mode должен позволять максимально убрать chrome.

---

# 7. READER MODE

Это главный экран продукта.

По умолчанию:

```text
minimal chrome
centered text
comfortable margins
subtle progress
```

При выборе текста появляется floating action bar:

```text
Explain
Translate
Summarize
Ask
Note
Highlight
```

Она должна быть маленькой и аккуратной.

Не превращать selection UI в toolbar на пол-экрана.

---

# 8. AI PANEL

AI panel должен ощущаться как интеллектуальная поверхность, а не обычный чат.

Плохой вариант:

```text
ChatGPT clone
100% of panel occupied by messages
```

Хороший вариант:

```text
Context
────────────────
Current chapter
Selected passage
Characters
Relevant notes

Ask AI
────────────────

Suggestions
• Explain this
• What happened earlier?
• Translate
• Why is this important?
```

Когда пользователь ведёт длинный разговор, интерфейс должен превращаться в полноценный conversation view.

Но вход в AI должен начинаться с контекста книги.

---

# 9. LIBRARY

Library должна выглядеть как **личная книжная коллекция**, а не как file manager.

**Multi-book compare (Wave 6D):** same elevated search panel language as Find in library — book chips + grouped results, not a dashboard or table grid. Compare is Creator; plain library FTS stays ungated.

Приоритет:

* covers;
* title;
* author;
* progress;
* recently opened;
* collections;
* sorting.

Большое внимание уделить cover presentation.

Использовать grid/list modes.

Создать красивые empty states.

---

# 10. BOOK DETAILS

Книга должна иметь красивую detail page.

Пример:

```text
┌─────────────────────────────────────────┐
│ COVER      TITLE                        │
│            Author                       │
│                                         │
│            38% completed                │
│            ███████████░░░                │
│                                         │
│            Continue Reading              │
│                                         │
│            AI Summary                    │
│            Characters                    │
│            Notes                         │
└─────────────────────────────────────────┘
```

---

# 11. AI BOOK STUDIO

В будущем AI Book Studio должен выглядеть как **creative tool**, а не форма из 50 input'ов.

Главная поверхность:

```text
Book DNA
World
Characters
Plot
Outline
Scenes
Draft
Visuals
```

Использовать progressive disclosure.

Не показывать все advanced settings сразу.

Basic mode:

```text
Genre
Tone
Length
Ending
Style
```

Advanced mode раскрывает дополнительные параметры.

---

# 12. BOOK DNA UI

Book DNA должно выглядеть визуально интересно.

Например:

```text
DARK FANTASY

Darkness     █████████░
Mystery      ████████░░
Romance      ███░░░░░░░
Violence     ███████░░░
Hope         ██░░░░░░░░
Surprise     █████████░
```

Можно использовать sliders / meters / compact visual indicators.

Не злоупотреблять charts.

---

# 13. CREATIVE CANVAS

AI Book Studio должен постепенно получить canvas-like workspace.

Например:

```text
WORLD
      ↓
CHARACTERS
      ↓
PLOT
      ↓
CHAPTERS
      ↓
SCENES
```

Позже это может стать visual graph.

Но MVP не должен превращаться в node editor.

---

# 14. MOTION

Animation должна быть subtle.

Использовать:

* opacity transitions;
* slide/fade;
* micro-interactions;
* hover elevation;
* smooth panel transitions;
* selection feedback.

Избегать:

* excessive bouncing;
* theatrical animations;
* constant movement;
* long transitions.

Главное ощущение:

> fast and fluid.

---

# 15. INTERACTION QUALITY

Каждое действие должно иметь состояние:

* idle;
* hover;
* active;
* loading;
* success;
* error;
* disabled.

AI actions обязательно должны иметь хорошие loading states.

Например:

Не:

> Loading...

Лучше:

> Understanding passage…

или:

> Searching the book…

или:

> Building context…

Но текст должен меняться в зависимости от операции.

---

# 16. EMPTY STATES

Empty states должны быть частью дизайна.

Например:

В библиотеке:

> Your library is empty

↓

> Import your first book

AI:

> Ask anything about this book.

↓

Suggestions

---

# 17. RESPONSIVE / CROSS-PLATFORM

Главная оптимизация:

## Desktop first

Но architecture/UI должна учитывать:

* Windows;
* macOS;
* Linux;
* Android;
* iOS.

Desktop может использовать multi-panel layout.

Mobile должен переходить в stacked/navigation-driven layout.

Не пытаться просто уменьшить desktop UI.

---

# 18. ACCESSIBILITY

Учитывать:

* keyboard navigation;
* focus states;
* contrast;
* readable font sizes;
* reduced motion;
* screen reader semantics.

---

# 19. COMPONENT SYSTEM

Создать единый reusable component library.

Минимум:

```text
Button
IconButton
Input
Textarea
Select
Slider
Toggle
Tabs
Tooltip
Popover
Dialog
Dropdown
ContextMenu
Badge
Card
Progress
Avatar
BookCover
Panel
Sheet
Toast
CommandMenu
```

Не создавать локальные одноразовые компоненты, если уже существует подходящий reusable component.

---

# 20. DESIGN TOKENS

Все размеры, цвета, радиусы, shadows и typography должны идти через tokens.

Пример:

```text
--color-bg
--color-surface
--color-border
--color-text-primary
--color-text-secondary

--radius-sm
--radius-md
--radius-lg

--space-1
--space-2
--space-3
...
```

Не разбрасывать magic numbers и hardcoded colors по компонентам.

---

# 21. ICONOGRAPHY

Использовать единую icon system.

Иконки должны быть:

* simple;
* consistent;
* restrained.

Не смешивать разные icon styles.

---

# 22. AI VISUAL IDENTITY

AI-функции могут иметь собственный визуальный accent, но не должны превращать приложение в neon AI dashboard.

AI должен визуально ощущаться как:

> intelligent layer

а не:

> another application inside the application.

---

# 23. QUALITY BAR

Перед завершением любой UI-задачи проверяй:

1. Is the hierarchy obvious?
2. Does the screen feel premium?
3. Is there unnecessary visual noise?
4. Is the reader still the main focus?
5. Are spacing and typography consistent?
6. Are hover/loading/error states implemented?
7. Is this reusable?
8. Does it fit the overall design language?

---

# 24. IMPORTANT DEVELOPMENT RULE

Никогда не считать задачу завершённой только потому, что:

> «компонент технически работает».

UI-задача считается завершённой только после визуальной проверки.

После каждого крупного UI изменения:

1. запусти приложение;
2. проверь реальный экран;
3. проверь размеры;
4. проверь spacing;
5. проверь typography;
6. проверь dark/light;
7. проверь hover/loading/error;
8. исправь очевидные визуальные проблемы.

---

# 25. DO NOT GENERATE GENERIC UI

Особенно избегать:

```text
default Tailwind dashboard
default shadcn page
generic AI SaaS
generic sidebar + cards + gradients
```

Использование библиотек допустимо.

Но их компоненты должны быть **визуально адаптированы под Libris**.

Не принимай библиотечный default appearance как финальный дизайн.

---

# 26. DESIGN REFERENCE MINDSET

При проектировании интерфейса думай в направлении:

* premium reading apps;
* modern editorial software;
* professional creative tools;
* refined desktop applications.

Не копируй конкретные продукты.

Изучай их:

* spacing;
* hierarchy;
* interaction patterns;
* information density;
* typography;
* motion;
* navigation.

Затем создавай собственный visual language Libris.

---

# 27. PRIORITY

На текущем этапе не нужно проектировать весь будущий интерфейс.

Сначала довести до высокого качества:

1. App Shell
2. Library
3. Reader
4. Selection Toolbar
5. AI Panel
6. Settings
7. Book Details

После стабилизации:

8. AI Book Studio
9. Book DNA
10. Character UI
11. Plot UI
12. Visual Book Engine

---

# 28. CORE PRINCIPLE

Libris должен быть приложением, которое:

> feels good to use for hours.

Пользователь может провести в нём несколько часов, читая книгу.

Поэтому:

```text
Performance > effects
Readability > decoration
Hierarchy > density
Consistency > novelty
Craft > quantity
```

---

# 29. FINAL DESIGN GOAL

Не стремись сделать интерфейс просто «красивым».

Стремись сделать интерфейс:

**beautiful + useful + calm + intelligent + memorable.**

Когда пользователь видит Libris, он должен понимать:

> «Это не очередной AI wrapper. Это самостоятельный продукт.»

---

# 30. CURSOR / AGENT CONTRACT

При любой работе с UI (`apps/desktop`, `packages/ui`, CSS, layout, components):

1. Прочитай этот файл перед изменениями.
2. Используй design tokens — не hardcoded colors/magic numbers.
3. Book is the hero в Reader.
4. Не считай UI done без visual QA checklist (§23–24).
5. Приоритет polish: Shell → Library → Reader → Selection → AI Panel → Settings → Book Details.
6. Studio / DNA / Visual UI — только после стабилизации списка выше.
