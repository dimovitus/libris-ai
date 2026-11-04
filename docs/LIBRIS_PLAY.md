# Libris Play — Interactive Adaptation

### RPG v2 · 2026-10-04

Добавлены настраиваемые навыки и системные проверки; старые сохранения используют
прежние формулы. Охват, источники и следующие этапы: [RPG_RULES_V2.md](RPG_RULES_V2.md).
77 тестов проходят; Windows EXE собран. В изолированном браузерном стенде проверены
настройка навыка D&D, сохранение черновика и запуск сессии с этим листом.

**Возобновлено пользователем 2026-10-02:** доработка RPG-систем. Режимы быстрого чтения сохранены; текущий приоритет — RPG.

### Подтверждение намерения и отмена AI (2026-10-03)

Приоритет Libris Play повторно подтверждён пользователем. Действие «своими словами» теперь сначала распознаётся, затем показывается игроку для подтверждения. До подтверждения не выполняются броски, списание предметов и запись хода. Изменение текста или прямой выбор другого действия сбрасывает предложение. Подтверждение проверяет идентификатор игры, сценарий, версию, сцену и номер хода; запись использует существующую проверку предыдущего номера хода в БД. При сбое записи предложение остаётся доступным для повтора.

Распознавание намерения и рассказ сохранённого хода поддерживают отмену. Сигнал передаётся AI-провайдеру; ответ, пришедший после отмены, отклоняется. При уходе из Play запрос отменяется. Рассказ и неподтверждённое намерение очищаются при загрузке сессии; игровые формулы и формат replay не изменены.

Проверено: 69 тестов (36 reader/core + 33 AI/persistence/security), TypeScript. В изолированном браузере: распознавание без изменения хода/инвентаря, изменение намерения, отмена медленного запроса с сохранением текста, повтор, подтверждение, получение ключа, расход ключа, финал и восстановление финала после перезагрузки. Данные пользовательской библиотеки и реальный AI не использовались. Native-проверка и оценка реального провайдера остаются открытыми.

Release EXE успешно собран 2026-10-03 (`tauri build --no-bundle`).

### Прозрачные проверки всех профилей (2026-10-02)

Перед доступным действием показаны характеристика, формула, цель и вероятность успеха с числом успешных комбинаций. Для нескольких кубиков используется свёртка распределения, а не равномерное распределение сумм. Это теоретическая вероятность честных кубиков по реализованному профилю, не прогноз следующего значения RNG. Невозможные и гарантированные проверки помечены явно; действие с неизбежной неудачей остаётся доступным, поскольку его ветка может быть частью истории.

После хода отображаются отдельные кубики, модификатор, результат и цель. Автоматический успех/провал отмечается, если он изменяет арифметический результат. Расчёт восстановлен из проверенной истории и использует характеристики до действия. Схема сохранения, последовательность бросков и формулы прежних профилей не изменены. Ошибки характеристик и стартового инвентаря теперь показаны до AI-запроса и блокируют создание. В листе D&D виден модификатор каждой характеристики.

Проверено: 20 core-тестов, включая перебор комбинаций всех профилей, границы автоматических исключений, восстановление и отказ поддельной истории; 21 AI/persistence-тест; TypeScript. В изолированном браузерном fixture проверены GURPS: предупреждение о 0%, бросок [1, 1, 6], ход и восстановление после reload. Это не проверка реального AI или native RPG-цикла.

Дальнейшие этапы (не отмечать готовыми по наличию UI):
1. Native RPG-цикл создания/закрытия/возобновления и реальный провайдер; проверка ошибок каждого профиля.
2. Версионированные навыки и модификаторы: D&D владения/преимущество, GURPS уровни навыков, Fuzion характеристика + навык. Расширения — отдельные проверенные адаптеры с источниками; старые replay не переинтерпретировать.
3. Экипировка, вес и нагрузка, ресурсы, здоровье; затем бой и развитие по каждой системе.
4. Для FATAL уточнить неоднозначные правила и границы редакции по PDF до расширения. Не заявлять полную совместимость FATAL или Fuzion без проверки источника.

Production frontend и native release EXE успешно собраны 2026-10-02 (`tauri build --no-bundle`). Все профили по-прежнему ограничены базовыми проверками; полный объём настольных систем не реализован.

### Проверка RPG / FATAL (2026-09-30)

Подключён профиль `fatal-2004-abilities` по предоставленному `fatal.pdf` (copyright 2004, стр. 68–95). Это подсистема характеристик, не утверждение полной совместимости или последней редакции: 20 подхарактеристик, пять усечённых средних, создание каждой через `trunc(sum(10d100)/5 − 1)`, табличный SM в диапазоне 1–300, проверки 3d10 + SM против TH. Формулировка об обязательном провале при 6 или меньше интерпретирована как натуральная сумма кубиков; эту неоднозначность нужно учитывать при расширении адаптера. Внешние поправки, навыки и бой не автоматизированы. Старый `fatal-custom` сохранён для replay прежних игр, скрыт в выборе новой системы.

Проверено: 16 core + 21 AI/persistence tests, TypeScript, production frontend и native release build. В изолированном UI пройден путь FATAL → броски создания → сохранённый черновик → reload → повторный просмотр → старт → ход с получением предмета → reload/resume. Все 20 значений, пять средних и предмет восстановились. QA-fixture теперь переносит выбранный профиль, характеристики и стартовые предметы в сценарий.

Свежий `apps/desktop/src-tauri/target/release/libris-desktop.exe` запущен: библиотека открылась, существующая обычная Play-сессия восстановлена на ходе 1. Полный native цикл новой RPG-сессии (создание/закрытие EXE/возобновление) и реальный AI ещё не проверены. Браузерный fixture не заменяет эти проверки. Следующий шаг — завершить этот native цикл, затем проверить реального провайдера; после этого расширять лист навыками и модификаторами.

### RPG-профили — новый приоритет пользователя (2026-09-23)

Добавлены выбор системы, редактирование стартовых характеристик и инвентаря, свободные кубики (до 20d100, пять последних результатов в памяти). Профиль закреплён в сценарии, черновике и replay-save; старые libris-text@1 сохраняют прежнюю формулу и последовательность RNG. AI получает настройки, но не может заменить выбранную систему, стартовые значения характеристик и предметов. Проверки действий выполняются движком, сохраняются с ходом, анализ достижимости перебирает возможные суммы выбранных кубиков.

Текущий объём — **базовые проверки характеристик**, а не полная реализация перечисленных настольных систем:
- D&D 2024: шесть характеристик, d20 + модификатор характеристики против DC. Нет владений, преимущества/помехи, атак, спасбросков, классов и заклинаний.
- GURPS 4e: ST/DX/IQ/HT, 3d6 против характеристики с поправкой; границы автоматического успеха/провала. Нет навыков, покупки очков, критических последствий и боя. Издание Fourth Edition Revised обнаружено у издателя, его дополнительные материалы не внедрены.
- Fuzion: ограниченный настраиваемый d10-профиль с десятью характеристиками; без навыков и критических правил. Совместимость с полной актуальной редакцией не заявлена.
- FATAL: профиль характеристик по предоставленному PDF 2004; актуальный объём и ограничения описаны выше. Старый пользовательский d100-профиль поддерживается для прежних сохранений.

Инвентарь пока хранит названия/количества, не вес, экипировку, броню или нагрузку. Свободные броски не изменяют игровое состояние и не сохраняются. Полная автоматизация систем требует отдельных проверенных адаптеров; следующий RPG-срез — навыки/модификаторы и расширенный лист, затем бой. Native smoke остаётся открытым.

Источники проверки редакций: [D&D 2024 Free Rules](https://www.dndbeyond.com/sources/dnd/br-2024/playing-the-game), [GURPS Lite 4e](https://warehouse23.com/products/gurps-lite-fourth-edition), [GURPS Fourth Edition Revised у издателя](https://warehouse23.com/blogs/news/pre-order-today-i-gurps-basic-set-fourth-edition-revised-i), [Fuzion Core у издателя](https://talsorianstore.com/products/fuzion-core). Источник FATAL — пользовательский `fatal.pdf`, copyright 2004; статус последней редакции не подтверждён.

Проверено: 16 core + 20 AI/persistence tests, TypeScript, Vite build; UI переключения GURPS показывает четыре характеристики, свободный бросок выводит результат. Реальная AI-генерация RPG и native EXE не проверялись.

### Долговременные черновики (2026-09-23)

Готовая адаптация автоматически сохраняется до Start в отдельную `play_drafts` (SQLite/Tauri и sql.js). Сохраняются точный сценарий, исходная книга, роль, Canon/Remix и время создания. В списке книги есть «Сохранённые черновики»; открытие повторно валидирует данные и пересчитывает достижимость, всегда требует просмотра перед стартом. Черновик остаётся доступен после начала сессии, запуск не перезаписывает прошлые игры. Удаление книги каскадно удаляет её черновики.

При сбое записи результат остаётся в памяти на экране, доступна отдельная повторная запись без генерации AI. Сообщение «сохранён» появляется только после успешной записи. При закрытии приложения до успешной записи такой результат всё ещё может быть потерян. Незавершённые настройки формы не сохраняются.

Backup v3 включает черновики, принимает v1/v2 и проверяет содержимое и дубликаты до восстановления. Проверено: 18 AI/persistence-тестов, файловый SQLite close/reopen, повреждённые записи, quota rollback, повторная запись, TypeScript и production Vite build. В изолированном UI проверено создание → сохранение → reload → просмотр с отключённым до подтверждения стартом. Native EXE и реальный AI в этом этапе не проверялись. Следующий шаг по плану — native restart/smoke, затем реальные модели.

### Финал сценария и индикатор создания (2026-09-22)

Если структурно корректный AI-черновик не содержит финала (сцены с пустым actions), выполняется одна попытка исправления с исходными ограничениями. Ответ повторно проходит проверку схемы, идентичности, Canon и игровых правил; локально финал не выдумывается. Повторное отсутствие финала сообщает об ошибке на языке интерфейса. Проверка достижимости по-прежнему выполняется перед допуском к игре.

Рядом с кнопкой создания отображаются индикатор ожидания и прошедшее время без вымышленных процентов. Повторный запуск блокируется до завершения; ошибка показывается рядом с кнопкой, роль и выбранные факты сохраняются. Таймер очищается при завершении или уходе с экрана; учитывается reduced-motion.

Проверено: TypeScript, production Vite build, 16 AI/persistence-тестов, включая успешное исправление, ограничение числа попыток и запрет подмены идентичности исправленным ответом. Внешний AI не вызывался; визуальная проверка нового индикатора и пересборка native EXE в этой итерации не выполнялись.

### Исправление входа в игру (2026-09-22)

Роль, Canon/Remix, выбор материала и кнопка создания сценария теперь видны и при отсутствии канона. «Подготовить основу игры» открывает существующий редактор Canon внутри Play: ручное добавление либо AI-предложения с границей спойлеров и последующим подтверждением. Закрытие обновляет доступные факты, сохраняет роль/режим и удаляет из выбора больше не подтверждённые записи. Факты не подтверждаются и не отправляются автоматически. Пустой выбор сопровождается объяснением рядом с кнопкой создания.

В изолированном браузерном fixture проверен полный путь: ноль фактов → ручное добавление → подтверждение → выбор материала → scripted draft → review → start/save turn 0. Внешняя модель в этой проверке не вызывалась. Native EXE не пересобран.

**STATUS: IN DEVELOPMENT — P2c mechanics checks, turn narration bridge and player journal implemented; real-provider quality validation pending (2026-09-22)**

### P2c — текущая реализация (2026-09-22)

- В коде уже есть анализ достижимости финалов и тупиков (`playAnalysis.ts`) и AI-рассказ по проверенному результату хода (`playNarration.ts`). Это не проверка литературного качества или каноничности прозы.
- Добавлен блок «Результат хода»: выбранное действие, фактический бросок, изменения предметов/характеристик, заданий и открытых фактов. Данные публикуются вместе с успешно сохранённой сессией; AI для этого не требуется.
- Добавлен журнал «Ваш путь»: совершённые выборы и результаты проверок, новые сверху. Восстанавливается из существующего replay-save после перезапуска, без миграции БД. Будущие варианты действий, скрытые факты, seed и effects в журнал не попадают. Произвольная проза в сценарии по-прежнему требует авторского просмотра.
- Проверено: 16 core + 14 AI/persistence tests, TypeScript, Vite build. В изолированном браузерном сценарии проверены получение предмета/открытия, reload/resume, расход предмета, финал и история двух ходов в классическом оформлении.
- Реальный AI-провайдер и нативный перезапуск в этом этапе не проверялись. Следующий шаг: сохранение и восстановление черновиков адаптации, затем проверка качества на реальных моделях. AI-проза хода пока остаётся временной; журнал хранит проверяемые решения и броски.

Нижние разделы P1–P2b описывают историю реализации; ограничения об отсутствии UI/БД там относятся к соответствующему этапу.

Канон активной работы: [`ROADMAP.md`](../ROADMAP.md). По прямому запросу пользователя назначена первая волна **P1: deterministic text engine foundation**.

### Текущий этап

Реализовано в `packages/core/src/play.ts`:

- Снимок подтверждённых Characters / Canon / Timeline / World Bible с проверкой принадлежности одной книге и сохранением ссылок на исходник.
- Версионированный доверенный сценарий и отдельное состояние сессии; минимальная механика `libris-text@1`.
- Атомарные действия, проверки количества предметов и границ статов, переходов квестов, знания игрока, повторного действия и устаревшего хода.
- Canon запрещает явное расхождение; Remix хранит историю изменённых фактов, не меняя оригинал.
- Детерминированные d20-проверки с seed; результат определяет код.
- Проекция для рассказчика включает только открытые факты, не содержит скрытые effects/checks. Произвольный текст сцены требует отдельной проверки на спойлеры.
- JSON save codec восстанавливает состояние проигрыванием разрешённых действий; проверяет версии сценария и правил. Это **ещё не** запись в БД / восстановление через интерфейс приложения.

Проверка: `pnpm --filter @libris/core test:play` (компиляция + Node regression tests).

**Граница доверия:** сценарий проверяется при создании и после этого считается утверждённым и неизменяемым. Сырой ответ модели нельзя передавать как сценарий или state. Приложение должно владеть state, передавать только action id + expected turn и сохранять точный сценарий для replay. Изменение содержания сценария требует новой версии. Save codec не является подписью от пользовательского редактирования, а восстанавливает только допустимую последовательность действий.

### P2a — проверяемый мост к AI

- `packages/core/src/playScenario.ts`: строгая runtime-проверка внешнего сценария: типы, допустимые поля (в том числе вложенные), лимиты, уникальные ID, ссылки и диапазоны. Неверная механика отклоняется, а не «исправляется» молча.
- `packages/ai/src/play.ts`: `proposePlayAdaptation` строит черновик короткой Interactive Fiction на 3–6 сцен. Source identity, исходные факты и начальные знания задаёт приложение; модель их не перезаписывает. В Canon явные `diverge` запрещены во всём черновике.
- Возвращается `needs-content-review`: валидная структура не гарантирует верность канону, отсутствие спойлеров в прозе, достижимость финала или интересные решения. До запуска нужен просмотр содержания и прохождение сценария. Это ещё не автоматический полноценный Game Bible builder.
- `interpretPlayIntent` получает только проекцию игрока без исходного корпуса/названия книги, скрытых фактов, effects и seed. Свободный ввод сопоставляется с уже разрешённым действием; неподдержанное/неоднозначное намерение возвращает `null`. Новые действия на лету пока не генерируются.
- `applyPlayIntent` повторно проверяет game/scenario/scene/turn после ответа провайдера, затем вызывает engine. Интерпретация сама не меняет состояние.
- `apps/desktop/src/lib/play.ts`: read-only подготовка из выбранной книги и явно выбранных подтверждённых фактов через существующую БД и текущие настройки AI. UI пока не вызывает этот сервис. Нет нового backend, DB-миграции или автоматической отправки книг.
- Исправлена доступность choices: больше не зависит от будущего броска. Проверяются оба возможных исхода без чтения RNG. Прямое выполнение и replay сохраняют семантику `libris-text@1` (проверка реально выпавшего исхода).

Проверки: `pnpm --filter @libris/core test:play` (12 тестов) и `pnpm --filter @libris/ai test:play` (9 тестов). AI-тесты используют локальный scripted provider и существующий Vite/esbuild; внешние запросы не выполняются. Пройден цикл source → draft → intent → engine → ending → save/restore. Desktop TypeScript build проходит. Реальная модель и качество адаптации ещё не проверены.

### P2b — первый игровой экран и долговременные сессии

- Отдельный Play в навигации и вход из Book Details. `PlayView.tsx`: выбор книги, роли, Canon/Remix, исходных фактов и отдельно начальных знаний игрока. При отсутствии подтверждённого канона — переход в читалку для подготовки.
- Черновик показывается как режим автора со спойлерами: сцены, условия, последствия, начальные ресурсы и знания. После просмотра — старт сессии. Интерфейс RU/EN, читаемый текст, choices/freeform, инвентарь, характеристики, задания и открытия. На узком экране журнал располагается под сценой.
- `play_sessions` в общей схеме SQLite: точный сценарий, роль, replay save, revision/turn. Общий SQL repository для Tauri и sql.js. Обновление хода одним UPDATE с проверкой ожидаемого turn; сценарий не перезаписывается.
- `playSessions.ts`: состояние публикуется в UI **после** успешной записи. Ошибка записи оставляет исходный ход, позволяет повторить/перезагрузить. sql.js откатывает также внутреннюю БД при ошибке localStorage. Новая игра не заменяет существующие сессии.
- Продолжение сессии после перезапуска выполняет runtime-проверку сценария и replay, сверяет book/game/turn. Повреждённый save не подменяется новой игрой.
- Library backup v2 включает Play-сессии. Старые v1 backup принимаются. Play payload валидируется до replace-all restore; дублирующиеся id отклоняются. Удаление исходной книги каскадно удаляет сессии, как другие слои книги.

**Проверено:** 12 core + 9 AI + 5 persistence/backup tests (26 всего); TypeScript desktop; production Vite build. SQLite file close/reopen, stale write, storage failure/retry, browser quota rollback, backup compatibility. В браузере на DEV-only `play-qa.html` с вымышленной книгой проверены setup → review → start, ход → предмет/открытие → reload/resume → финал. Fixture изолирован от библиотеки и AI-настроек, не входит в production build.

**Ограничения проверки:** full-app web preview не стартует из-за прежнего отсутствия FTS5 в sql.js; UI проверен изолированно, файловый SQL — тестами. Нативный Tauri restart и реальный AI-провайдер вручную ещё не проверены. У production build остаются предупреждения о chunk size / mixed imports / sql.js node modules.

**Следующий P2c:** проверка качества адаптаций на реальном провайдере, достижимости финалов и согласованности текста; AI narration по результату хода и richer Game Bible. Сейчас текст сцен статический, черновики не сохраняются при уходе, freeform ограничен существующими choices. Большие RPG-системы, NPC lifecycle/relationships, графика и звук остаются будущими этапами.

**Ниже — исходный продуктовый бриф.** Формулировки «FUTURE», «не сейчас», «не создавать типы» относятся к первоначальному этапу документации; актуальный объём реализации определён разделом выше и ROADMAP. Нереализованные пункты брифа не считаются готовыми функциями.

---

## 1. Product definition

| | |
|--|--|
| **User-facing name** | **Libris Play** |
| **Formal product name** | **Interactive Adaptation** |
| **RU** | **Интерактивная адаптация книги** |
| **Product** | Libris AI |

**Core idea:** взять книгу, уже доступную в Libris, и превратить её в **интерактивную текстовую игру**, укоренённую в мире, персонажах, событиях и темах этой книги.

Концептуальная рамка продукта:

| Mode | Job |
|------|-----|
| **Libris Reader** | Read the book |
| **Libris AI** | Understand the book |
| **Libris Condense** | Transform the book (shorter edition) |
| **Libris Play** | **Enter the book** |

---

## 2. Separate-mode rationale

Libris Play — **отдельный product mode**, не расширение текущего AI UX.

**Не проектировать как:**

- вкладку AI Panel
- расширенный Ask AI
- popup поверх Reader
- «один большой промпт» в LLM
- ветку Summarize
- инструмент Studio writing

Концептуально рядом с:

```text
LIBRARY · READER · STUDIO · PLAY
```

**Сейчас:** навигацию, shell и Book Model **не** менять.  
Документируем только то, что Play *может* стать first-class mode позже.

---

## 3. User workflow (conceptual)

```text
SELECT BOOK
    ↓
CREATE INTERACTIVE ADAPTATION
    ↓
CHOOSE GAME GENRE
    ↓
(if RPG → CHOOSE RULE SYSTEM)
    ↓
CHOOSE ROLE
    ↓
CHOOSE CANON RULES (Canon / Remix)
    ↓
GENERATE GAME BIBLE
    ↓
START GAME
```

**Example**

| Step | Choice |
|------|--------|
| Book | *The Call of Cthulhu* |
| Genre | Survival Horror RPG |
| Ruleset (if RPG) | Libris Native / GURPS-compatible / … |
| Role | Custom Character |
| Mode | Canon |
| Result | Text-based interactive game in that world’s constraints |

---

## 4. Genre system

Future **presets** (не бесконечный generic genre constructor):

- Interactive Fiction  
- RPG  
- Adventure  
- Detective  
- Survival  
- Horror  
- Mystery  
- Roguelite  
- Romance  
- Strategy / Management  

Каждый жанр *в будущем* может конфигурировать:

- stat model  
- inventory importance  
- encounter structure  
- failure rules  
- quest structure  
- pacing  
- randomness  
- resource management  

Жанр ≠ RPG ruleset (см. § RPG Mode). Жанр задаёт **форму опыта**; ruleset (в RPG) задаёт **механику**.

---

## 5. Canon vs Remix

### Canon Mode

Игра стремится оставаться совместимой с установленным миром и событиями исходника.

Game Master должен опираться на понимание:

- что уже произошло / ещё нет  
- кто жив  
- где персонажи  
- отношения  
- известные факты  
- правила мира  
- timeline  
- **player knowledge** (не путать с model knowledge)

Нельзя casually противоречить established canon.

### Remix Mode

Игрок может менять историю (спасти умершего, отказаться от канонического решения, стать антагонистом, ввести нового протагониста, сменить союзы, alternate ending).

После значимого расхождения:

```text
SOURCE CANON
      ↓
BRANCH POINT
      ↓
ALTERNATE CANON  (внутренняя истина сессии)
```

После major divergence **не** пытаться постоянно вталкивать игрока обратно в исходный сюжет.

---

## 6. Player role

Future choices:

1. **Existing protagonist** — главный герой книги  
2. **Existing character** — другой известный персонаж  
3. **Custom character** — новый персонаж в мире  
4. **Random role** — Libris предлагает уместную роль  

Custom (будущие поля, не реализовывать): name, background, profession, traits, starting stats, starting inventory.

Character creation UI — **не сейчас**.

---

## 7. Game Bible

Перед стартом сессии Libris *в будущем* строит структурированную **Game Bible** из книги:

```text
SOURCE BOOK
     ↓
BOOK UNDERSTANDING  (Canon / Characters / Timeline / …)
     ↓
GAME BIBLE
```

Возможное содержимое:

- World Rules  
- Characters  
- Locations  
- Factions  
- Items  
- Important Events  
- Relationships  
- Timeline  
- Themes  
- Known Mysteries  
- Potential Encounters  
- Quest Seeds  
- Danger Rules  
- Genre Adaptation Rules  

**Не** дублировать парсеры книги внутри Play (`PlayCharacterParser` и т.п.), если moat-системы Libris уже дают эквивалент.

---

## 8. Deterministic Game State

**Критический принцип:** LLM **не** владеет game state.

AI **не** является:

- базой данных  
- inventory system  
- авторитетом по статам игрока  

AI в основном:

- **Narrator**  
- **Dialogue generator**  
- **Game Master**  
- **Intent interpreter**  

Детерминированные системы Libris владеют **authoritative Game State**.

Концептуальный пример (только архитектура — **не** тип в коде):

```text
GameState {
  gameId
  sourceBookId

  genre
  canonMode
  rulesetId
  rulesetVersion
  rulesetState        // system-specific extension

  player

  stats
  inventory

  quests
  objectives

  characters
  relationships

  locations

  discoveredFacts     // player knowledge
  // world facts live in Game Bible / branch canon

  timeline
  worldFlags
  resources
  currentScene
  branchHistory
  gameTime
}
```

### AI must not invent state silently

Examples of forbidden narration without engine authority:

- player has 3 bullets → AI: “you fire six shots”  
- NPC X is dead → AI casually reintroduces them alive  
- item was dropped → AI assumes still owned  

State consistency = Libris responsibility, not model memory alone.

---

## 9. AI Game Master responsibilities

Runtime loop (conceptual):

```text
PLAYER ACTION
     ↓
INTENT INTERPRETATION
     ↓
GAME RULES / STATE VALIDATION  (+ RpgRulesetAdapter when RPG)
     ↓
STATE MUTATION  (authoritative)
     ↓
AI NARRATIVE RESPONSE
     ↓
NEXT PLAYER DECISION
```

AI описывает последствия.  
**Code** определяет authoritative state.  
**Ruleset** (в RPG) определяет mechanics (dice, damage, legality).

---

## 10. Player / world knowledge separation

Не слепо переиспользовать Reader spoiler modes (`Safe` / `Current` / `Full`) как единственную семантику Play.

Future game configurations (пример):

| Config | Meaning |
|--------|---------|
| **Canon Discovery** | Игрок знает только то, что должен знать его персонаж |
| **Full Book Knowledge (internal)** | Генерация может использовать весь source внутри, **не** раскрывая future info игроку |
| **Remix** | Весь source как материал генерации; branch canon — истина сессии |

Критично различать:

- **MODEL KNOWLEDGE** (что система/модель может использовать для генерации)  
- **PLAYER KNOWLEDGE** (`discoveredFacts`)  

Narration **не** должна leak’ить скрытые world facts, пока они не discovered легитимно.

---

## 11. Stats

Genre- и ruleset-зависимы. Примеры UI-концепта (не реализация):

```text
Health      74 / 100
Sanity      41 / 100
Investigation  8
Occult         3
```

Числовые изменения — только через engine / ruleset validation, не «потому что модель так написала».

---

## 12. Inventory

Authoritative list + counts + equipment legality.  
AI описывает использование; engine проверяет наличие, расход, impossibility.

---

## 13. Quests

Future states (пример): `UNKNOWN` → `AVAILABLE` → `ACTIVE` → `COMPLETED` | `FAILED`.

AI может предлагать контент квестов.  
**Game Engine** владеет quest state.

---

## 14. Relationships

Gameplay state, не сотни универсальных float’ов.  
Genre-appropriate axes (пример): trust, fear, affection, hostility, respect.

---

## 15. Deterministic checks / randomness

Если RPG/жанр использует chance:

**Нельзя** позволять AI фабриковать rolls.

```text
Player attempts lockpicking
difficulty = 14
skill = 9
roll = 7          ← from code
result = success  ← from ruleset
AI narrates the click of the lock
```

Fair, reproducible, auditable.

---

## 16. Source traceability

Game Bible / NPCs / locations *где practically* сохраняют ссылки на исходник:

```text
NPC: Professor Armitage
Source: Chapter 4, Chapter 6

Location: Miskatonic University
Source: Chapter 2
```

Future UX: Show Source · Read Original Scene · Explain Canon · Compare Game vs Book.  
**Не** реализовывать сейчас.

---

## 17. Save system

Persistent saves across app restart.

Conceptual nesting:

```text
Book
 └── Libris Play
       ├── Game 1 — Canon Detective
       │     ├── Save A
       │     └── Save B
       └── Game 2 — Horror Remix
             └── Save A
```

Save must record **rulesetId + rulesetVersion** (если RPG).  
Не silently мигрировать кампанию между systems.  
“Convert Campaign” — out of scope forever until separately specified.

---

## 18. Branch canon

В Remix Mode фиксировать важные divergence points:

```text
CANON_DIVERGENCE: character_x_survived
```

Последующая генерация уважает новую реальность branch canon, а не исходный plot rail.

---

## 19. Context / memory architecture

Не предполагать, что весь transcript влезает в каждый prompt.

Future composition:

```text
RECENT SCENE CONTEXT
+ CURRENT GAME STATE
+ RELEVANT GAME BIBLE RETRIEVAL
+ IMPORTANT MEMORY
+ BRANCH CANON
```

а не full transcript every turn.

---

## 20. AI provider considerations

Play идёт через **существующую** Libris AI provider architecture:

- local models  
- Ollama / LM Studio  
- OpenAI-compatible / cloud providers  
- future providers  

**Не** делать Play cloud-only by design.

Архитектура должна описывать **required capabilities** (narrative, reasoning, structured proposals, consistency), а не hardcode model names.

### Structured AI output (principle)

AI предлагает, Libris валидирует:

```text
{
  narration,
  proposedStateChanges,
  presentedChoices,
  npcActions
}
```

**Never** blindly commit arbitrary model mutations.  
Final schema — позже.

---

## 21. Text-first MVP (when eventually built)

**Первая** eventual реализация — **TEXT FIRST**.

Не начинать с: Unity, Godot, 3D, animations, real-time combat, complex graphical maps.

Достаточный MVP-слой:

- narrative text  
- choices + **Do something else** (freeform)  
- inventory / stats / quests / relationships  
- save/load  
- deterministic checks  

---

## 22. Future visual / audio layer

**После** надёжной text game:

- portraits, location art, item icons, scene illustrations, maps, visual inventory, AI backgrounds  

Audio (mention only): TTS / character voices / ambient / music.

---

## 23. Desktop / mobile UX concepts

### Creation flow (wireframe only)

```text
CREATE GAME FROM BOOK
Book: …
Genre: [ Survival Horror ▼ ]
(if RPG) System: [ Libris Native ▼ ]
Story Mode: ● Canon  ○ Remix
Play as: ● Existing  ○ Custom  ○ Random
Difficulty / complexity: …
[ Create Game ]
```

### Desktop sketch

```text
┌─────────────────────────────────────────────┐
│ LIBRIS PLAY                                 │
├────────────┬──────────────────────┬─────────┤
│ Character  │   Narrative          │ Journal │
│ HP/Sanity  │   Scene text         │ Quests  │
│ Skills     │   choices/actions    │ Notes   │
│ Inventory  │                      │         │
├────────────┴──────────────────────┴─────────┤
│ > What do you do?                           │
└─────────────────────────────────────────────┘
```

### Mobile-aware

Логика engine/state **platform-agnostic**. Не предполагать keyboard/mouse/wide sidebars.  
Mobile: Narrative / Stats / Inventory / Journal как stacked или tabs.

**Не** реализовывать эти экраны сейчас.

---

## 24. Quality risks / failure modes

QA later must hunt:

- resurrected dead characters  
- duplicated / impossible inventory  
- wrong locations  
- forgotten injuries / relationships / quests  
- canon leakage / spoiler leakage  
- contradictory timeline  
- AI changing numeric stats without validation  
- inventing hidden state retroactively  
- endless repetitive encounters  
- railroading back to original plot  
- meaningless / fake choices (all options → same outcome)  

**Success feel:** “I entered this book’s world” — не “I’m chatting with an AI that read the book.”  
World consistency · Agency · Consequences · Memory · Progression · Discovery.

---

## 25. Dependencies on Libris systems

Play **сильно** зависит от зрелого book understanding. Размещать после (или опираясь на) зрелости:

| Foundation | Role for Play |
|------------|----------------|
| Search / retrieval (3a+) | relevant passage / bible retrieval |
| Characters (3b) | cast, roles, portraits hooks |
| Canon / Timeline (3c) | Game Bible, Canon Mode, branch base |
| Book DNA / Studio world (later) | themes, factions, places |
| Existing AI providers | Game Master backends |

**Не** назначать immediate implementation wave.  
**Не** сдвигать Wave 2.5 / FTS / Characters / Canon / Reader craft / Phase 6 NOW.

Roadmap location: **FUTURE → INTERACTIVE BOOKS / ADVANCED DERIVED EXPERIENCES**.

---

## 26. Explicit FUTURE / NOT IMPLEMENTED

| Area | Status |
|------|--------|
| Navigation / Play tab | NOT NOW |
| GameState types / DB | NOT NOW |
| Game Bible generation | NOT NOW |
| Genre / RPG UI | NOT NOW |
| Dice / combat / character sheets | NOT NOW |
| Ruleset adapters | NOT NOW |
| Unity / Godot / visuals | NOT NOW |
| Dependencies | NONE for this doc task |

**Most important rule:**

> **AI NARRATES. LIBRIS OWNS STATE. THE RULESET OWNS MECHANICS.**

---

## RPG Mode — Rule system selection (FUTURE)

Когда genre = **RPG**, игрок *в будущем* выбирает **rules system**.

Conceptual UI:

```text
Game Genre: ● RPG
RPG System: [ GURPS ▼ ]
```

Possible systems (examples):

- GURPS  
- Dungeons & Dragons / D&D  
- Fuzion  
- F.A.T.A.L. (optional / advanced — see note)  
- **Libris Native** (default recommended)  
- Custom / future rulesets  

### Ruleset is a first-class domain concept

**Не** hardcode `if system == "DND"` по всему приложению.  
**Не** прятать правила только в AI prompts.

Conceptual abstraction:

```text
RpgRuleset {
  id, displayName, version
  characterCreationRules
  attributes, derivedStats, skills
  inventoryRules, equipmentRules
  combatRules, checks, diceMechanics
  damageRules, healingRules, advancementRules
  failureRules, deathRules, resourceRules
  magicOrPowerSystem
  genreConstraints
}
```

### Adapter architecture

```text
Libris Play → RPG Mode → RpgRulesetAdapter → Selected Ruleset

Adapters (conceptual):
  LibrisNativeRuleset
  GurpsCompatibleRuleset
  DndCompatibleRuleset
  FuzionCompatibleRuleset
  …
```

Game Engine talks to the adapter.  
AI Game Master **не** самостоятельно решает, как работает rules system.

### Examples (documentation only)

**GURPS-like:** attributes, skills, advantages/disadvantages, equipment, success checks, damage, progression — engine calculates; AI narrates.

**D&D-like:** abilities, classes, levels, HP, armor, saves, spells, initiative — same split. Combat/spells **не** реализовывать сейчас.

**Fuzion-like:** own attributes/skills/derived stats/task resolution — common interface where possible; allow ruleset-specific extension data. Do not force every system into one identical mechanic.

### System-specific character creation

Selecting the system changes creation flow (GURPS sheet ≠ D&D sheet ≠ Libris Native).  
Не делать один generic sheet «для всех систем».

### Libris Native (default)

Собственный lightweight ruleset:

- easy, narrative-first  
- book-adaptation friendly  
- suitable for local AI + mobile  
- minimal setup  

Conceptual sketch (не финальная механика): Health, Stamina, Will, Knowledge, Social, Perception + skills, inventory, relationships, conditions, quests, simple deterministic checks.

### Ruleset vs book world

Orthogonal:

| Layer | Owns |
|-------|------|
| Source book | world / characters / canon |
| Genre | experience shape |
| RPG ruleset | mechanics / sheet / checks / combat / progression |

Example: *Dracula* world + GURPS-compatible mechanics **or** Libris Native **or** D&D-compatible — same world, different mechanics.

### Compatibility UX (future)

Recommended / Compatible / Advanced hints — **не** запрещать unusual combos (*Pride and Prejudice* + D&D) unless technically impossible.

### Ruleset-specific state

`GameState.rulesetId` + `rulesetVersion` + `rulesetState` extension — avoid hundreds of nullable universal fields.

### Third-party systems / licensing

GURPS, D&D, Fuzion, F.A.T.A.L. и др. — чужой IP/бренды.

Перед любой named implementation:

- research license  
- no proprietary rulebook prose / tables / art / trademarks in-bundle  
- prefer “compatible ruleset” / “user-supplied rules definition” wording  
- document attribution & trademark constraints  

**Не** делать licensing assumptions в production code сейчас.

### Custom / user-defined rulesets

Future: user-supplied rules doc / structured definition / custom sheet / dice model → adapter.  
Plugin infrastructure — **не сейчас**.

### F.A.T.A.L. note

Optional external/advanced reference only — **не** default/recommended.  
Any future pursuit needs separate review: licensing, suitability, age rating, store policy, complexity.  
**Не** воспроизводить rulebook content в рамках этого roadmap-документа.

### Updated RPG creation flow

```text
SELECT BOOK
  ↓ CREATE LIBRIS PLAY GAME
  ↓ GENRE: RPG
  ↓ RULE SYSTEM (GURPS / D&D / Fuzion / F.A.T.A.L. / Libris Native / Custom)
  ↓ CANON / REMIX
  ↓ PLAYER ROLE
  ↓ CHARACTER CREATION (system-specific)
  ↓ GAME BIBLE
  ↓ RULESET INITIALIZATION
  ↓ GAME STATE
  ↓ START GAME
```

**All RPG ruleset support: FUTURE / NOT IMPLEMENTED** — no dropdowns, sheets, dice code, combat, adapters, DB fields in this task.

---

## Core architecture (summary)

```text
BOOK
  ↓
мир / канон / персонажи   (Book Intelligence)
  +
ЖАНР ИГРЫ
  +
RPG RULESET   (when genre = RPG)
  ↓
GAME BIBLE
  ↓
GAME ENGINE   (state + ruleset mechanics)
  ↕
AI GAME MASTER
  ↓
INTERACTIVE SESSION
```

Alternate view:

```text
Book
 ↓ Book Intelligence
 ↓ Game Bible
 ↓ Genre Ruleset (+ RpgRuleset when RPG)
 ↓ Persistent Game State
 ↕ AI Game Master
 ↓ Interactive Session
```

---

## Freeform player input

Major capability: **Do something else** — не только кнопки.

Example: *“I quietly move the wardrobe against the door and wait by the window.”*

AI interprets intent → Engine validates possibility → State updates → Narrator describes result.

---

## Copyright / user content

Treat Play as user-requested interactive transformation of a book the user has access to.  
Original source stays local/unchanged unless the chosen AI provider requires otherwise.  
Private use vs redistribution of derived adaptations may differ legally — document later; no enforcement in this task.

---

## Creation / UI examples (stats · inventory · scene)

Conceptual only — matches product feel, not a shippable screen:

```text
STATS / INVENTORY / SCENE
You hear scratching behind the hotel-room door.
[ Knock ] [ Draw revolver ] [ Look through keyhole ] [ Leave ]
[ Do something else... ]
```

---

*End of FUTURE brief. No implementation follows from this file alone.*
