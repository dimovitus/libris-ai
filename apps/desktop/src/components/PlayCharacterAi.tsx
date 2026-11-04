import { useEffect, useRef, useState } from "react";
import { fatalGeneratedScore, rollPlayDice } from "@libris/core";
import { createProviderFromSettings, loadAiSettings, proposePlayCharacterStats, type PlayAdaptationInput } from "@libris/ai";
import { Button } from "@libris/ui";
import { PlayCharacterCost } from "./PlayCharacterCost";

type Character = NonNullable<PlayAdaptationInput["character"]>;
export function PlayCharacterAi({ character, role, ru, disabled, onApply, onBusy }: {
  character: Character; role: string; ru: boolean; disabled: boolean;
  onApply: (character: Character) => void; onBusy: (busy: boolean) => void;
}) {
  const [proposal, setProposal] = useState<Awaited<ReturnType<typeof proposePlayCharacterStats>> | null>(null);
  const [pending, setPending] = useState(false);
  const [repairing, setRepairing] = useState(false);
  const [error, setError] = useState("");
  const [rolls, setRolls] = useState<string[]>([]);
  const [seconds, setSeconds] = useState(0);
  const [gurpsBudget, setGurpsBudget] = useState(50);
  const [fuzionBudget, setFuzionBudget] = useState(40);
  const attributeBudget = character.system === "fuzion-basic" ? fuzionBudget : gurpsBudget;
  const custom = character.system === "custom-d100" || character.system === "fatal-custom";
  const controller = useRef<AbortController | null>(null);
  const busyCallback = useRef(onBusy); busyCallback.current = onBusy;
  const tr = (a: string, b: string) => ru ? a : b;
  useEffect(() => {
    setProposal(null); setError(""); setRolls([]); setPending(false);
    return () => { controller.current?.abort(); controller.current = null; busyCallback.current(false); };
  }, [character, role, ru, attributeBudget]);
  useEffect(() => {
    if (!pending) return;
    const start = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [pending]);
  async function generate() {
    if (controller.current) return;
    const abort = new AbortController(); controller.current = abort;
    setPending(true); setRepairing(false); onBusy(true); setSeconds(0); setError(""); setProposal(null);
    try {
      let scores = character.system === "dnd-2024-basic" ? [15,14,13,12,10,8] : [];
      const log: string[] = [];
      if (character.system === "fatal-2004-abilities") {
        let seed = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
        scores = character.stats.map((stat) => {
          const roll = rollPlayDice(seed, 10, 100); seed = roll.randomState;
          const value = fatalGeneratedScore(roll.dice);
          log.push(`${stat.name}: ${roll.dice.join(" + ")} → ${value}`);
          return value;
        });
      }
      setRolls(log);
      const result = await proposePlayCharacterStats(createProviderFromSettings(loadAiSettings()), {
        character, scores, role, language: ru ? "ru" : "en", rulesBased: true,
        ...(["gurps4-basic", "fuzion-basic"].includes(character.system) ? { attributeBudget } : {}),
      }, abort.signal, () => { if (controller.current === abort && !abort.signal.aborted) setRepairing(true); });
      if (controller.current === abort && !abort.signal.aborted) setProposal(result);
    } catch (e) {
      if (controller.current === abort && !abort.signal.aborted) setError(tr("Не удалось подобрать характеристики. Проверьте настройки AI и повторите. ", "Could not suggest attributes. Check AI settings and retry. ") + String(e));
    } finally {
      if (controller.current === abort) { controller.current = null; setPending(false); onBusy(false); }
    }
  }
  return <section className="play-card" aria-label={tr("Быстрый персонаж с AI", "Quick AI character")} aria-busy={pending}>
    <h3>{tr("Характеристики по правилам системы", "System-based attribute creation")}</h3>
    <p>{tr("ИИ учитывает вашу роль и выбранный способ создания. Приложение проверяет характеристики перед применением. Навыки, уровень и снаряжение сохранятся, но их законность пока не проверяется — полный персонаж ещё не готов.", "AI considers your role and creation method. The app validates attributes before applying them. Skills, level and equipment stay unchanged but are not validated: the full character is not complete yet.")}</p>
    <p className="play-muted">{character.system === "fatal-2004-abilities"
      ? tr("FATAL: отдельный бросок 10d100 для каждой подхарактеристики. ИИ не может менять или переставлять результаты. Повторный запрос означает новые броски.", "FATAL: a separate 10d100 roll for each sub-ability. AI cannot change or swap results. Retrying means new rolls.")
      : character.system === "dnd-2024-basic" ? tr("D&D 2024: стандартный набор 15, 14, 13, 12, 10, 8 до прибавок предыстории. ИИ выбирает распределение.", "D&D 2024: standard array 15, 14, 13, 12, 10, 8 before background increases. AI chooses the allocation.")
      : character.system === "gurps4-basic" ? tr("GURPS 4e: покупка от базы 10; ST/HT — 10 очков за уровень, DX/IQ — 20. Ограничение быстрого профиля: 10–14, без снижения характеристик.", "GURPS 4e: purchase from base 10; ST/HT cost 10 points per level, DX/IQ cost 20. Quick-profile limits: 10–14, no reductions.")
      : character.system === "fuzion-basic" ? tr("Fuzion: 1 CP за уровень каждой основной характеристики. Выбран человеческий профиль с пределами 1–8.", "Fuzion: 1 CP per primary attribute level. Human profile limits are 1–8.")
      : tr("У пользовательского d100 нет заданных правил создания. Настройте лист вручную; ИИ не будет выдавать произвольное число за результат по правилам.", "Custom d100 has no specified creation rules. Configure the sheet manually; AI will not claim an arbitrary value is rules-based.")}</p>
    {["gurps4-basic", "fuzion-basic"].includes(character.system) && <label>{tr("Очки только на основные характеристики", "Points for primary attributes only")}
      <select disabled={disabled || pending} value={attributeBudget} onChange={e => (character.system === "gurps4-basic" ? setGurpsBudget : setFuzionBudget)(Number(e.target.value))}>
        {(character.system === "gurps4-basic" ? [30,40,50,60,80,100] : [20,30,40,50,60]).map(points => <option key={points} value={points}>{points}</option>)}
      </select><small>{tr("ИИ должен потратить ровно выбранную сумму. Это бюджет характеристик для этого запроса, а не полный бюджет персонажа.", "AI must spend exactly this amount. This is the attribute budget for this request, not the whole character budget.")}</small>
    </label>}
    <Button disabled={disabled || pending || custom || !role.trim()} onClick={() => void generate()}>{tr("Подобрать характеристики с AI", "Suggest attributes with AI")}</Button>
    {pending && <div role="status"><progress aria-label={tr("Подбор характеристик", "Generating attributes")} /> {repairing ? tr("ИИ исправляет ответ по замечаниям проверки · 1 попытка…", "AI is correcting validation errors · one attempt…") : tr("ИИ подбирает персонажа…", "AI is preparing your character…")} {seconds} {tr("с", "s")}
      <Button variant="secondary" onClick={() => { controller.current?.abort(); controller.current = null; setPending(false); onBusy(false); }}>{tr("Отменить", "Cancel")}</Button></div>}
    {error && <p role="alert">{error}</p>}
    {!!rolls.length && <details><summary>{tr("Броски стартового набора", "Starting pool rolls")}</summary>{rolls.map(roll => <p key={roll}>{roll}</p>)}</details>}
    {proposal && <div role="status"><p>{proposal.explanation}</p>
      {proposal.repaired && <p>{tr("Первый ответ не прошёл проверку. Исправленный вариант проверен повторно.", "The first response failed validation. The corrected version has been validated again.")}</p>}
      <dl>{proposal.character.stats.map(stat => <div key={stat.id}><dt>{stat.name}</dt><dd>{character.stats.find(s => s.id === stat.id)?.initial} → <strong>{stat.initial}</strong></dd></div>)}</dl>
      <PlayCharacterCost system={proposal.character.system} stats={proposal.character.stats} ru={ru} />
      <Button disabled={disabled} onClick={() => onApply(proposal.character)}>{tr("Применить характеристики", "Apply attributes")}</Button>
      <Button variant="secondary" disabled={disabled} onClick={() => setProposal(null)}>{tr("Оставить текущие", "Keep current attributes")}</Button>
    </div>}
  </section>;
}
