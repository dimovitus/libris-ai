# VISUAL BOOK ENGINE

Расширение концепции Libris AI: иллюстрации как **слой книги**, а не разовые картинки.

Связано с: [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md) · [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md) · [`AI_BOOK_STUDIO.md`](./AI_BOOK_STUDIO.md) · [`ROADMAP.md`](./ROADMAP.md).

> AI пишет книгу → AI понимает книгу → AI рисует книгу → AI помогает её читать.

**Wave 5B:** portrait/scene image gen wired (mock offline + optional OpenAI Images).  
**Wave 5C:** Dynamic Illustrations (per-chapter plates + key-chapter map).  
**Wave 5D:** Consistency checks vs Visual Bible.  
**Wave 5E:** character/scene asset pack ZIP + illustrated HTML export from Visual Bible.  
`Visual Bible` stays in the Book Model beside Canon / Memory.

---

## 1. Продуктовая идея

Пользователь читает:

> «Дверь медленно открылась. За ней стоял лес, залитый синим лунным светом...»

И может:

✨ **Generate Scene**

Приложение использует текущий текст, персонажей, место, стиль книги и генерирует иллюстрацию.

Не одну случайную картинку — **visual identity книги**.

Режим в духе **AI-roguelite**: книга постепенно обрастает визуальным слоем (по главам / ключевым сценам), а не «нажал Generate один раз».

---

## 2. Visual Book Engine

Для каждой книги — единый visual context:

```text
Book
├── Visual Style
├── Characters
│   ├── Appearance
│   └── Clothing
├── Locations
├── Objects
├── Color Palette
└── Art Direction
```

Цель: персонаж Анна в главе 3 не превращается в другого человека в главе 17 (**Style Lock + Character visual refs**).

---

## 3. Dynamic Illustrations (roguelite layer)

После глав / по ключевым сценам:

```text
CHAPTER 12
📖 Read
🖼 Generate illustration
🗺 Generate location
👤 Character portrait
```

Режим **Dynamic Illustrations**: AI выбирает важнейшие сцены:

```text
Chapter 1  → 🎨
Chapter 4  → 🎨
Chapter 7  → 🎨
Chapter 12 → 🎨
```

Итог: интерактивно иллюстрированная книга, растущая вместе с чтением / написанием.

---

## 4. Style Lock

Стиль привязан к **книге**, не к одиночной генерации:

* Dark fantasy
* Anime
* Manga
* Oil painting
* Graphic novel
* Watercolor
* Semi-realistic
* Pixel art
* Custom

Пример: `Dune-like sci-fi + graphic novel` → все следующие изображения используют тот же visual identity.

---

## 5. Characters → Generate

```text
ELENA
Appearance / Age / Hair / Eyes / Height
[Generate Portrait]
[Generate Scene with Elena]
```

Портрет становится visual reference для сцен (синергия Character System + Graphics + Studio).

---

## 6. Studio + Visual pipeline

В AI Book Studio:

```text
BOOK DNA
↓
WORLD
↓
CHARACTERS
↓
PLOT
↓
VISUAL STYLE
↓
ILLUSTRATIONS
↓
BOOK
```

Потенциальные артефакты на выходе:

* 📖 ebook
* 🎨 illustrated book
* 🎧 audiobook (отдельная фаза TTS)
* 🖼 character / scene pack

---

## 7. Единый объект книги

Критично связать текст и визуал:

```text
BOOK
├── CONTENT
├── CANON
├── MEMORY
├── VISUAL BIBLE
└── VERSIONS
```

Иначе: текстовая память отдельно, картинки отдельно, AI не связывает слои.

**Visual Bible** — фундамент графики (закладывается в модель данных заранее).

---

## 8. Monetization

Visual generation — высокий cost (credits / Creator tier):

* Free: нет или 1–2 preview
* Pro: limited scene gens
* Creator: Style Lock, Dynamic Illustrations, portrait refs, export packs

Не строить бизнес на продаже чужих книг — только tools + AI compute.

---

## 9. Phase placement

**Канон:** [`ROADMAP.md`](./ROADMAP.md) — Phase **5** Visual (после Moat + желательно Studio characters).

```text
… → 3 Moat → 4 Studio → 5 Visual ← этот документ → 6 Scale
```

Thin slice = Wave 5 (Style Lock + one portrait + scene gen).
Wave **5A** = Style Lock + Visual Bible. Wave **5B** = portrait/scene image wiring (mock + optional OpenAI Images).
Wave **5C** = Dynamic Illustrations (per-chapter plates + sparse key-chapter map under Style Lock).
Wave **5D** = Consistency checks vs Visual Bible (heuristic + optional AI flags; regenerate / warn).
Wave **5E** = Packs / illustrated export (ZIP asset pack + self-contained HTML; full EPUB stays Phase 6).

---

## 10. Instruction to Cursor

- Image generation is in scope from **Wave 5B** (see ROADMAP). Prefer Style Lock + consistency before fancy models.
- Mock/dev path must work without paid APIs; OpenAI Images when API key + openai provider.
- При расширении `@libris/core` сохранять место под `VisualBible` рядом с Canon.
- Reader Generate Scene и Studio Visual Style — один Visual Bible на книгу.
- Оценивать фичи: user value, cost control, consistency, monetization, maintainability.
