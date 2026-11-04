import type { SpoilerMode } from "@libris/core";
import { t, type AppLocale } from "../../lib/locale";
import { IconSpoiler } from "../shellIcons";

interface SpoilerControlProps {
  locale: AppLocale;
  value: SpoilerMode;
  onChange: (mode: SpoilerMode) => void;
}

const OPTS: Array<{
  id: SpoilerMode;
  label: "spoilerSafe" | "spoilerCurrent" | "spoilerFull";
  hint: "spoilerSafeHint" | "spoilerCurrentHint" | "spoilerFullHint";
}> = [
  { id: "safe", label: "spoilerSafe", hint: "spoilerSafeHint" },
  { id: "chapter", label: "spoilerCurrent", hint: "spoilerCurrentHint" },
  { id: "book", label: "spoilerFull", hint: "spoilerFullHint" },
];

export function SpoilerControl({ locale, value, onChange }: SpoilerControlProps) {
  return (
    <div className="aip-spoiler" role="radiogroup" aria-label={t(locale, "spoilerAria")}>
      <span className="aip-spoiler-icon" aria-hidden title={t(locale, "spoilerAria")}>
        <IconSpoiler />
      </span>
      {OPTS.map((m) => (
        <button
          key={m.id}
          type="button"
          role="radio"
          aria-checked={value === m.id}
          className={value === m.id ? "active" : ""}
          title={t(locale, m.hint)}
          onClick={() => onChange(m.id)}
        >
          {t(locale, m.label)}
        </button>
      ))}
    </div>
  );
}
