/**
 * Wave 6C — reader TTS via Web Speech API (OS / WebView voices).
 * Prefers localService voices when available; AI narrator stays later.
 */

export type TtsPlaybackState = "idle" | "speaking" | "paused";

export interface TtsChunk {
  id: string;
  text: string;
}

export interface TtsPrefs {
  /** Speech rate 0.7–1.6 (1 = default). */
  rate: number;
  voiceURI: string | null;
}

const PREFS_KEY = "libris.tts.prefs.v1";
export const TTS_RATE_MIN = 0.7;
export const TTS_RATE_MAX = 1.6;
export const TTS_RATE_DEFAULT = 1;

export function isTtsSupported(): boolean {
  return typeof window !== "undefined" && typeof window.speechSynthesis !== "undefined";
}

export function clampTtsRate(value: number): number {
  return Math.min(TTS_RATE_MAX, Math.max(TTS_RATE_MIN, +value.toFixed(2)));
}

export function loadTtsPrefs(): TtsPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { rate: TTS_RATE_DEFAULT, voiceURI: null };
    const parsed = JSON.parse(raw) as Partial<TtsPrefs>;
    return {
      rate: typeof parsed.rate === "number" ? clampTtsRate(parsed.rate) : TTS_RATE_DEFAULT,
      voiceURI: typeof parsed.voiceURI === "string" ? parsed.voiceURI : null,
    };
  } catch {
    return { rate: TTS_RATE_DEFAULT, voiceURI: null };
  }
}

export function saveTtsPrefs(patch: Partial<TtsPrefs>): TtsPrefs {
  const next = { ...loadTtsPrefs(), ...patch };
  if (patch.rate != null) next.rate = clampTtsRate(patch.rate);
  localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  return next;
}

/** Strip footnote markers / collapse whitespace for cleaner speech. */
export function sanitizeTtsText(text: string): string {
  return text
    .replace(/\[\d+\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function listTtsVoices(): SpeechSynthesisVoice[] {
  if (!isTtsSupported()) return [];
  return window.speechSynthesis.getVoices().slice();
}

/** Prefer saved URI, then local voice matching lang, then any local, then default. */
export function pickTtsVoice(
  langHint: string,
  preferredURI: string | null = loadTtsPrefs().voiceURI,
): SpeechSynthesisVoice | null {
  const voices = listTtsVoices();
  if (!voices.length) return null;
  if (preferredURI) {
    const saved = voices.find((v) => v.voiceURI === preferredURI);
    if (saved) return saved;
  }
  const lang = (langHint || "en").toLowerCase().slice(0, 2);
  const localLang = voices.filter((v) => v.localService && v.lang.toLowerCase().startsWith(lang));
  if (localLang.length) return localLang.find((v) => v.default) ?? localLang[0]!;
  const anyLang = voices.filter((v) => v.lang.toLowerCase().startsWith(lang));
  if (anyLang.length) return anyLang.find((v) => v.default) ?? anyLang[0]!;
  const local = voices.filter((v) => v.localService);
  if (local.length) return local.find((v) => v.default) ?? local[0]!;
  return voices.find((v) => v.default) ?? voices[0]!;
}

export function waitForTtsVoices(timeoutMs = 1500): Promise<SpeechSynthesisVoice[]> {
  if (!isTtsSupported()) return Promise.resolve([]);
  const existing = listTtsVoices();
  if (existing.length) return Promise.resolve(existing);
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      synth.removeEventListener("voiceschanged", onChange);
      resolve(listTtsVoices());
    };
    const onChange = () => finish();
    synth.addEventListener("voiceschanged", onChange);
    window.setTimeout(finish, timeoutMs);
  });
}

export interface ChapterTtsHandlers {
  onState: (state: TtsPlaybackState) => void;
  onChunk: (chunkId: string | null, index: number) => void;
  onError?: (message: string) => void;
  onDone?: () => void;
}

/**
 * Sequential paragraph TTS. Speaks one utterance at a time (Web Speech queue
 * quirks); cancel() stops cleanly.
 */
export class ChapterTtsSession {
  private chunks: TtsChunk[] = [];
  private index = 0;
  private state: TtsPlaybackState = "idle";
  private rate = TTS_RATE_DEFAULT;
  private langHint = "en";
  private voiceURI: string | null = null;
  private handlers: ChapterTtsHandlers;
  private generation = 0;

  constructor(handlers: ChapterTtsHandlers) {
    this.handlers = handlers;
  }

  getPlaybackState(): TtsPlaybackState {
    return this.state;
  }

  getActiveChunkId(): string | null {
    if (this.state === "idle") return null;
    return this.chunks[this.index]?.id ?? null;
  }

  async start(
    chunks: TtsChunk[],
    opts: { fromIndex?: number; rate?: number; langHint?: string; voiceURI?: string | null },
  ): Promise<void> {
    const cleaned = chunks
      .map((c) => ({ id: c.id, text: sanitizeTtsText(c.text) }))
      .filter((c) => c.text.length > 0);
    if (!cleaned.length) {
      this.handlers.onError?.("empty");
      return;
    }
    if (!isTtsSupported()) {
      this.handlers.onError?.("unsupported");
      return;
    }
    await waitForTtsVoices();
    this.stopInternal(false);
    this.chunks = cleaned;
    this.index = Math.min(Math.max(0, opts.fromIndex ?? 0), cleaned.length - 1);
    this.rate = clampTtsRate(opts.rate ?? loadTtsPrefs().rate);
    this.langHint = opts.langHint ?? "en";
    this.voiceURI = opts.voiceURI !== undefined ? opts.voiceURI : loadTtsPrefs().voiceURI;
    this.setState("speaking");
    this.speakCurrent();
  }

  pause(): void {
    if (!isTtsSupported() || this.state !== "speaking") return;
    window.speechSynthesis.pause();
    this.setState("paused");
  }

  resume(): void {
    if (!isTtsSupported() || this.state !== "paused") return;
    window.speechSynthesis.resume();
    this.setState("speaking");
  }

  stop(): void {
    this.stopInternal(true);
  }

  setRate(rate: number): void {
    this.rate = clampTtsRate(rate);
    saveTtsPrefs({ rate: this.rate });
    if (this.state !== "speaking" && this.state !== "paused") return;
    const idx = this.index;
    const resumeAfter = this.state === "speaking";
    this.stopInternal(false);
    this.index = idx;
    this.setState("speaking");
    this.speakCurrent();
    if (!resumeAfter) {
      window.speechSynthesis.pause();
      this.setState("paused");
    }
  }

  private setState(state: TtsPlaybackState): void {
    this.state = state;
    this.handlers.onState(state);
    this.handlers.onChunk(this.getActiveChunkId(), this.index);
  }

  private stopInternal(notifyIdle: boolean): void {
    this.generation += 1;
    if (isTtsSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* ignore */
      }
    }
    this.chunks = notifyIdle ? [] : this.chunks;
    if (notifyIdle) {
      this.index = 0;
      this.state = "idle";
      this.handlers.onState("idle");
      this.handlers.onChunk(null, 0);
    }
  }

  private speakCurrent(): void {
    if (!isTtsSupported()) return;
    const gen = this.generation;
    const chunk = this.chunks[this.index];
    if (!chunk) {
      this.stopInternal(true);
      this.handlers.onDone?.();
      return;
    }
    this.handlers.onChunk(chunk.id, this.index);
    const voice = pickTtsVoice(this.langHint, this.voiceURI);
    const u = new SpeechSynthesisUtterance(chunk.text);
    u.rate = this.rate;
    u.lang = voice?.lang || (this.langHint.startsWith("ru") ? "ru-RU" : "en-US");
    if (voice) u.voice = voice;
    u.onend = () => {
      if (gen !== this.generation) return;
      this.index += 1;
      if (this.index >= this.chunks.length) {
        this.stopInternal(true);
        this.handlers.onDone?.();
        return;
      }
      this.speakCurrent();
    };
    u.onerror = (ev) => {
      if (gen !== this.generation) return;
      if (ev.error === "canceled" || ev.error === "interrupted") return;
      this.handlers.onError?.(ev.error || "synthesis-failed");
      this.stopInternal(true);
    };
    // Some engines stall if cancel() left paused state.
    try {
      window.speechSynthesis.resume();
    } catch {
      /* ignore */
    }
    window.speechSynthesis.speak(u);
  }
}
