import type {
  AiChatRequest,
  AiChatResponse,
  AiProvider,
  AiSettings,
  OpenAiCompatibleConfig,
} from "./types.js";
import {
  buildBookDescriptionSystemPrompt,
  buildBookDescriptionUserPrompt,
  buildChatMessages,
  buildSystemPrompt,
  type BookDescriptionPromptInput,
} from "./prompts.js";
import { checkCloudRateLimit, recordCloudAiUse } from "./rateLimit.js";
import { aiFetch, joinApiUrl } from "./http.js";
import { normalizeAiSettings, settingsAreLocal } from "./settings.js";
import { buildReadingContext } from "./context.js";

function resolveSystemPrompt(request: AiChatRequest): string {
  return request.systemPrompt?.trim() || buildSystemPrompt(request.context);
}

function resolveUserMessages(
  request: AiChatRequest,
): { role: "user" | "assistant" | "system"; content: string }[] {
  return buildChatMessages(request, request.context);
}

function temperatureFor(request: AiChatRequest): number {
  if (request.systemPrompt) return 0.55;
  return request.action?.kind === "translate" ? 0.2 : 0.4;
}

export class MockAiProvider implements AiProvider {
  readonly id = "mock";
  readonly label = "Mock AI (offline)";

  async chat(request: AiChatRequest): Promise<AiChatResponse> {
    const ctx = request.context;
    if (request.systemPrompt) {
      const authors =
        ctx.authors && ctx.authors.length ? ctx.authors.join(", ") : "Unknown author";
      const content = [
        `**(Mock)** A calm opening for “${ctx.bookTitle}” by ${authors}.`,
        "The early pages suggest mood and stakes without racing ahead — connect a Book AI provider in Settings for a real synopsis.",
      ].join(" ");
      return { content, provider: this.id, mocked: true };
    }

    const userMsg =
      resolveUserMessages(request).reverse().find((m) => m.role === "user")?.content ?? "";
    const selection = ctx.selection?.trim();
    const snippet = selection
      ? selection.length > 160
        ? `${selection.slice(0, 160)}…`
        : selection
      : ctx.surroundingParagraphs[0]?.text.slice(0, 160) || "(no text)";

    const content = [
      `**(Mock AI)** *${ctx.bookTitle}* — chapter ${ctx.chapterIndex + 1}/${ctx.chapterCount}.`,
      "",
      selection ? `Selection: “${snippet}”` : `Nearby: “${snippet}”`,
      "",
      `Request: ${userMsg.slice(0, 280)}${userMsg.length > 280 ? "…" : ""}`,
      "",
      "Pick LM Studio, Ollama, Gemini, Claude, or OpenAI in Settings → Book AI.",
    ].join("\n");

    return { content, provider: this.id, mocked: true };
  }
}

async function resolveOpenAiModel(base: string, apiKey: string | undefined, preferred?: string, signal?: AbortSignal): Promise<string> {
  signal?.throwIfAborted();
  if (preferred?.trim()) return preferred.trim();
  try {
    const res = await aiFetch(joinApiUrl(base, "/models"), {
      signal,
      headers: {
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
    });
    if (!res.ok) throw new Error(String(res.status));
    const data = (await res.json()) as { data?: Array<{ id?: string }> };
    const id = data.data?.find((m) => m.id)?.id;
    if (id) return id;
  } catch (error) {
    if (signal?.aborted || (error instanceof Error && error.name === "TimeoutError")) throw error;
    // fall through
  }
  throw new Error(
    "No model set. In LM Studio: load a model, start the server, then paste the model id into Settings → Model (or leave blank after the model is loaded and try again).",
  );
}

export class OpenAiCompatibleProvider implements AiProvider {
  readonly id: string;
  readonly label: string;
  private settings: AiSettings;

  constructor(settings: AiSettings, label?: string) {
    this.settings = normalizeAiSettings(settings);
    this.id = settings.provider;
    this.label =
      label ??
      (settings.provider === "lmstudio"
        ? "LM Studio"
        : settings.provider === "ollama"
          ? "Ollama"
          : settings.provider === "openai"
            ? "OpenAI"
            : settings.provider === "openrouter"
              ? "OpenRouter"
              : settings.provider === "groq"
                ? "Groq"
                : settingsAreLocal(settings)
                  ? "Local OpenAI-compatible"
                  : "OpenAI Compatible");
  }

  async chat(request: AiChatRequest): Promise<AiChatResponse> {
    const limit = checkCloudRateLimit(this.settings);
    if (!limit.allowed) throw new Error(limit.reason ?? "Cloud AI rate limit reached");

    const base = (this.settings.baseUrl ?? "").trim().replace(/\/$/, "");
    if (!base) throw new Error("Base URL is empty. Pick a provider preset in Settings.");

    const model = await resolveOpenAiModel(base, this.settings.apiKey, this.settings.model, request.signal);
    const messages = [
      { role: "system" as const, content: resolveSystemPrompt(request) },
      ...resolveUserMessages(request),
    ];

    const url = joinApiUrl(base, "/chat/completions");
    let res: Response;
    try {
      res = await aiFetch(url, {
        signal: request.signal,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(this.settings.apiKey
            ? { Authorization: `Bearer ${this.settings.apiKey}` }
            : {}),
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: temperatureFor(request),
        }),
      });
    } catch (e) {
      const hint =
        this.settings.provider === "lmstudio"
          ? " Start LM Studio → Load model → Developer → Start Server (port 1234)."
          : this.settings.provider === "ollama"
            ? " Is Ollama running? Try: ollama serve"
            : "";
      throw new Error(
        `Could not reach ${this.label} at ${url}.${hint} ${e instanceof Error ? e.message : String(e)}`,
      );
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`${this.label} error ${res.status}: ${errText.slice(0, 500)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string }; text?: string }>;
    };
    const content =
      data.choices?.[0]?.message?.content?.trim() || data.choices?.[0]?.text?.trim();
    if (!content) throw new Error(`${this.label} returned an empty response (model: ${model})`);

    const remainingToday = recordCloudAiUse(this.settings);
    return { content, provider: this.id, remainingToday };
  }
}

export class GeminiProvider implements AiProvider {
  readonly id = "gemini";
  readonly label = "Gemini";
  private settings: AiSettings;

  constructor(settings: AiSettings) {
    this.settings = normalizeAiSettings(settings);
  }

  async chat(request: AiChatRequest): Promise<AiChatResponse> {
    const limit = checkCloudRateLimit(this.settings);
    if (!limit.allowed) throw new Error(limit.reason ?? "Cloud AI rate limit reached");

    const key = this.settings.apiKey?.trim();
    if (!key) throw new Error("Gemini needs an API key from Google AI Studio.");

    const model = this.settings.model?.trim() || "gemini-2.0-flash";
    const base =
      this.settings.baseUrl?.trim().replace(/\/$/, "") ||
      "https://generativelanguage.googleapis.com/v1beta";
    const url = `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;

    const system = resolveSystemPrompt(request);
    const turns = resolveUserMessages(request).filter(
      (m) => m.role === "user" || m.role === "assistant",
    );
    const contents = turns.map((m) => ({
      role: m.role === "assistant" ? ("model" as const) : ("user" as const),
      parts: [{ text: m.content }],
    }));
    if (contents.length === 0) {
      throw new Error("Gemini request has no user content");
    }

    let res: Response;
    try {
      res = await aiFetch(url, {
        signal: request.signal,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents,
          generationConfig: { temperature: temperatureFor(request) },
        }),
      });
    } catch (e) {
      throw new Error(
        `Could not reach Gemini. ${e instanceof Error ? e.message : String(e)}`,
      );
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Gemini error ${res.status}: ${errText.slice(0, 500)}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const content = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim();
    if (!content) throw new Error("Gemini returned an empty response");

    const remainingToday = recordCloudAiUse(this.settings);
    return { content, provider: this.id, remainingToday };
  }
}

export class AnthropicProvider implements AiProvider {
  readonly id = "anthropic";
  readonly label = "Claude";
  private settings: AiSettings;

  constructor(settings: AiSettings) {
    this.settings = normalizeAiSettings(settings);
  }

  async chat(request: AiChatRequest): Promise<AiChatResponse> {
    const limit = checkCloudRateLimit(this.settings);
    if (!limit.allowed) throw new Error(limit.reason ?? "Cloud AI rate limit reached");

    const key = this.settings.apiKey?.trim();
    if (!key) throw new Error("Claude needs an Anthropic API key.");

    const model = this.settings.model?.trim() || "claude-sonnet-4-20250514";
    const base = this.settings.baseUrl?.trim().replace(/\/$/, "") || "https://api.anthropic.com";
    const url = `${base}/v1/messages`;

    const system = resolveSystemPrompt(request);
    const userMessages = resolveUserMessages(request)
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

    let res: Response;
    try {
      res = await aiFetch(url, {
        signal: request.signal,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: 2048,
          system,
          messages: userMessages,
          temperature: temperatureFor(request),
        }),
      });
    } catch (e) {
      throw new Error(
        `Could not reach Anthropic. ${e instanceof Error ? e.message : String(e)}`,
      );
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Claude error ${res.status}: ${errText.slice(0, 500)}`);
    }

    const data = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    const content = data.content?.filter((c) => c.type === "text").map((c) => c.text ?? "").join("").trim();
    if (!content) throw new Error("Claude returned an empty response");

    const remainingToday = recordCloudAiUse(this.settings);
    return { content, provider: this.id, remainingToday };
  }
}

export function createProviderFromSettings(settings: AiSettings): AiProvider {
  const s = normalizeAiSettings(settings);
  switch (s.provider) {
    case "mock":
      return new MockAiProvider();
    case "gemini":
      return new GeminiProvider(s);
    case "anthropic":
      return new AnthropicProvider(s);
    case "openai":
    case "ollama":
    case "lmstudio":
    case "openrouter":
    case "groq":
    case "openai-compatible":
      if (!s.baseUrl?.trim()) return new MockAiProvider();
      return new OpenAiCompatibleProvider(s);
    default:
      return new MockAiProvider();
  }
}

/** @deprecated prefer createProviderFromSettings */
export function createDefaultProvider(
  config?: OpenAiCompatibleConfig | AiSettings,
): AiProvider {
  if (!config) return new MockAiProvider();
  if ("provider" in config && config.provider) {
    return createProviderFromSettings(config as AiSettings);
  }
  const c = config as OpenAiCompatibleConfig;
  if (!c.baseUrl?.trim()) return new MockAiProvider();
  return createProviderFromSettings(
    normalizeAiSettings({ ...c, provider: c.provider ?? "openai-compatible" }),
  );
}

export async function testAiConnection(settings: AiSettings): Promise<string> {
  settings = normalizeAiSettings(settings);
  const provider = createProviderFromSettings(settings);
  if (provider.id === "mock") return "Mock AI is ready (offline).";

  if (settings.provider === "lmstudio" || settings.provider === "ollama" || settings.provider === "openai-compatible" || settings.provider === "openai" || settings.provider === "openrouter" || settings.provider === "groq") {
    const base = (settings.baseUrl ?? "").trim();
    if (!base) throw new Error("Base URL is empty");
    const res = await aiFetch(joinApiUrl(base, "/models"), {
      headers: {
        ...(settings.apiKey ? { Authorization: `Bearer ${settings.apiKey}` } : {}),
      },
    });
    if (!res.ok) {
      const t = await res.text().catch(() => res.statusText);
      throw new Error(`Models endpoint ${res.status}: ${t.slice(0, 200)}`);
    }
    const data = (await res.json()) as { data?: Array<{ id?: string }> };
    const ids = (data.data ?? []).map((m) => m.id).filter(Boolean).slice(0, 5);
    return `Connected to ${provider.label}. Models: ${ids.join(", ") || "(none listed — set Model manually)"}`;
  }

  // Gemini / Anthropic: tiny real chat
  const ctx = buildReadingContext({
    bookId: "test",
    bookTitle: "Connection test",
    chapterId: "c0",
    chapterIndex: 0,
    chapterTitle: "Test",
    chapterCount: 1,
    percent: 0,
    paragraphs: [{ id: "p0", bookId: "test", chapterId: "c0", index: 0, text: "Hello." }],
  });
  const res = await provider.chat({
    action: { kind: "ask", question: "Reply with exactly: OK" },
    context: ctx,
  });
  return `Connected to ${provider.label}. Sample: ${res.content.slice(0, 120)}`;
}

/** Generate a short spoiler-light library blurb (persisted by the caller). */
export async function generateBookDescription(
  provider: AiProvider,
  input: BookDescriptionPromptInput,
): Promise<string> {
  const context = buildReadingContext({
    bookId: "blurb",
    bookTitle: input.title,
    authors: input.authors,
    chapterId: "blurb-open",
    chapterIndex: 0,
    chapterTitle: "Opening",
    chapterCount: Math.max(1, input.chapterOutline?.length ?? 1),
    percent: 0,
    paragraphs: [],
    preferredLanguage: input.preferredLanguage,
    chapterOutline: input.chapterOutline,
  });

  const res = await provider.chat({
    context,
    systemPrompt: buildBookDescriptionSystemPrompt(input.preferredLanguage),
    messages: [{ role: "user", content: buildBookDescriptionUserPrompt(input) }],
  });

  const text = res.content.trim();
  if (!text) throw new Error("Empty description from AI");
  return text;
}
