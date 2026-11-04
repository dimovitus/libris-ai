import { describePlayEquipment, type PlayScenario, type PlayState } from "@libris/core";

export const equipmentCategories = ["gear", "weapon", "armor", "consumable"] as const;
export function equipmentCategoryName(category: PlayScenario["items"][number]["category"], ru: boolean) {
  const names = { gear: ["Предмет", "Gear"], weapon: ["Оружие", "Weapon"], armor: ["Броня", "Armor"], consumable: ["Расходник", "Consumable"] };
  return category ? names[category][ru ? 0 : 1] : (ru ? "Тип не указан" : "Unspecified type");
}

export function PlayEquipment({ scenario, state, ru }: { scenario: PlayScenario; state: Pick<PlayState, "inventory" | "stats">; ru: boolean }) {
  const load = describePlayEquipment(scenario, state);
  const number = (value: number) => value.toLocaleString(ru ? "ru" : "en", { maximumFractionDigits: 3 });
  return <section aria-label={ru ? "Вес снаряжения" : "Equipment weight"}>
    <p>{ru ? "Известный вес" : "Known weight"}: {number(load.knownWeightLb)} lb</p>
    {load.unknownItemIds.length > 0 && <p>{ru ? "Вес указан не для всех предметов; итог неполный." : "Some items have no weight; the total is incomplete."}</p>}
    {load.gurps && <>
      <p>Basic Lift: {number(load.gurps.basicLiftLb)} lb · Basic Speed: {number(load.gurps.basicSpeed)}</p>
      <p>Basic Move: {load.gurps.basicMove} · {ru ? "Базовое уклонение" : "Base Dodge"}: {load.gurps.basicDodge}</p>
      {load.gurps.level !== undefined && <p>{ru ? "Нагрузка" : "Encumbrance"}: {load.gurps.level}/4 · Move: {load.gurps.move} {ru ? "ярд/с" : "yd/s"} · Dodge: {load.gurps.dodge}</p>}
      {load.gurps.aboveTable && <strong role="status">{ru ? "Вес превышает 10 × Basic Lift. Обычная таблица нагрузки неприменима." : "Weight exceeds 10 × Basic Lift. Outside the normal encumbrance table."}</strong>}
      <p>{ru ? "Стоимость поправок Speed/Move" : "Speed/Move adjustment cost"}: {load.gurps.secondaryPointCost} {ru ? "очков" : "points"}</p>
      <small>{ru ? "Учтены настроенные поправки Speed/Move. Преимущества, травмы и усталость пока не учтены. При неизвестном весе итоговые Move и Dodge не определяются. Проверки навыков автоматически не штрафуются." : "Includes configured Speed/Move adjustments. Advantages, injury and fatigue are not included. Unknown weight prevents final Move/Dodge calculation. Skill checks are not automatically penalized."}</small>
    </>}
    {load.capacityLb !== undefined && <>
      <p>{ru ? "Переноска" : "Carry"}: {number(load.capacityLb)} lb · {ru ? "Тянуть / поднимать / толкать" : "Drag / lift / push"}: {number(load.pushDragLiftLb!)} lb</p>
      {load.overloaded && <strong role="status">{ru ? "Превышен предел переносимого веса." : "Carrying capacity exceeded."}</strong>}
      <small>{ru ? "Базовые пределы D&D по размеру и STR. Особые черты и магия не учтены; действия автоматически не блокируются." : "Base D&D size/STR limits. Special traits and magic are not included; actions are not automatically blocked."}</small>
    </>}
  </section>;
}
