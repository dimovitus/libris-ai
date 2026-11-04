import type { SpoilerMode } from "@libris/core";

export type { SpoilerMode };

export type TranslateMode = "literal" | "natural" | "literary" | "simple";

export type SummarizeLevel =
  | "sentence"
  | "paragraph"
  | "scene"
  | "chapter"
  | "part"
  | "book";

export type SummarizeStyle =
  | "tldr"
  | "bullets"
  | "detailed"
  | "plot"
  | "character"
  | "themes";

export type AiActionKind = "ask" | "explain" | "translate" | "summarize";

export type AiAction =
  | { kind: "ask"; question: string }
  | { kind: "explain" }
  | {
      kind: "translate";
      mode: TranslateMode;
      explain?: boolean;
      targetLanguage?: string;
    }
  | {
      kind: "summarize";
      level: SummarizeLevel;
      style: SummarizeStyle;
      noSpoilers?: boolean;
    };

export interface AiMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AiChatRequest {
  signal?: AbortSignal;
  messages?: AiMessage[];
  /** Prior user/assistant turns for multi-turn book talk. */
  history?: AiMessage[];
  action?: AiAction;
  context: import("@libris/core").ReadingContext;
  /**
   * Optional override for the system message (e.g. book-detail blurb generation).
   * When omitted, providers use the reading-companion system prompt.
   */
  systemPrompt?: string;
}

export interface AiChatResponse {
  content: string;
  provider: string;
  mocked?: boolean;
  remainingToday?: number;
}

export interface AiProvider {
  readonly id: string;
  readonly label: string;
  chat(request: AiChatRequest): Promise<AiChatResponse>;
}

/** Which backend to use. */
export type AiProviderKind =
  | "mock"
  | "openai"
  | "openai-compatible"
  | "ollama"
  | "lmstudio"
  | "gemini"
  | "anthropic"
  | "openrouter"
  | "groq";

export interface AiSettings {
  provider: AiProviderKind;
  /** OpenAI-compatible base, e.g. http://127.0.0.1:1234/v1 */
  baseUrl?: string;
  apiKey?: string;
  /** Binds the credential to its provider and HTTP origin, never to another preset. */
  credentialScope?: string;
  model?: string;
}

/** @deprecated use AiSettings — kept for localStorage migration */
export type OpenAiCompatibleConfig = {
  baseUrl: string;
  apiKey?: string;
  model?: string;
  provider?: AiProviderKind;
};

export const TRANSLATE_MODES: Array<{ id: TranslateMode; label: string; hint: string }> = [
  { id: "literal", label: "Literal", hint: "Word-faithful" },
  { id: "natural", label: "Natural", hint: "Fluent reading" },
  { id: "literary", label: "Literary", hint: "Tone & voice" },
  { id: "simple", label: "Simple", hint: "Easy language" },
];

export const SUMMARIZE_LEVELS: Array<{ id: SummarizeLevel; label: string }> = [
  { id: "sentence", label: "Sentence" },
  { id: "paragraph", label: "Paragraph" },
  { id: "scene", label: "Scene" },
  { id: "chapter", label: "Chapter" },
  { id: "part", label: "Part" },
  { id: "book", label: "Book so far" },
];

export const SUMMARIZE_STYLES: Array<{ id: SummarizeStyle; label: string }> = [
  { id: "tldr", label: "TL;DR" },
  { id: "bullets", label: "5 bullets" },
  { id: "detailed", label: "Detailed" },
  { id: "plot", label: "Plot" },
  { id: "character", label: "Characters" },
  { id: "themes", label: "Themes" },
];

export const SPOILER_MODES: Array<{ id: SpoilerMode; label: string; hint: string }> = [
  { id: "safe", label: "Safe", hint: "No future plot" },
  { id: "chapter", label: "Current", hint: "This chapter OK" },
  { id: "book", label: "Full", hint: "Full book OK" },
];

export const AI_SETTINGS_KEY = "libris.ai.settings";

/** @deprecated Use PLAN_LIMITS.free.cloudAiDaily via entitlements. Kept for imports. */
export const CLOUD_DAILY_SOFT_LIMIT = 40;

/** @deprecated Use PLAN_LIMITS.creator.visualCloudDaily via entitlements. */
export const VISUAL_CLOUD_DAILY_SOFT_LIMIT = 40;

export interface AiProviderPreset {
  id: AiProviderKind;
  label: string;
  hint: string;
  settings: AiSettings;
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: "lmstudio",
    label: "LM Studio",
    hint: "Local server :1234",
    settings: {
      provider: "lmstudio",
      baseUrl: "http://127.0.0.1:1234/v1",
      apiKey: "lm-studio",
      model: "",
    },
  },
  {
    id: "ollama",
    label: "Ollama",
    hint: "Local :11434",
    settings: {
      provider: "ollama",
      baseUrl: "http://127.0.0.1:11434/v1",
      apiKey: "ollama",
      model: "llama3.2",
    },
  },
  {
    id: "openai",
    label: "OpenAI",
    hint: "api.openai.com",
    settings: {
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      apiKey: "",
      model: "gpt-4o-mini",
    },
  },
  {
    id: "gemini",
    label: "Gemini",
    hint: "Google AI Studio key",
    settings: {
      provider: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
      apiKey: "",
      model: "gemini-2.0-flash",
    },
  },
  {
    id: "anthropic",
    label: "Claude",
    hint: "Anthropic API",
    settings: {
      provider: "anthropic",
      baseUrl: "https://api.anthropic.com",
      apiKey: "",
      model: "claude-sonnet-4-20250514",
    },
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    hint: "Many models, one key",
    settings: {
      provider: "openrouter",
      baseUrl: "https://openrouter.ai/api/v1",
      apiKey: "",
      model: "openai/gpt-4o-mini",
    },
  },
  {
    id: "groq",
    label: "Groq",
    hint: "Fast cloud",
    settings: {
      provider: "groq",
      baseUrl: "https://api.groq.com/openai/v1",
      apiKey: "",
      model: "llama-3.3-70b-versatile",
    },
  },
  {
    id: "openai-compatible",
    label: "Custom",
    hint: "Any OpenAI-compatible URL",
    settings: {
      provider: "openai-compatible",
      baseUrl: "",
      apiKey: "",
      model: "",
    },
  },
  {
    id: "mock",
    label: "Mock",
    hint: "Offline demo",
    settings: {
      provider: "mock",
      baseUrl: "",
      apiKey: "",
      model: "",
    },
  },
];

/** @deprecated */
export const OLLAMA_PRESET: OpenAiCompatibleConfig = {
  baseUrl: "http://127.0.0.1:11434/v1",
  apiKey: "ollama",
  model: "llama3.2",
  provider: "ollama",
};
