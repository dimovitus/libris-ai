import { PlayRpgSetup, PlayDicePanel, PlayCheckPreview, characterHasErrors } from "./PlayRpgSetup";
import { PlayEquipment, equipmentCategoryName } from "./PlayEquipment";
import { PlayCharacterAi } from "./PlayCharacterAi";
import { useEffect, useMemo, useRef, useState } from "react";
import { fatalCoreAbilities, checkFormula, playSystem, analyzePlayScenario, getPlayPlayerView, getPlayJournal, getPlayTurnEvidence, type Book, type CanonFact, type Chapter, type PlayEffect } from "@libris/core";
import { CanonOverlay } from "./CanonOverlay";
import { createProviderFromSettings, interpretPlayIntent, loadAiSettings, narratePlayTurn, type PlayAdaptationInput, type PlayAdaptationDraft, type PlayTurnNarration, type PlayIntent } from "@libris/ai";
import type { LibrisDatabase, PlayDraftRecord, PlaySessionRecord } from "@libris/db";
import { BookCover, Button } from "@libris/ui";
import type { AppLocale } from "../lib/locale";
import { proposePlayFromBook } from "../lib/play";
import { commitPlaySessionIntent, commitPlaySessionAction, restorePlayDraft, savePlayDraft, restorePlaySession, startReviewedPlaySession, type ActivePlaySession } from "../lib/playSessions";
import "./play.css";

interface Props {
  db: LibrisDatabase;
  books: Book[];
  locale: AppLocale;
  initialBookId?: string | null;
  onSettings: () => void;
  onRead: (id: string) => void;
  /** Injectable generation boundary for offline UI verification. */
  proposeDraft?: typeof proposePlayFromBook;
  narrateTurn?: typeof narratePlayTurn;
  interpretIntent?: typeof interpretPlayIntent;
}

export function PlayView({ db, books, locale, initialBookId, onSettings, proposeDraft = proposePlayFromBook, narrateTurn = narratePlayTurn, interpretIntent = interpretPlayIntent }: Props) {
  const ru = locale === "ru";
  const tr = (ruText: string, en: string) => ru ? ruText : en;
  const questStatus = (status: string) => ru ? ({ available: "Доступно", active: "В процессе", completed: "Завершено", failed: "Провалено" }[status] ?? status) : status;
  const [bookId, setBookId] = useState(initialBookId ?? books[0]?.id ?? "");
  const book = books.find((entry) => entry.id === bookId);
  const [facts, setFacts] = useState<CanonFact[]>([]);
  const [preparation, setPreparation] = useState<{ chapters: Chapter[]; chapterIndex: number } | null>(null);
  const [sourceIds, setSourceIds] = useState<string[]>([]);
  const [knownIds, setKnownIds] = useState<string[]>([]);
  const [sessions, setSessions] = useState<PlaySessionRecord[]>([]);
  const [role, setRole] = useState(ru ? "Путешественник в мире книги" : "A traveler in the book's world");
  const [character, setCharacter] = useState<PlayAdaptationInput["character"]>();
  const [mode, setMode] = useState<"canon" | "remix">("canon");
  const [draft, setDraft] = useState<PlayAdaptationDraft | null>(null);
  const [savedDrafts, setSavedDrafts] = useState<PlayDraftRecord[]>([]);
  const [draftSaved, setDraftSaved] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [session, setSession] = useState<ActivePlaySession | null>(null);
  const [pendingIntent, setPendingIntent] = useState<PlayIntent | null>(null);
  const [aiPending, setAiPending] = useState(false);
  const aiController = useRef<AbortController | null>(null);
  const [freeform, setFreeform] = useState("");
  const [operationBusy, setBusy] = useState(false);
  const [characterBusy, setCharacterBusy] = useState(false);
  const busy = operationBusy || characterBusy;
  const [creating, setCreating] = useState(false);
  const [creationSeconds, setCreationSeconds] = useState(0);
  const [creationError, setCreationError] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [narration, setNarration] = useState<PlayTurnNarration | null>(null);
  const journey = useMemo(() => session ? getPlayJournal(session.scenario, session.state) : [], [session]);
  const outcome = useMemo(() => session?.state.turn ? getPlayTurnEvidence(session.scenario, session.state) : null, [session]);
  const quality = useMemo(() => draft ? analyzePlayScenario(draft.scenario, draft.canonMode) : null, [draft]);
  const generation = useRef(0);
  const lock = useRef(false);
  const creationController = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!creating) return;
    const started = Date.now();
    const timer = window.setInterval(() => setCreationSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [creating]);

  useEffect(() => {
    const token = ++generation.current;
    setFacts([]); setSessions([]); setSourceIds([]); setKnownIds([]);
    setSavedDrafts([]); setDraftSaved(false);
    setPreparation(null);
    setCreating(false); setCreationError(""); setPendingIntent(null); setAiPending(false);
    setDraft(null); setSession(null); setReviewed(false); setError(""); setNotice("");
    setLoading(true);
    void (async () => {
      try {
        const rows = await db.listPlaySessions(bookId);
        const source = await db.listCanonFacts(bookId, { confirmedOnly: true });
        const drafts = await db.listPlayDrafts(bookId);
        if (generation.current !== token) return;
        setSessions(rows); setFacts(source); setSavedDrafts(drafts);
      } catch (e) { if (generation.current === token) setError(String(e)); }
      finally { if (generation.current === token) setLoading(false); }
    })();
    return () => { generation.current++; creationController.current?.abort(); aiController.current?.abort(); };
  }, [db, bookId]);

  useEffect(() => { heading.current?.focus(); }, [session?.state.turn, Boolean(draft)]);

  async function run(task: (isCurrent: () => boolean) => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    const token = generation.current;
    const isCurrent = () => token === generation.current;
    try { await task(isCurrent); }
    catch (e) { if (isCurrent()) setError(e instanceof Error ? e.message : String(e)); }
    finally { lock.current = false; if (isCurrent()) setBusy(false); }
  }

  async function requestAi<T>(task: (signal: AbortSignal) => Promise<T>, current: () => boolean): Promise<T | undefined> {
    const controller = new AbortController();
    aiController.current = controller; setAiPending(true);
    try {
      const result = await task(controller.signal);
      controller.signal.throwIfAborted();
      return current() ? result : undefined;
    } catch (e) {
      if (!controller.signal.aborted) throw e;
      if (current()) setNotice(tr("Запрос отменён. Игровой ход не изменён.", "Request cancelled. Your game turn is unchanged."));
      return undefined;
    } finally {
      if (aiController.current === controller) aiController.current = null;
      if (current()) setAiPending(false);
    }
  }

  async function openSession(id: string, isCurrent: () => boolean) {
    const record = await db.getPlaySession(id);
    if (!record) throw new Error(tr("Сессия больше не существует.", "This session no longer exists."));
    const restored = restorePlaySession(record);
    if (isCurrent()) { setSession(restored); setDraft(null); setFreeform(""); setPendingIntent(null); setNarration(null); }
  }

  function prepareBook() {
    void run(async (current) => {
      const chapters = await db.getChapters(bookId);
      const progress = await db.getProgress(bookId);
      if (current()) setPreparation({ chapters, chapterIndex: Math.min(Math.max(0, progress?.chapterIndex ?? 0), Math.max(0, chapters.length - 1)) });
    });
  }

  function closePreparation() {
    setPreparation(null);
    void run(async (current) => {
      const rows = await db.listCanonFacts(bookId, { confirmedOnly: true });
      if (!current()) return;
      setFacts(rows);
      const valid = new Set(rows.map((fact) => fact.id));
      setSourceIds((ids) => ids.filter((id) => valid.has(id)));
      setKnownIds((ids) => ids.filter((id) => valid.has(id)));
      setNotice(rows.length ? tr("Основа готова. Выберите факты ниже и создайте черновик игры.", "Source material is ready. Select facts below and create a game draft.") : tr("Добавьте хотя бы один факт и подтвердите его — затем можно создать игру.", "Add and confirm at least one fact to create a game."));
    });
  }

  function act(actionId: string) {
    if (!session) return;
    void run(async (isCurrent) => {
      const next = await commitPlaySessionAction(db, session, actionId);
      if (isCurrent()) { setSession(next); setFreeform(""); setPendingIntent(null); setNarration(null); }
    });
  }

  const view = session ? getPlayPlayerView(session.scenario, session.state) : null;
  function describe(effect: PlayEffect): string {
    const scenario = draft!.scenario;
    switch (effect.kind) {
      case "item": return `${scenario.items.find((item) => item.id === effect.id)?.name}: ${effect.delta > 0 ? "+" : ""}${effect.delta}`;
      case "stat": return `${scenario.stats.find((stat) => stat.id === effect.id)?.name}: ${effect.delta > 0 ? "+" : ""}${effect.delta}`;
      case "move": return `${tr("Переход к сцене", "Go to scene")} ${effect.sceneId}`;
      case "discover": return `${tr("Узнать", "Discover")}: ${scenario.facts.find((fact) => fact.id === effect.factId)?.text}`;
      case "diverge": return `Remix: ${effect.replacement}`;
      case "quest": return `${scenario.quests.find((quest) => quest.id === effect.id)?.title}: ${questStatus(effect.status)}`;
    }
  }
  const terminal = session && session.scenario.scenes.find((scene) => scene.id === session.state.sceneId)?.actions.length === 0;
  return <section className="play-view" aria-busy={busy || loading}>
    <header className="play-header">
      <div><p className="play-eyebrow">LIBRIS PLAY · {tr("Интерактивная проза", "Interactive fiction")}</p>
        <h1 ref={heading} tabIndex={-1}>{session ? tr("Внутри истории", "Inside the story") : draft ? tr("Ваша адаптация", "Your adaptation") : tr("Войдите в мир книги", "Enter a book's world")}</h1>
        <p>{book?.title ?? tr("Выберите книгу из библиотеки", "Choose a book from your library")}</p></div>
      {book && <BookCover title={book.title} coverDataUrl={book.coverDataUrl} className="play-cover" />}
    </header>
    {error && <div className="play-message play-error" role="alert">{error}
      {session && <Button variant="secondary" disabled={busy} onClick={() => void run((current) => openSession(session.record.id, current))}>{tr("Загрузить сохранённый ход", "Reload saved turn")}</Button>}
    </div>}
    {notice && <p className="play-message" role="status">{notice}</p>}
    {operationBusy && !creating && <div className="play-toolbar"><p role="status">{aiPending ? tr("Ожидаем ответ AI…", "Waiting for AI…") : tr("Сохраняем…", "Saving…")}</p>{aiPending && <Button variant="secondary" onClick={() => aiController.current?.abort()}>{tr("Отменить запрос", "Cancel request")}</Button>}</div>}
    {!books.length ? <p>{tr("Добавьте книгу в библиотеку, чтобы создать игру.", "Add a book to your library to create a game.")}</p> : session && view ? <>
      <div className="play-toolbar"><span>{session.record.role} · {session.state.canonMode === "canon" ? "Canon" : "Remix"}</span>
        <span role="status">{tr("Сохранён ход", "Saved turn")} {session.state.turn}</span>
        <Button variant="secondary" disabled={busy} onClick={() => void run(async (current) => {
          const rows = await db.listPlaySessions(bookId);
          if (current()) { setSessions(rows); setSession(null); }
        })}>{tr("К сессиям", "Sessions")}</Button></div>
      <div className="play-layout"><article className="play-narrative">
        {outcome && <section className="play-outcome" aria-label={tr("Результат хода", "Turn result")}>
          <h2>{tr("Ход", "Turn")} {session.state.turn} · {outcome.action}</h2>
          {outcome.check && <p>{session.scenario.rpgSystem ? playSystem(session.scenario.rpgSystem).dice : "1d20"}: {outcome.check.roll} · {outcome.check.success ? tr("Успех", "Success") : tr("Неудача", "Failure")}</p>}
          {outcome.checkDetails && <div className="play-check-preview">
            <span>{outcome.checkDetails.skillName ?? outcome.checkDetails.statName}: {outcome.checkDetails.stat} · [{outcome.checkDetails.diceValues.join(", ")}] → {outcome.checkDetails.roll}{outcome.checkDetails.extraDice.length > 0 ? ` (${tr("доп.", "extra")}: ${outcome.checkDetails.extraDice.join(", ")})` : ""} {outcome.checkDetails.modifier < 0 ? "−" : "+"} {Math.abs(outcome.checkDetails.modifier)} = {outcome.checkDetails.total}; {tr("цель", "target")} {outcome.checkDetails.comparison} {outcome.checkDetails.target}</span>
            {outcome.checkDetails.critical && <strong>{outcome.checkDetails.critical === "success" ? tr("Критический результат: успех / усиление броска", "Critical result: success / extended roll") : tr("Критический результат: провал / снижение броска", "Critical result: failure / reduced roll")}</strong>}
            {outcome.checkDetails.ruleOverride && <strong>{tr("Результат определён правилом автоматического успеха/провала системы.", "The system's automatic success/failure rule overrides the arithmetic.")}</strong>}
          </div>}
          <ul>
            {outcome.inventoryChanges.map((item, index) => <li key={`item-${index}`}>{item.name}: {item.before} → {item.after} ({item.after > item.before ? "+" : ""}{item.after - item.before})</li>)}
            {outcome.statChanges.map((stat, index) => <li key={`stat-${index}`}>{stat.name}: {stat.before} → {stat.after} ({stat.after > stat.before ? "+" : ""}{stat.after - stat.before})</li>)}
            {outcome.questChanges.map((quest, index) => <li key={`quest-${index}`}>{quest.title}: {questStatus(quest.status)}</li>)}
            {outcome.discoveries.map((fact, index) => <li key={`fact-${index}`}>{fact.remixed ? "Remix" : tr("Открытие", "Discovery")}: {fact.text}</li>)}
          </ul>
          {outcome.previousScene !== outcome.currentScene && <p className="play-muted">{tr("Вы перешли к новой сцене.", "You entered a new scene.")}</p>}
          {outcome.previousScene === outcome.currentScene && !outcome.inventoryChanges.length && !outcome.statChanges.length && !outcome.questChanges.length && !outcome.discoveries.length && <p className="play-muted">{tr("Вы остались в этой сцене. Ресурсы, задания и знания не изменились.", "You remain in this scene. Resources, quests and knowledge are unchanged.")}</p>}
        </section>}
        <p className="play-scene">{view.scene.text}</p>
        {session.state.turn > 0 && <section className="play-narration" aria-label={tr("Рассказ хода", "Turn narration")}>
          {narration?.gameId === session.state.gameId && narration.turn === session.state.turn ? <>
            <p className="play-eyebrow">{tr("Рассказ хода · AI", "Turn narration · AI")}</p>
            <p className="play-scene">{narration.text}</p>
          </> : <Button variant="secondary" disabled={busy} onClick={() => void run(async (current) => {
            try {
              const result = await requestAi(signal => narrateTurn(createProviderFromSettings(loadAiSettings()), session.scenario, session.state, ru ? "ru" : "en", signal), current);
              if (result && current() && result.gameId === session.state.gameId && result.turn === session.state.turn) setNarration(result);
            } catch {
              if (current()) setNotice(tr("Рассказчик недоступен. Ход сохранён — можно продолжить игру или повторить запрос.", "Narration is unavailable. Your turn is saved; continue playing or retry."));
            }
          })}>{tr("Рассказать этот ход · AI", "Narrate this turn · AI")}</Button>}
        </section>}
        <div className="play-choices">{view.choices.map((choice, index) => {
          const check = session.scenario.scenes.find(scene => scene.id === session.state.sceneId)!.actions.find(action => action.id === choice.id)!.check;
          const stat = check ? view.stats.find(entry => entry.id === check.statId)! : null;
          return <div key={choice.id} className="play-choice">
            <button type="button" disabled={busy} onClick={() => act(choice.id)} aria-describedby={check ? `play-check-${index}` : undefined}><span>{String(index + 1).padStart(2, "0")}</span>{choice.label}</button>
            {check && stat && <div id={`play-check-${index}`}><PlayCheckPreview system={session.scenario.rpgSystem} stat={stat.value} difficulty={check.difficulty} name={stat.name} ru={ru} scenario={session.scenario} state={session.state} actionCheck={check} /></div>}
          </div>;
        })}</div>
        {terminal ? <p className="play-ending">{tr("История завершена. Ваш путь сохранён.", "The story ends here. Your journey is saved.")}</p> : !view.choices.length ? <p role="status">{tr("Нет допустимых действий. Можно вернуться к сессиям и создать новую адаптацию.", "No legal actions remain. Return to sessions to create another adaptation.")}</p> : <form className="play-freeform" onSubmit={(event) => {
          event.preventDefault();
          void run(async (current) => {
            setPendingIntent(null);
            const intent = await requestAi(signal => interpretIntent(createProviderFromSettings(loadAiSettings()), session.scenario, session.state, freeform, ru ? "ru" : "en", signal), current);
            if (!intent || !current()) return;
            if (!intent.actionId) { setNotice(tr("Для этого намерения пока нет действия. Уточните его или выберите вариант выше.", "This intent has no supported action yet. Clarify it or choose an option above.")); return; }
            setPendingIntent(intent);
          });
        }}><label htmlFor="play-intent">{tr("Своими словами", "In your own words")}</label>
          <textarea id="play-intent" maxLength={2000} value={freeform} disabled={busy} onChange={(e) => { setFreeform(e.target.value); setPendingIntent(null); }} placeholder={tr("Что вы хотите сделать?", "What do you want to do?")} />
          <small>{tr("AI предложит доступное действие. Ход будет выполнен только после подтверждения.", "AI suggests an available action. Your turn executes only after confirmation.")}</small>
          <Button type="submit" disabled={busy || !freeform.trim()}>{tr("Распознать действие", "Interpret action")}</Button>
        </form>}
        {pendingIntent && <section className="play-message" aria-label={tr("Подтверждение действия", "Confirm action")}>
          <h3>{tr("AI предлагает", "AI suggests")}: {view.choices.find(choice => choice.id === pendingIntent.actionId)?.label}</h3>
          <p>{tr("Подтвердите выбор: после этого выполняется ход, включая предусмотренный бросок и расход ресурсов.", "Confirm to execute the turn, including any required roll and resource costs.")}</p>
          <div className="play-toolbar"><Button disabled={busy} onClick={() => void run(async current => {
            const next = await commitPlaySessionIntent(db, session, pendingIntent);
            if (current()) { setSession(next); setFreeform(""); setPendingIntent(null); setNarration(null); }
          })}>{tr("Подтвердить действие", "Confirm action")}</Button>
          <Button variant="secondary" disabled={busy} onClick={() => setPendingIntent(null)}>{tr("Изменить намерение", "Revise intent")}</Button></div>
        </section>}
      </article><aside className="play-journal" aria-label={tr("Состояние и журнал", "State and journal")}>
        <h2>{tr("Персонаж", "Character")}</h2><p>{session.scenario.rpgSystem ? playSystem(session.scenario.rpgSystem).name : "Libris"}</p><PlayDicePanel key={session.state.gameId} system={session.scenario.rpgSystem} ru={ru} />
        {session.scenario.rpgSystem === "fatal-2004-abilities" && <p>{fatalCoreAbilities(view.stats).map(stat => `${stat.name}: ${stat.value}`).join(" · ")}</p>}
        {view.stats.map((stat) => <p key={stat.id}>{stat.name} <strong>{stat.value}</strong></p>)}
        {!!session.scenario.mechanics?.skills.length && <section><h3>{tr("Навыки", "Skills")}</h3>{session.scenario.mechanics.skills.map(skill => <p key={skill.id}>{skill.name}: {skill.rating}{skill.learningPenalty ? ` · ${tr("штраф обучения", "learning penalty")} ${skill.learningPenalty}` : ""}</p>)}</section>}
        <h3>{tr("Инвентарь", "Inventory")}</h3>{view.inventory.length ? view.inventory.map((item) => <p key={item.id}>{item.name} × {item.count} <small>{equipmentCategoryName(session.scenario.items.find(entry => entry.id === item.id)?.category, ru)}</small></p>) : <p className="play-muted">{tr("Пусто", "Empty")}</p>}
        <PlayEquipment scenario={session.scenario} state={session.state} ru={ru} />
        <h3>{tr("Задания", "Quests")}</h3>{view.quests.length ? view.quests.map((quest) => <p key={quest.id}>{quest.title} · {questStatus(quest.status)}</p>) : <p className="play-muted">{tr("Пока нет", "None yet")}</p>}
        <h3>{tr("Открытия", "Discoveries")}</h3>{view.facts.map((fact) => <p key={fact.id}>{fact.text} <small>{fact.remixed ? "Remix · " : ""}{tr("Глава", "Chapter")} {fact.sourceChapterIndex + 1}</small></p>)}
        <details className="play-history"><summary>{tr("Ваш путь", "Your journey")} · {journey.length}</summary>
          {journey.length ? <ol>{[...journey].reverse().map((entry) => <li key={entry.turn} value={entry.turn}><strong>{entry.action}</strong>
            {entry.check && <small>{session.scenario.rpgSystem ? playSystem(session.scenario.rpgSystem).dice : "1d20"}: {entry.check.roll} · {entry.check.success ? tr("Успех", "Success") : tr("Неудача", "Failure")}</small>}
          </li>)}</ol> : <p className="play-muted">{tr("История начнётся с вашего первого выбора.", "Your journey begins with your first choice.")}</p>}
        </details>
      </aside></div>
    </> : draft ? <div className="play-draft">
      <p role="status">{draftSaved ? tr("Черновик сохранён. Можно вернуться к нему позже.", "Draft saved. You can return to it later.") : tr("Черновик ещё не сохранён. Повторите сохранение перед уходом.", "Draft is not saved yet. Retry saving before leaving.")}</p>
      {!draftSaved && <Button disabled={busy} onClick={() => void run(async (current) => {
        const record = await savePlayDraft(db, draft);
        if (current()) { setDraftSaved(true); setSavedDrafts(rows => [record, ...rows]); }
      })}>{tr("Повторить сохранение", "Retry saving")}</Button>}
      {quality && <section className="play-message" role="status">
        <strong>{quality.status === "passed" ? tr("Механика проверена: финал достижим", "Mechanics checked: an ending is reachable") : quality.status === "incomplete" ? tr("Проверка не завершена: слишком много состояний", "Check incomplete: too many states") : tr("Обнаружены проблемы прохождения", "Playability issues found")}</strong>
        {quality.status !== "passed" && <p>{tr("Старт отключён. Вернитесь к настройкам и создайте новый черновик.", "Starting is disabled. Return to setup and generate another draft.")}</p>}
        {quality.problems.map((problem, index) => <p key={index}>{tr("Сцена", "Scene")} {problem.sceneId}: {problem.reason === "no-actions" ? tr("нет допустимых действий", "no legal actions") : tr("из этой ветки нельзя достичь финала", "this branch cannot reach an ending")}</p>)}
        {quality.unreachableSceneIds.length > 0 && <p>{tr("Недостижимые сцены", "Unreachable scenes")}: {quality.unreachableSceneIds.join(", ")}</p>}
        {quality.status === "passed" && <small>{tr("Проверка правил не оценивает качество текста и отсутствие спойлеров.", "Rules validation does not assess prose quality or spoilers.")}</small>}
      </section>}
      <p>{tr("Режим автора: просмотр раскрывает сцены и развилки. Проверьте канон, знания персонажа и последствия до старта.", "Author view: this preview reveals scenes and branches. Review canon, character knowledge and consequences before starting.")}</p>
      <p>{draft.scenario.mechanics ? tr("Проверки v2 · навыки и правила системы", "Checks v2 · system skills and rules") : checkFormula(draft.scenario.rpgSystem)}</p><p>{draft.role} · {draft.canonMode === "canon" ? "Canon" : "Remix"}</p>
      {draft.scenario.mechanics?.skills.map(skill => <p key={skill.id}>{skill.name}: {skill.rating}</p>)}
      <p>{tr("Начальный инвентарь", "Starting inventory")}: {draft.scenario.items.filter((item) => item.initialCount > 0).map((item) => `${item.name} × ${item.initialCount}`).join(" · ") || tr("пусто", "empty")}</p>
      <p>{tr("Характеристики", "Stats")}: {draft.scenario.stats.map((stat) => `${stat.name}: ${stat.initial} (${stat.min}–${stat.max})`).join(" · ") || "—"}</p>
      <p>{tr("Известно в начале", "Known at the start")}: {draft.scenario.facts.filter((fact) => draft.scenario.initialDiscoveredFacts.includes(fact.id)).map((fact) => fact.text).join(" · ") || tr("ничего из выбранных фактов", "none of the selected facts")}</p>
      {draft.scenario.scenes.map((scene) => <details key={scene.id} open={scene.id === draft.scenario.startingSceneId}>
        <summary>{tr("Сцена", "Scene")} {scene.id}{scene.actions.length ? "" : tr(" · Финал", " · Ending")}</summary>
        <p className="play-scene">{scene.text}</p><ul>{scene.actions.map((action) => <li key={action.id}>{action.label}
          {action.once && <small>{tr("Один раз", "Once only")}</small>}
          {action.requiresItems?.map((item) => <small key={item.id}>{tr("Нужно", "Requires")}: {draft.scenario.items.find((entry) => entry.id === item.id)?.name} × {item.count}</small>)}
          {action.requiresFacts?.map((id) => <small key={id}>{tr("Нужно знать", "Must know")}: {draft.scenario.facts.find((fact) => fact.id === id)?.text}</small>)}
          {action.effects.map((effect, index) => <small key={index}>{describe(effect)}</small>)}
          {action.check && <><small>{draft.scenario.stats.find((stat) => stat.id === action.check!.statId)?.name} · {tr("Сложность / штраф", "Difficulty / penalty")}: {action.check.difficulty}</small>
            <PlayCheckPreview system={draft.scenario.rpgSystem} stat={draft.scenario.stats.find(s => s.id === action.check!.statId)!.initial} difficulty={action.check.difficulty} name={action.check.statId} ru={ru} scenario={draft.scenario} state={{ stats: draft.scenario.stats.map(s => ({ ...s, value: s.initial })) }} actionCheck={action.check} />
            <small>{tr("При успехе", "On success")}: {action.check.success.map(describe).join(" · ") || "—"}</small>
            <small>{tr("При неудаче", "On failure")}: {action.check.failure.map(describe).join(" · ") || "—"}</small></>}
        </li>)}</ul>
      </details>)}
      <label className="play-check"><input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} disabled={busy} />{tr("Я просмотрел сценарий и готов начать", "I have reviewed the scenario and am ready to start")}</label>
      <div className="play-toolbar"><Button disabled={busy || !draftSaved || !reviewed || quality?.status !== "passed"} onClick={() => void run(async (current) => {
        const next = await startReviewedPlaySession(db, draft);
        if (current()) { setSession(next); setDraft(null); }
      })}>{tr("Начать и сохранить", "Start and save")}</Button>
        <Button variant="secondary" disabled={busy || !draftSaved} onClick={() => { setDraft(null); setReviewed(false); }}>{tr("К настройкам и черновикам", "Setup and drafts")}</Button></div>
    </div> : <div className="play-setup">
      <label htmlFor="play-book">{tr("Книга", "Book")}</label><select id="play-book" value={bookId} disabled={busy} onChange={(e) => setBookId(e.target.value)}>{books.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}</select>
      {loading ? <p role="status">{tr("Загрузка…", "Loading…")}</p> : <>
        {savedDrafts.length > 0 && <section className="play-sessions"><h2>{tr("Сохранённые черновики", "Saved drafts")}</h2>{savedDrafts.map(saved => <button type="button" key={saved.id} disabled={busy} onClick={() => void run(async () => {
          const restored = restorePlayDraft(saved);
          setDraft(restored); setDraftSaved(true); setReviewed(false);
        })}><span>{saved.role} · {saved.canonMode === "canon" ? "Canon" : "Remix"}</span><small>{tr("Просмотреть", "Review")} · {new Date(saved.updatedAt).toLocaleString(locale)}</small></button>)}</section>}
        {sessions.length > 0 && <section className="play-sessions"><h2>{tr("Продолжить историю", "Continue a story")}</h2>{sessions.map((saved) => <button type="button" key={saved.id} disabled={busy} onClick={() => void run((current) => openSession(saved.id, current))}><span>{saved.role}</span><small>{tr("Ход", "Turn")} {saved.turn} · {new Date(saved.updatedAt).toLocaleString(locale)}</small></button>)}</section>}
        <h2>{tr("Новая адаптация", "New adaptation")}</h2>
        <p className="play-muted">{tr("Короткая интерактивная история по подтверждённым фактам книги. Генерация использует ваш текущий AI-провайдер.", "A short interactive story based on confirmed book facts. Generation uses your current AI provider.")}</p>
        <Button variant="secondary" onClick={onSettings} disabled={busy}>{tr("Настройки AI", "AI settings")}</Button>
        <p className="play-muted">{tr("1. Настройте роль и правила → 2. Подготовьте основу → 3. Создайте и просмотрите сценарий → Начните игру.", "1. Set your role and rules → 2. Prepare source material → 3. Create and review the scenario → Start playing.")}</p>
          <label htmlFor="play-role">{tr("Ваша роль", "Your role")}</label><input id="play-role" value={role} maxLength={1000} disabled={busy} onChange={(e) => setRole(e.target.value)} />
          <label htmlFor="play-mode">{tr("Правила истории", "Story rules")}</label><select id="play-mode" value={mode} disabled={busy} onChange={(e) => setMode(e.target.value as "canon" | "remix")}><option value="canon">Canon — {tr("следовать миру книги", "respect the book's world")}</option><option value="remix">Remix — {tr("менять историю", "change the story")}</option></select>
          <section className="play-message" aria-label={tr("Основа игры", "Game source material")}>
            <h3>{tr("Подтверждённые факты", "Confirmed facts")}: {facts.length}</h3>
            <p>{tr("Добавьте факты вручную или извлеките их из книги с помощью AI. Проверьте и подтвердите предложения. Всё это можно сделать здесь, не уходя в читалку.", "Add facts manually or extract them from the book with AI. Review and confirm the proposals here without leaving Play.")}</p>
            <Button disabled={busy || !book} onClick={prepareBook}>{tr("Подготовить основу игры", "Prepare game source")}</Button>
            <small>{tr("AI-извлечение использует текущий провайдер и выбранную в окне подготовки границу спойлеров. Ручное добавление не требует AI.", "AI extraction uses your current provider and the spoiler boundary selected in preparation. Manual entry needs no AI.")}</small>
          </section>
          <details className="play-facts" open><summary>{tr("Материал и знания персонажа", "Source material and character knowledge")} · {sourceIds.length}/200</summary>
            <p>{tr("Режим автора: здесь могут быть спойлеры. Выберите материал для игры и отдельно — что персонаж знает в начале.", "Author view may contain spoilers. Select game material and, separately, what your character knows at the start.")}</p>
            {!facts.length && <p>{tr("Фактов пока нет. Нажмите «Подготовить основу игры» выше.", "No facts yet. Choose “Prepare game source” above.")}</p>}
            {facts.map((fact) => <div className="play-fact" key={fact.id}><label className="play-check"><input type="checkbox" disabled={busy || (!sourceIds.includes(fact.id) && sourceIds.length >= 200)} checked={sourceIds.includes(fact.id)} onChange={(e) => {
              setSourceIds((ids) => e.target.checked ? [...ids, fact.id] : ids.filter((id) => id !== fact.id));
              if (!e.target.checked) setKnownIds((ids) => ids.filter((id) => id !== fact.id));
            }} />{fact.text} <small>{tr("Глава", "Chapter")} {fact.chapterIndex + 1}</small></label>
              <label className="play-check play-muted"><input type="checkbox" disabled={busy || !sourceIds.includes(fact.id)} checked={knownIds.includes(fact.id)} onChange={(e) => setKnownIds((ids) => e.target.checked ? [...ids, fact.id] : ids.filter((id) => id !== fact.id))} />{tr("Известно персонажу с начала", "Known to the character at the start")}</label></div>)}
          </details>
          {(!sourceIds.length || !role.trim()) && <p role="status">{!role.trim() ? tr("Укажите роль персонажа.", "Enter your character's role.") : tr("Для создания игры выберите хотя бы один подтверждённый факт выше.", "Select at least one confirmed fact above to create a game.")}</p>}
          <PlayRpgSetup value={character} onChange={setCharacter} disabled={busy} ru={ru} />
          {character && <PlayCharacterAi key={bookId} character={character} role={role} ru={ru} disabled={busy || characterHasErrors(character)} onApply={setCharacter} onBusy={setCharacterBusy} />}
          <PlayDicePanel key={character?.system ?? "libris"} system={character?.system} ru={ru} />
          <Button disabled={busy || !sourceIds.length || !role.trim() || characterHasErrors(character)} onClick={() => void run(async (current) => {
            const controller = new AbortController();
            creationController.current = controller;
            setCreating(true); setCreationSeconds(0); setCreationError("");
            try {
              const result = await proposeDraft(db, bookId, { scenarioId: crypto.randomUUID(), scenarioVersion: "1", role, canonMode: mode, character,
                language: ru ? "ru" : "en", sourceFactIds: sourceIds, initialDiscoveredFacts: knownIds }, controller.signal);
              if (controller.signal.aborted || !current()) return;
              // Cancellation is only available during generation, never during a DB commit.
              setCreating(false);
              creationController.current = null;
              if (current()) { setDraft(result); setDraftSaved(false); setReviewed(false); }
              try {
                const record = await savePlayDraft(db, result);
                if (current()) { setDraftSaved(true); setSavedDrafts(rows => [record, ...rows]); }
              } catch (e) {
                if (current()) setError(tr("Не удалось сохранить черновик: ", "Could not save draft: ") + (e instanceof Error ? e.message : String(e)));
              }
            } catch (e) {
              if (current()) {
                if (controller.signal.aborted) setNotice(tr("Создание отменено. Настройки сохранены в форме.", "Creation cancelled. Your form settings are retained."));
                else setCreationError(e instanceof Error ? e.message : String(e));
              }
            } finally { creationController.current = null; if (current()) setCreating(false); }
          })}>{creating ? tr("Создаём игру…", "Creating game…") : tr("Создать черновик игры", "Create game draft")}</Button>
          {creating && <div className="play-creation-progress">
            <span className="play-spinner" aria-hidden="true" />
            <div><strong role="status">{tr("AI создаёт сценарий и проверяет его готовность", "AI is creating and validating the scenario")}</strong>
              <p>{tr("Если понадобится, финал будет исправлен автоматически. Дождитесь результата.", "The ending will be repaired automatically if needed. Please wait for the result.")}</p>
              <span aria-live="off">{tr("Прошло", "Elapsed")}: {creationSeconds} {tr("сек.", "sec.")}</span>
              <Button variant="secondary" onClick={() => creationController.current?.abort()}>{tr("Отменить создание", "Cancel creation")}</Button>
            </div>
          </div>}
          {creationError && <div className="play-message play-error" role="alert">{creationError}</div>}
      </>}
    </div>}
    {preparation && book && <CanonOverlay key={bookId} locale={locale} open db={db} book={book} chapters={preparation.chapters} chapterIndex={preparation.chapterIndex} onClose={closePreparation} />}
  </section>;
}
