import { t, type AppLocale } from "../../lib/locale";

interface SuggestedPromptsProps {
  locale: AppLocale;
  prompts: readonly string[];
  disabled?: boolean;
  onPick: (prompt: string) => void;
}

export function SuggestedPrompts({ locale, prompts, disabled, onPick }: SuggestedPromptsProps) {
  return (
    <div className="aip-suggestions" aria-label={t(locale, "suggested")}>
      <p className="aip-suggestions-label">{t(locale, "suggested")}</p>
      <div className="aip-suggestion-chips">
        {prompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            className="aip-chip"
            disabled={disabled}
            onClick={() => onPick(prompt)}
          >
            {prompt}
          </button>
        ))}
      </div>
    </div>
  );
}
