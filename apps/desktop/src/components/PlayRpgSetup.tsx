import { useState } from "react";
import { PlayCharacterCost } from "./PlayCharacterCost";
import { PlayEquipment, equipmentCategories, equipmentCategoryName } from "./PlayEquipment";
import { PLAY_SYSTEMS, validatePlayMechanics, describeScenarioCheck, describePlayCheck, checkFormula, systemStats, rollPlayDice, fatalModifier, fatalCoreAbilities, fatalGeneratedScore, type PlaySystemId, type PlayScenario, type PlayState, type PlayAction } from "@libris/core";
import type { PlayAdaptationInput } from "@libris/ai";
import { Button } from "@libris/ui";

type Character = PlayAdaptationInput["character"];
export function PlayCheckPreview({ system, stat, difficulty, name, ru, scenario, state, actionCheck }: {
  system?: PlaySystemId; stat: number; difficulty: number; name: string; ru: boolean;
  scenario?: PlayScenario; state?: Pick<PlayState, "stats">; actionCheck?: NonNullable<PlayAction["check"]>;
}) {
  const check = scenario && state && actionCheck ? describeScenarioCheck(scenario, state, actionCheck) : { ...describePlayCheck(system, stat, difficulty), skillName: undefined };
  const percent = (check.probability * 100).toLocaleString(ru ? "ru" : "en", { maximumFractionDigits: 2 });
  const modifier = check.modifier === 0 ? "" : ` ${check.modifier < 0 ? "−" : "+"} ${Math.abs(check.modifier)}`;
  return <small className="play-check-preview">
    <span>{check.skillName ?? `${name}: ${stat}`} · {check.dice}{modifier} {check.comparison} {check.target}</span>
    <span>{ru ? "Шанс успеха" : "Success chance"}: {percent}% · {check.successfulCombinations}/{check.totalCombinations}</span>
    {check.successfulCombinations === 0 && <strong>{ru ? "Эта проверка всегда заканчивается неудачей." : "This check always fails."}</strong>}
    {check.successfulCombinations === check.totalCombinations && <strong>{ru ? "Успех гарантирован." : "Success is guaranteed."}</strong>}
  </small>;
}

export function characterHasErrors(value: Character): boolean {
  if (value?.mechanics) {
    try { validatePlayMechanics({ rpgSystem: value.system, mechanics: value.mechanics, stats: value.stats, scenes: [] } as unknown as PlayScenario); }
    catch { return true; }
  }
  return Boolean(value && (value.stats.some(stat => !Number.isInteger(stat.initial) || stat.initial < stat.min || stat.initial > stat.max) ||
    value.items.some(item => !item.name.trim() || !Number.isInteger(item.initialCount) || item.initialCount < 0 || item.initialCount > 999 || (item.weightLb !== undefined && (!Number.isFinite(item.weightLb) || item.weightLb < 0 || item.weightLb > 1_000_000)))));
}
export function PlayRpgSetup({ value, onChange, disabled, ru }: { value: Character; onChange: (value: Character) => void; disabled: boolean; ru: boolean }) {
  const [generationLog, setGenerationLog] = useState<string[]>([]);
  const tr = (a: string, b: string) => ru ? a : b;
  return <fieldset className="play-rpg" disabled={disabled}>
    <legend>{tr("RPG-система и персонаж", "RPG system and character")}</legend>
    <label htmlFor="play-system">{tr("Система", "System")}</label>
    <select id="play-system" value={value?.system ?? ""} onChange={e => {
      const system = e.target.value as PlaySystemId;
      setGenerationLog([]);
      onChange(system ? { system, stats: systemStats(system), items: [], mechanics: { version: "2", skills: [], ...(system === "dnd-2024-basic" ? { level: 1 } : {}), ...(system === "fuzion-basic" ? { dice: "d10" } : {}) } } : undefined);
    }}><option value="">Libris · {tr("интерактивная проза", "interactive fiction")}</option>
      {Object.entries(PLAY_SYSTEMS).filter(([id]) => id !== "fatal-custom").map(([id, p]) => <option key={id} value={id}>{p.name}</option>)}
    </select>
    {value && <>
      <p>{value.mechanics ? tr("Расширенные проверки v2: навыки, ситуационные поправки и правила выбранной системы.", "Extended checks v2: skills, situational modifiers and system rules.") : checkFormula(value.system)}</p>
      {characterHasErrors(value) && <p role="alert" className="play-error">{tr("Проверьте лист: характеристики должны быть целыми числами в указанных пределах; навыкам нужны корректные параметры; каждому предмету — название и количество от 0 до 999.", "Check the sheet: abilities must be whole numbers within their bounds; skills need valid parameters; every item needs a name and a quantity from 0 to 999.")}</p>}
      {value.system === "fatal-2004-abilities" && <>
        <p>{tr("FATAL, PDF 2004, стр. 68–95: 20 подхарактеристик; пять основных — среднее группы с отсечением дроби. Расовые, возрастные и прочие внешние поправки не применяются автоматически.", "FATAL, 2004 PDF, pp. 68–95: 20 sub-abilities; five core abilities are truncated group averages. External race, age and other adjustments are not automated.")}</p>
        <Button variant="secondary" onClick={() => {
          let seed = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
          const log: string[] = [];
          const stats = value.stats.map(stat => {
            const rolled = rollPlayDice(seed, 10, 100); seed = rolled.randomState;
            const initial = fatalGeneratedScore(rolled.dice);
            log.push(`${stat.name}: [${rolled.dice.join(", ")}] → trunc(${rolled.total}/5 − 1) = ${initial}`);
            return { ...stat, initial };
          });
          onChange({ ...value, stats }); setGenerationLog(log);
        }}>{tr("Бросить характеристики · 20 × 10d100", "Roll abilities · 20 × 10d100")}</Button>
        {value.stats.every(stat => Number.isInteger(stat.initial) && stat.initial >= 1 && stat.initial <= 300) && <p>{fatalCoreAbilities(value.stats.map(stat => ({id:stat.id,value:stat.initial}))).map(stat => `${stat.name}: ${stat.value}`).join(" · ")}</p>}
        {!!generationLog.length && <details><summary>{tr("Броски создания персонажа", "Character creation rolls")}</summary>{generationLog.map(line => <p key={line}>{line}</p>)}</details>}
      </>}
      <small>{tr("Проверки характеристик и настроенных навыков. Бой, классы, магия и развитие пока не автоматизированы. Смена системы сбрасывает лист и стартовое снаряжение.", "Ability checks and configured skills. Combat, classes, magic and advancement are not automated yet. Changing systems resets the sheet and starting equipment.")}</small>
      <div className="play-stat-grid">{value.stats.map((stat, index) => <label key={stat.id}>{stat.name}
        <small>{stat.min}–{stat.max}{value.system === "dnd-2024-basic" && Number.isInteger(stat.initial) ? ` · ${tr("Мод.", "Mod.")} ${Math.floor((stat.initial - 10) / 2) >= 0 ? "+" : ""}${Math.floor((stat.initial - 10) / 2)}` : ""}</small>
        {value.system === "fatal-2004-abilities" && Number.isInteger(stat.initial) && stat.initial >= 1 && stat.initial <= 300 && <small>SM: {fatalModifier(stat.initial)}</small>}
        <input type="number" min={stat.min} max={stat.max} step={1} value={stat.initial} onChange={e => onChange({ ...value, stats: value.stats.map((entry, i) => i === index ? { ...entry, initial: e.target.valueAsNumber } : entry) })} />
      </label>)}</div>
      <PlayCharacterCost system={value.system} stats={value.stats} ru={ru} />
      {value.mechanics && <section aria-label={tr("Навыки и правила", "Skills and rules")}>
        <h3>{tr("Навыки и правила", "Skills and rules")}</h3>
        {value.system === "gurps4-basic" && <fieldset><legend>{tr("Вторичные параметры GURPS", "GURPS secondary attributes")}</legend>
          <p>{tr("Поправки к базовым значениям из DX и HT. Basic Speed: 5 очков за 0,25; Basic Move: 5 очков за 1. Бюджет и разрешения ведущего проверяются вручную.", "Adjustments to DX/HT-derived values. Basic Speed: 5 points per 0.25; Basic Move: 5 points per 1. Budget and GM permissions are checked manually.")}</p>
          {(["speedAdjustment", "moveAdjustment"] as const).map(key => <label key={key}>{key === "speedAdjustment" ? tr("Поправка Basic Speed", "Basic Speed adjustment") : tr("Поправка Basic Move", "Basic Move adjustment")}<input type="number" step={key === "speedAdjustment" ? 0.25 : 1} min={key === "speedAdjustment" ? -20 : -100} max={key === "speedAdjustment" ? 20 : 100} value={value.mechanics!.gurpsSecondary?.[key] ?? 0} onChange={e => onChange({ ...value, mechanics: { ...value.mechanics!, gurpsSecondary: { speedAdjustment: 0, moveAdjustment: 0, ...value.mechanics!.gurpsSecondary, [key]: e.target.valueAsNumber } } })} /></label>)}
        </fieldset>}
        {value.system === "dnd-2024-basic" && <label>{tr("Уровень персонажа", "Character level")}<input type="number" min={1} max={20} value={value.mechanics.level} onChange={e => onChange({ ...value, mechanics: { ...value.mechanics!, level: e.target.valueAsNumber } })} /></label>}
        {value.system === "fuzion-basic" && <label>{tr("Кубики Fuzion", "Fuzion dice")}<select value={value.mechanics.dice ?? "d10"} onChange={e => onChange({ ...value, mechanics: { ...value.mechanics!, dice: e.target.value as "d10" | "3d6" } })}><option value="d10">d10 · Interlock</option><option value="3d6">3d6 · HERO</option></select></label>}
        <p>{value.system === "dnd-2024-basic" ? tr("Навык: 0 — без владения, 1 — владение, 2 — экспертиза. Бонус владения зависит от уровня. Класс и право на экспертизу задаются вручную.", "Skill: 0 untrained, 1 proficient, 2 expertise. Proficiency scales with level. Class eligibility is configured manually.")
          : value.system === "gurps4-basic" ? tr("Введите итоговый базовый уровень навыка из листа, до ситуационных поправок. Стоимость очков и значения по умолчанию не рассчитываются.", "Enter the sheet's final base skill level before situational modifiers. Point costs and defaults are not calculated.")
          : value.system === "fatal-2004-abilities" ? tr("Выберите подхарактеристики навыка, вложенные очки и текущий штраф обучения. SM усредняются с отсечением дроби; распределение очков по возрасту и профессии — вручную.", "Choose the skill attributes, invested points and current learning penalty. SMs are averaged and truncated; age and occupation point allocation is manual.")
          : value.system === "fuzion-basic" ? tr("Уровень навыка 0–10 добавляется к выбранной характеристике. На крайних бросках применяются дополнительные кубики Fuzion 5.01.", "Skill rating 0–10 adds to the chosen attribute. Extreme rolls use Fuzion 5.01 extra dice.")
          : tr("Значение навыка задаёт базовый процент успеха пользовательской системы.", "Skill rating sets the custom system's base success percentage.")}</p>
        {value.mechanics.skills.map((skill, index) => {
          const update = (patch: Partial<typeof skill>) => onChange({ ...value, mechanics: { ...value.mechanics!, skills: value.mechanics!.skills.map((entry, i) => i === index ? { ...entry, ...patch } : entry) } });
          const max = value.system === "dnd-2024-basic" ? 2 : value.system === "fuzion-basic" ? 10 : value.system === "gurps4-basic" ? 99 : value.system === "fatal-2004-abilities" ? 999 : 100;
          return <fieldset key={skill.id} className="play-rpg"><legend>{tr("Навык", "Skill")} {index + 1}</legend>
            <label>{tr("Название навыка", "Skill name")}<input maxLength={100} value={skill.name} onChange={e => update({name: e.target.value})} /></label>
            {value.system === "fatal-2004-abilities" ? <div className="play-stat-grid">{value.stats.map(stat => <label className="play-check" key={stat.id}><input type="checkbox" checked={skill.statIds.includes(stat.id)} onChange={e => update({statIds: e.target.checked ? [...skill.statIds, stat.id] : skill.statIds.filter(id => id !== stat.id)})} />{stat.name}</label>)}</div>
              : <label>{tr("Обычная характеристика", "Usual attribute")}<select value={skill.statIds[0]} onChange={e => update({statIds: [e.target.value]})}>{value.stats.map(stat => <option key={stat.id} value={stat.id}>{stat.name}</option>)}</select></label>}
            <label>{value.system === "fatal-2004-abilities" ? tr("Вложенные очки", "Invested points") : tr("Уровень навыка", "Skill rating")}<input type="number" min={0} max={max} step={1} value={skill.rating} onChange={e => update({rating: e.target.valueAsNumber})} /></label>
            {value.system === "fatal-2004-abilities" && <label>{tr("LC при создании (не применяется при 5+ SP)", "Creation LC (ignored at 5+ SP)")}<input type="number" min={0} max={999} value={skill.learningPenalty ?? 0} onChange={e => update({learningPenalty: e.target.valueAsNumber})} /></label>}
            <Button variant="secondary" onClick={() => onChange({ ...value, mechanics: { ...value.mechanics!, skills: value.mechanics!.skills.filter((_, i) => i !== index) } })}>{tr("Убрать навык", "Remove skill")}</Button>
          </fieldset>;
        })}
        <Button variant="secondary" disabled={value.mechanics.skills.length >= 50} onClick={() => onChange({ ...value, mechanics: { ...value.mechanics!, skills: [...value.mechanics!.skills, { id: `skill-${crypto.randomUUID()}`, name: tr("Новый навык", "New skill"), statIds: [value.stats[0].id], rating: value.system === "gurps4-basic" ? 10 : 0 }] } })}>{tr("Добавить навык", "Add skill")}</Button>
      </section>}
      <h3>{tr("Стартовый инвентарь", "Starting inventory")}</h3>
      {value.system === "dnd-2024-basic" && value.mechanics && <label>{tr("Размер существа", "Creature size")}<select value={value.mechanics.size ?? ""} onChange={e => onChange({ ...value, mechanics: { ...value.mechanics!, size: (e.target.value || undefined) as NonNullable<typeof value.mechanics>["size"] } })}><option value="">{tr("Не указан", "Not specified")}</option>{["tiny", "small", "medium", "large", "huge", "gargantuan"].map((size, i) => <option key={size} value={size}>{ru ? ["Крошечный", "Маленький", "Средний", "Большой", "Огромный", "Громадный"][i] : size}</option>)}</select></label>}
      <small>{tr("Вес одной единицы в фунтах (lb). Пустое поле — вес неизвестен. Броня и штрафы пока не автоматизированы.", "Unit weight in pounds (lb). Blank means unknown. Armor and penalties are not automated yet.")}</small>
      {value.items.map((item, index) => <div className="play-item-row" key={item.id}>
        <select aria-label={tr(`Тип предмета ${index + 1}`, `Item type ${index + 1}`)} value={item.category ?? ""} onChange={e => onChange({ ...value, items: value.items.map((entry, i) => i === index ? { ...entry, category: (e.target.value || undefined) as typeof item.category } : entry) })}><option value="">{equipmentCategoryName(undefined, ru)}</option>{equipmentCategories.map(category => <option key={category} value={category}>{equipmentCategoryName(category, ru)}</option>)}</select>
        <input aria-label={tr(`Предмет ${index + 1}`, `Item ${index + 1}`)} maxLength={100} value={item.name} onChange={e => onChange({ ...value, items: value.items.map((entry, i) => i === index ? { ...entry, name: e.target.value } : entry) })} />
        <input type="number" aria-label={tr(`Количество ${index + 1}`, `Quantity ${index + 1}`)} min={0} max={999} step={1} value={item.initialCount} onChange={e => onChange({ ...value, items: value.items.map((entry, i) => i === index ? { ...entry, initialCount: e.target.valueAsNumber } : entry) })} />
        <input type="number" aria-label={tr(`Вес единицы ${index + 1}, lb`, `Unit weight ${index + 1}, lb`)} placeholder="lb" min={0} max={1000000} step="any" value={item.weightLb ?? ""} onChange={e => onChange({ ...value, items: value.items.map((entry, i) => i === index ? { ...entry, weightLb: e.target.value === "" ? undefined : e.target.valueAsNumber } : entry) })} />
        <Button variant="secondary" onClick={() => onChange({ ...value, items: value.items.filter((_, i) => i !== index) })}>{tr("Убрать", "Remove")}</Button>
      </div>)}
      <Button variant="secondary" disabled={disabled || value.items.length >= 20} onClick={() => onChange({ ...value, items: [...value.items, { id: `gear-${crypto.randomUUID()}`, name: tr("Новый предмет", "New item"), initialCount: 1 }] })}>{tr("Добавить предмет", "Add item")}</Button>
      {!characterHasErrors(value) && <PlayEquipment scenario={{ rpgSystem: value.system, mechanics: value.mechanics, items: value.items } as PlayScenario} state={{ stats: value.stats.map(s => ({ ...s, value: s.initial })), inventory: value.items.map(i => ({ id: i.id, count: i.initialCount })) }} ru={ru} />}
    </>}
  </fieldset>;
}

export function PlayDicePanel({ ru, system }: { ru: boolean; system?: PlaySystemId }) {
  const [count, setCount] = useState<number>(system ? PLAY_SYSTEMS[system].count : 1);
  const [sides, setSides] = useState<number>(system ? PLAY_SYSTEMS[system].sides : 20);
  const [results, setResults] = useState<string[]>([]);
  return <section className="play-rpg"><h3>{ru ? "Кубики" : "Dice"}</h3>
    <p>{ru ? "Свободный бросок: не меняет ход и не сохраняется. Проверки действий бросаются и сохраняются автоматически." : "Free roll: does not change a turn and is not saved. Action checks roll and save automatically."}</p>
    <div className="play-item-row"><input aria-label={ru ? "Число кубиков" : "Dice count"} type="number" min={1} max={20} value={count} onChange={e => setCount(e.target.valueAsNumber)} />
      <select aria-label={ru ? "Грани" : "Sides"} value={sides} onChange={e => setSides(Number(e.target.value))}>{[4,6,8,10,12,20,100].map(n => <option key={n} value={n}>d{n}</option>)}</select>
      <Button disabled={!Number.isInteger(count) || count < 1 || count > 20} onClick={() => {
        const result = rollPlayDice(crypto.getRandomValues(new Uint32Array(1))[0] || 1, count, sides);
        setResults(rows => [`${count}d${sides}: [${result.dice.join(", ")}] = ${result.total}`, ...rows].slice(0, 5));
      }}>{ru ? "Бросить" : "Roll"}</Button></div>
    <div role="status">{results.map((result, i) => <p key={i}>{result}</p>)}</div>
  </section>;
}
