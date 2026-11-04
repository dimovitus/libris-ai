import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { aiCredentialScope, applyProviderPreset, changeAiEndpoint, loadAiSettings, normalizeAiSettings, saveAiSettings, withAiApiKey } from "../src/settings.js";
import { AI_PROVIDER_PRESETS, AI_SETTINGS_KEY, type AiSettings } from "../src/types.js";
import { OpenAiCompatibleProvider, testAiConnection } from "../src/providers.js";
import { buildReadingContext } from "../src/context.js";
import { fetchWithDeadline } from "../src/requestDeadline.js";

beforeEach(() => {
  const rows = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => rows.get(key) ?? null,
    setItem: (key: string, value: string) => rows.set(key, value),
    removeItem: (key: string) => rows.delete(key),
  } });
});
const original: AiSettings = { provider: "openai", baseUrl: "https://api.openai.com/v1", apiKey: "FAKE-KEY-A", model: "test-model" };

test("every different preset clears the previous provider's key", () => {
  for (const source of AI_PROVIDER_PRESETS.filter(p => p.id !== "mock" && p.settings.baseUrl)) {
    saveAiSettings(withAiApiKey(source.settings, "FAKE-KEY-A"));
    for (const destination of AI_PROVIDER_PRESETS.filter(p => p.id !== source.id)) {
      assert.notEqual(applyProviderPreset(destination.id).apiKey, "FAKE-KEY-A", `${source.id} -> ${destination.id}`);
    }
    assert.equal(applyProviderPreset(source.id).apiKey, "FAKE-KEY-A");
  }
});

test("origin changes clear keys, same-origin path edits keep them", () => {
  const settings = normalizeAiSettings(original);
  assert.equal(changeAiEndpoint(settings, "https://API.OPENAI.COM:443/v2/").apiKey, "FAKE-KEY-A");
  for (const url of ["https://other.example/v1", "http://api.openai.com/v1", "https://api.openai.com:8443/v1", "", "not a URL", "https://user:pass@api.openai.com/v1"]) {
    assert.equal(changeAiEndpoint(settings, url).apiKey, "");
  }
});

test("legacy key migration binds current destination and rejects later programmatic changes", () => {
  localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(original));
  const bound = loadAiSettings();
  assert.equal(bound.apiKey, "FAKE-KEY-A");
  assert.equal(bound.credentialScope, "openai|https://api.openai.com");
  saveAiSettings(bound);
  assert.equal(loadAiSettings().apiKey, "FAKE-KEY-A");
  for (const patch of [{ provider: "groq" }, { baseUrl: "https://other.example/v1" }]) {
    assert.equal(normalizeAiSettings({ ...bound, ...patch }).apiKey, "");
  }
});

test("explicit new key can be bound to the new server", () => {
  const next = changeAiEndpoint(normalizeAiSettings(original), "https://other.example/v1");
  saveAiSettings(withAiApiKey(next, "FAKE-KEY-B"));
  assert.equal(loadAiSettings().apiKey, "FAKE-KEY-B");
  assert.equal(loadAiSettings().credentialScope, "openai|https://other.example");
});

test("corrupt providers and destinations cannot retain credentials", () => {
  assert.equal(normalizeAiSettings({ ...original, provider: "unknown" }).apiKey, "");
  assert.equal(aiCredentialScope({ provider: "mock", baseUrl: original.baseUrl }), undefined);
  assert.equal(aiCredentialScope({ provider: "openai", baseUrl: "file:///tmp/test" }), undefined);
  assert.equal(aiCredentialScope({ provider: "gemini" }), "gemini|https://generativelanguage.googleapis.com");
});

test("chat and connection test never send a mismatched bound key; provider snapshots settings", async () => {
  const calls: { url: string; authorization: string | null }[] = [];
  const savedFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), authorization: new Headers(init?.headers).get("Authorization") });
    return new Response(JSON.stringify({ data: [{ id: "test-model" }], choices: [{ message: { content: "OK" } }] }), { status: 200 });
  };
  try {
    const changed = { ...normalizeAiSettings(original), baseUrl: "https://other.example/v1" };
    await testAiConnection(changed);
    const provider = new OpenAiCompatibleProvider(changed);
    changed.apiKey = "FAKE-LATE-KEY";
    await provider.chat({ messages: [{ role: "user", content: "Test" }], context: buildReadingContext({ bookId: "b", bookTitle: "Test", chapterId: "c", chapterIndex: 0,
      chapterTitle: "Test", chapterCount: 1, percent: 0, paragraphs: [] }) });
    assert.equal(calls.length, 2);
    assert.ok(calls.every(call => call.url.startsWith("https://other.example/") && call.authorization === null));
  } finally { globalThis.fetch = savedFetch; }
});

test("cancelled requests are not sent; in-flight cancellation reaches transport", async () => {
  const cancelled = new AbortController(); cancelled.abort();
  let calls = 0;
  await assert.rejects(fetchWithDeadline(async () => { calls++; return new Response("ok"); }, "https://example.invalid", { signal: cancelled.signal }), { name: "AbortError" });
  assert.equal(calls, 0);
  const active = new AbortController();
  let transportSignal: AbortSignal | undefined;
  const request = fetchWithDeadline(async (_url, options) => {
    transportSignal = options.signal!;
    return new Promise<Response>(() => {});
  }, "https://example.invalid", { signal: active.signal });
  active.abort();
  await assert.rejects(request, { name: "AbortError" });
  assert.equal(transportSignal?.aborted, true);
});

test("deadline covers response body and does not retry an ambiguous failure", async () => {
  let calls = 0;
  let signal: AbortSignal | undefined;
  await assert.rejects(fetchWithDeadline(async (_url, options) => {
    calls++; signal = options.signal!;
    return { arrayBuffer: () => new Promise<ArrayBuffer>(() => {}) } as Response;
  }, "https://example.invalid", { method: "POST" }, 15), { name: "TimeoutError" });
  assert.equal(calls, 1);
  assert.equal(signal?.aborted, true);
  calls = 0;
  await assert.rejects(fetchWithDeadline(async () => { calls++; throw new Error("connection lost after sending"); }, "https://example.invalid", { method: "POST" }), /connection lost/);
  assert.equal(calls, 1);
});

test("completed response keeps payload and HTTP errors for the caller", async () => {
  const controller = new AbortController();
  const response = await fetchWithDeadline(async () => new Response('{"error":"limited"}', { status: 429, headers: { "Retry-After": "2" } }), "https://example.invalid", { signal: controller.signal });
  controller.abort();
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "2");
  assert.deepEqual(await response.json(), { error: "limited" });
});
