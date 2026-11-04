/** Non-streaming AI responses: deadline includes headers AND body consumption. */
export async function fetchWithDeadline(fetcher: (url: string, init: RequestInit) => Promise<Response>, url: string,
  init: RequestInit = {}, timeoutMs = 180_000): Promise<Response> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error("Invalid AI request timeout");
  const controller = new AbortController();
  const source = init.signal;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let rejectAbort: (reason: Error) => void = () => {};
  const interrupted = new Promise<never>((_, reject) => { rejectAbort = reject; });
  const stop = (reason: Error) => { rejectAbort(reason); controller.abort(reason); };
  const cancel = () => stop(new DOMException("AI request cancelled", "AbortError"));
  try {
    if (source?.aborted) throw new DOMException("AI request cancelled", "AbortError");
    source?.addEventListener("abort", cancel, { once: true });
    timer = setTimeout(() => stop(new DOMException("AI request timed out. Please retry when the provider is available.", "TimeoutError")), timeoutMs);
    const request = (async () => {
      const response = await fetcher(url, { ...init, signal: controller.signal });
      const bytes = await response.arrayBuffer();
      return new Response([204, 205, 304].includes(response.status) ? null : bytes, {
        status: response.status, statusText: response.statusText, headers: response.headers,
      });
    })();
    return await Promise.race([request, interrupted]);
  } finally {
    clearTimeout(timer);
    source?.removeEventListener("abort", cancel);
  }
}
