import { Button } from "@libris/ui";
import type { AppLocale } from "../lib/locale";
import { t } from "../lib/locale";
import {
  AUTO_SCROLL_SPEED_MAX,
  AUTO_SCROLL_SPEED_MIN,
  autoScrollSpeedLabel,
  type AutoScrollState,
} from "../lib/autoScroll";

interface ReaderAutoScrollBarProps {
  locale: AppLocale;
  state: AutoScrollState;
  speedPxPerSec: number;
  /** When false (Book mode), Start switches flow; controls stay clickable. */
  scrollMode: boolean;
  reducedMotion: boolean;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onSpeedChange: (speedPxPerSec: number) => void;
  onFaster: () => void;
  onSlower: () => void;
}

export function ReaderAutoScrollBar({
  locale,
  state,
  speedPxPerSec,
  scrollMode,
  reducedMotion,
  onStart,
  onPause,
  onResume,
  onStop,
  onSpeedChange,
  onFaster,
  onSlower,
}: ReaderAutoScrollBarProps) {
  const active = state === "running" || state === "paused";

  return (
    <div
      className={`reader-autoscroll-bar${active ? " reader-autoscroll-bar--active" : ""}`}
      role="group"
      aria-label={t(locale, "autoScroll")}
    >
      {reducedMotion ? (
        <span className="reader-autoscroll-hint">{t(locale, "autoScrollReducedMotion")}</span>
      ) : state === "idle" ? (
        <Button variant="ghost" onClick={onStart}>
          ▶ {t(locale, "autoScrollStart")}
        </Button>
      ) : state === "running" ? (
        <Button variant="ghost" onClick={onPause}>
          ⏸ {t(locale, "autoScrollPause")}
        </Button>
      ) : (
        <Button variant="ghost" onClick={onResume}>
          ▶ {t(locale, "autoScrollResume")}
        </Button>
      )}
      {active && !reducedMotion && (
        <Button variant="ghost" onClick={onStop}>
          ■ {t(locale, "autoScrollStop")}
        </Button>
      )}
      {!reducedMotion && (
        <>
          <div className="reader-autoscroll-speed" role="group" aria-label={t(locale, "autoScrollSpeed")}>
            <Button
              variant="ghost"
              aria-label={t(locale, "autoScrollSlower")}
              disabled={speedPxPerSec <= AUTO_SCROLL_SPEED_MIN}
              onClick={onSlower}
            >
              −
            </Button>
            <label className="reader-autoscroll-rate">
              <span className="reader-autoscroll-rate-label">{t(locale, "autoScrollSpeed")}</span>
              <input
                type="range"
                min={AUTO_SCROLL_SPEED_MIN}
                max={AUTO_SCROLL_SPEED_MAX}
                step={4}
                value={speedPxPerSec}
                onChange={(e) => onSpeedChange(Number(e.target.value))}
                aria-label={t(locale, "autoScrollSpeed")}
              />
              <span className="reader-autoscroll-rate-val">{autoScrollSpeedLabel(speedPxPerSec)}</span>
            </label>
            <Button
              variant="ghost"
              aria-label={t(locale, "autoScrollFaster")}
              disabled={speedPxPerSec >= AUTO_SCROLL_SPEED_MAX}
              onClick={onFaster}
            >
              +
            </Button>
          </div>
          <span className="reader-autoscroll-hint">
            {scrollMode ? t(locale, "autoScrollHint") : t(locale, "autoScrollBookHint")}
          </span>
        </>
      )}
    </div>
  );
}
