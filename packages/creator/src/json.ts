export function clip(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1).trim()}…`;
}

export function parseJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1] : trimmed).trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("AI did not return a JSON object");
  }
  const parsed = JSON.parse(body.slice(start, end + 1)) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("AI payload is not a JSON object");
  }
  return parsed as Record<string, unknown>;
}

export function parseJsonArray(raw: string, key?: string): unknown[] {
  const trimmed = raw.trim();
  try {
    const obj = parseJsonObject(trimmed);
    if (key && Array.isArray(obj[key])) return obj[key] as unknown[];
    for (const v of Object.values(obj)) {
      if (Array.isArray(v)) return v;
    }
  } catch {
    // fall through to bare array
  }
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1] : trimmed).trim();
  const start = body.indexOf("[");
  const end = body.lastIndexOf("]");
  if (start < 0 || end <= start) {
    throw new Error("AI did not return a JSON array");
  }
  const parsed = JSON.parse(body.slice(start, end + 1)) as unknown;
  if (!Array.isArray(parsed)) throw new Error("AI payload is not a JSON array");
  return parsed;
}
