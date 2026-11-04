/**
 * Network helper for AI calls.
 * Prefer Tauri HTTP plugin (bypasses WebView CORS / private-network blocks
 * that break LM Studio & cloud APIs from the desktop webview).
 */
import { fetchWithDeadline } from "./requestDeadline.js";

export async function isTauriRuntime(): Promise<boolean> {
  try {
    const { isTauri } = await import("@tauri-apps/api/core");
    return isTauri();
  } catch {
    return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  }
}

export async function aiFetch(input: string, init?: RequestInit): Promise<Response> {
  // Select the transport before sending. Never retry an ambiguous POST failure
  // through another transport: the provider may already have accepted the job.
  if (await isTauriRuntime()) {
    const { fetch: tauriFetch } = await import("@tauri-apps/plugin-http");
    return fetchWithDeadline((url, options) => tauriFetch(url, { ...options, maxRedirections: 0 }), input, init);
  }
  return fetchWithDeadline((url, options) => fetch(url, { ...options, redirect: "error" }), input, init);
}

/** Join base + path without doubling /v1. */
export function joinApiUrl(base: string, path: string): string {
  const b = base.trim().replace(/\/$/, "");
  let p = path.startsWith("/") ? path : `/${path}`;
  if (b.endsWith("/v1") && p.startsWith("/v1/")) {
    p = p.slice(3);
  }
  return `${b}${p}`;
}
