import { Button } from "@libris/ui";
import type { AppLocale } from "../lib/locale";
import { t } from "../lib/locale";
import {
  TTS_RATE_MAX,
  TTS_RATE_MIN,
  type TtsPlaybackState,
} from "../lib/tts";

interface ReaderTtsBarProps {
  locale: AppLocale;
  supported: boolean;
  state: TtsPlaybackState;
  rate: number;
  error: string | null;
  onPlay: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onDismiss: () => void;
  onRateChange: (rate: number) => void;
  onDismissError: () => void;
}

export function ReaderTtsBar({
  locale,
  supported,
  state,
  rate,
  error,
  onPlay,
  onPause,
  onResume,
  onStop,
  onDismiss,
  onRateChange,
  onDismissError,
}: ReaderTtsBarProps) {
  if (!supported) {
    return (
      <div className="reader-tts-bar reader-tts-bar--warn" role="status">
        <span>{t(locale, "ttsUnsupported")}</span>
        <button
          type="button"
          className="reader-tts-close"
          aria-label={t(locale, "ttsCloseAria")}
          title={t(locale, "ttsClose")}
          onClick={onDismiss}
        >
          ×
        </button>
      </div>
    );
  }

  const active = state === "speaking" || state === "paused";

  return (
    <div
      className={`reader-tts-bar${active ? " reader-tts-bar--active" : ""}`}
      role="group"
      aria-label={t(locale, "ttsListen")}
    >
      {state === "idle" ? (
        <Button variant="ghost" onClick={onPlay}>
          ▶ {t(locale, "ttsListen")}
        </Button>
      ) : state === "speaking" ? (
        <Button variant="ghost" onClick={onPause}>
          ⏸ {t(locale, "ttsPause")}
        </Button>
      ) : (
        <Button variant="ghost" onClick={onResume}>
          ▶ {t(locale, "ttsResume")}
        </Button>
      )}
      {active && (
        <Button variant="ghost" onClick={onStop}>
          ■ {t(locale, "ttsStop")}
        </Button>
      )}
      <label className="reader-tts-rate">
        <span>{t(locale, "ttsRate")}</span>
        <input
          type="range"
          min={TTS_RATE_MIN}
          max={TTS_RATE_MAX}
          step={0.1}
          value={rate}
          onChange={(e) => onRateChange(Number(e.target.value))}
          aria-label={t(locale, "ttsRate")}
        />
        <span className="reader-tts-rate-val">{rate.toFixed(1)}×</span>
      </label>
      <span className="reader-tts-hint">{t(locale, "ttsHint")}</span>
      {error && (
        <button type="button" className="reader-tts-error" onClick={onDismissError}>
          {error === "unsupported"
            ? t(locale, "ttsUnsupported")
            : error === "empty"
              ? t(locale, "ttsEmpty")
              : t(locale, "ttsError")}
        </button>
      )}
      <button
        type="button"
        className="reader-tts-close"
        aria-label={t(locale, "ttsCloseAria")}
        title={t(locale, "ttsClose")}
        onClick={onDismiss}
      >
        ×
      </button>
    </div>
  );
}
