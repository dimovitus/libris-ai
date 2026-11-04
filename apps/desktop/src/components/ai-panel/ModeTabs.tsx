import type { AiActionKind } from "@libris/ai";
import { t, type AppLocale } from "../../lib/locale";

const TAB_IDS: AiActionKind[] = ["ask", "explain", "translate", "summarize"];

interface ModeTabsProps {
  locale: AppLocale;
  value: AiActionKind;
  onChange: (tab: AiActionKind) => void;
}

export function ModeTabs({ locale, value, onChange }: ModeTabsProps) {
  const label = (id: AiActionKind) => {
    if (id === "ask") return t(locale, "ask");
    if (id === "explain") return t(locale, "explain");
    if (id === "translate") return t(locale, "translate");
    return t(locale, "summarize");
  };

  return (
    <div className="aip-tabs" role="tablist" aria-label={t(locale, "bookAi")}>
      {TAB_IDS.map((id) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={value === id}
          className={value === id ? "active" : ""}
          onClick={() => onChange(id)}
        >
          {label(id)}
        </button>
      ))}
    </div>
  );
}
