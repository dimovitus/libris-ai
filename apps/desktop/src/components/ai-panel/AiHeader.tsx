import { IconButton } from "@libris/ui";
import type { SpoilerMode } from "@libris/core";
import { t, type AppLocale } from "../../lib/locale";
import { IconClose, IconMinimize, IconSpark } from "../shellIcons";
import { SpoilerControl } from "./SpoilerControl";

interface AiHeaderProps {
  locale: AppLocale;
  bookTitle: string;
  chapterIndex: number;
  percent: number;
  spoilerMode: SpoilerMode;
  onSpoilerChange: (mode: SpoilerMode) => void;
  onMinimize?: () => void;
  onClose: () => void;
}

export function AiHeader({
  locale,
  bookTitle,
  chapterIndex,
  percent,
  spoilerMode,
  onSpoilerChange,
  onMinimize,
  onClose,
}: AiHeaderProps) {
  return (
    <header className="aip-header">
      <div className="aip-header-top">
        <p className="aip-kicker">
          <span className="aip-mark" aria-hidden>
            <IconSpark size={12} />
          </span>
          {t(locale, "bookAi")}
        </p>
        <div className="aip-header-actions">
          {onMinimize && (
            <IconButton
              title={t(locale, "minimize")}
              aria-label={t(locale, "minimize")}
              onClick={onMinimize}
            >
              <IconMinimize />
            </IconButton>
          )}
          <IconButton aria-label={t(locale, "closeAi")} onClick={onClose}>
            <IconClose />
          </IconButton>
        </div>
      </div>
      <h2 className="aip-book-title">{bookTitle}</h2>
      <div className="aip-header-meta">
        <span>
          {t(locale, "chapter")} {chapterIndex + 1} · {Math.round(percent)}%
        </span>
        <SpoilerControl locale={locale} value={spoilerMode} onChange={onSpoilerChange} />
      </div>
    </header>
  );
}
