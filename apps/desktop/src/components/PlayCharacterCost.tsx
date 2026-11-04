import { playCharacterAttributeCost, type PlaySystemId } from "@libris/core";

export function PlayCharacterCost({ system, stats, ru }: {
  system: PlaySystemId; stats: { id: string; initial: number }[]; ru: boolean;
}) {
  if (!["dnd-2024-basic", "gurps4-basic", "fuzion-basic"].includes(system)) return null;
  let cost;
  try { cost = playCharacterAttributeCost(system, stats); } catch { return null; }
  const tr = (a: string, b: string) => ru ? a : b;
  return <section aria-label={tr("Стоимость характеристик", "Attribute costs")}>
    <h4>{tr("Стоимость характеристик", "Attribute costs")}</h4>
    {cost ? <><p>{cost.rows.map(row => `${row.id}: ${row.points}`).join(" · ")}</p>
      <p><strong>{tr("Итого", "Total")}: {cost.total}</strong>{system === "dnd-2024-basic" ? " / 27" : ""} {tr("очков", "points")}</p></>
      : <p>{tr("Расчёт покупки очков неприменим: есть значения вне 8–15. Это не означает, что персонаж недопустим.", "Point-buy calculation does not apply: some scores are outside 8–15. This does not mean the character is invalid.")}</p>}
    <p className="play-muted">{system === "dnd-2024-basic"
      ? tr("Сравнение с покупкой базовых характеристик за 27 очков. Для бросков, прибавок предыстории и развития этот расчёт не проверяет законность листа.", "Comparison with 27-point base ability purchase. This does not validate rolled scores, background increases or advancement.")
      : system === "gurps4-basic"
        ? tr("Только ST, DX, IQ и HT относительно 10. Вторичные параметры, навыки, преимущества и недостатки не включены. Отрицательная стоимость не заменяет проверку лимита недостатков.", "Only ST, DX, IQ and HT relative to 10. Secondary attributes, skills, advantages and disadvantages are excluded. Negative cost does not validate disadvantage limits.")
        : tr("Только основные характеристики: 1 CP за уровень. Бюджет и пределы задаёт ведущий; навыки и производные параметры сюда не входят.", "Primary characteristics only: 1 CP per level. The GM sets budgets and limits; skills and derived attributes are excluded.")}</p>
  </section>;
}
