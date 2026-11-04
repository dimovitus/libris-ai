export type ProviderErrorKind =
  | "offline"
  | "auth"
  | "rate_limit"
  | "config"
  | "empty"
  | "unknown";

export interface ClassifiedProviderError {
  kind: ProviderErrorKind;
  message: string;
  /** Offer switching to Ollama / local. */
  suggestLocal: boolean;
  /** Offer opening provider settings in the panel. */
  suggestSettings: boolean;
  suggestRetry: boolean;
}

/** Classify provider failures so the UI can offer recovery actions. */
export function classifyProviderError(err: unknown): ClassifiedProviderError {
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();

  if (/rate limit|cloud.*limit|quota|free cloud/i.test(message)) {
    return {
      kind: "rate_limit",
      message,
      suggestLocal: true,
      suggestSettings: true,
      suggestRetry: false,
    };
  }

  if (
    /could not reach|failed to fetch|networkerror|econnrefused|offline|ollama serve|start server|load a model/i.test(
      lower,
    )
  ) {
    return {
      kind: "offline",
      message,
      suggestLocal: true,
      suggestSettings: true,
      suggestRetry: true,
    };
  }

  if (/api key|401|403|unauthorized|authentication|permission/i.test(lower)) {
    return {
      kind: "auth",
      message,
      suggestLocal: true,
      suggestSettings: true,
      suggestRetry: false,
    };
  }

  if (/base url is empty|no model|pick a provider|needs an api key/i.test(lower)) {
    return {
      kind: "config",
      message,
      suggestLocal: false,
      suggestSettings: true,
      suggestRetry: true,
    };
  }

  if (/empty response/i.test(lower)) {
    return {
      kind: "empty",
      message,
      suggestLocal: false,
      suggestSettings: true,
      suggestRetry: true,
    };
  }

  return {
    kind: "unknown",
    message,
    suggestLocal: true,
    suggestSettings: true,
    suggestRetry: true,
  };
}
