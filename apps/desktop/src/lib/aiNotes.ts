import type { AiActionKind } from "@libris/ai";
import { t, type AppLocale } from "./locale";

/** Structured body so AI answers are distinct from handwritten notes. */
export function formatAiNoteBody(
  locale: AppLocale,
  kind: AiActionKind,
  answer: string,
  question?: string,
): string {
  const label = t(locale, kind);
  const head = `${t(locale, "aiNoteTag")} · ${label}`;
  const q = question?.trim();
  const body = answer.trim().slice(0, 3800);
  if (q) {
    return `${head}\n${t(locale, "aiNoteQuestion")}: ${q.slice(0, 400)}\n—\n${body}`;
  }
  return `${head}\n—\n${body}`;
}

export type ParsedAiNote = {
  isAi: boolean;
  /** e.g. "AI · Explain" */
  label?: string;
  question?: string;
  answer: string;
};

/** Display helper — does not change storage format. */
export function parseAiNoteBody(body: string): ParsedAiNote {
  const raw = body.replace(/\r\n/g, "\n").trim();
  if (!raw) return { isAi: false, answer: "" };

  const sep = raw.indexOf("\n—\n");
  if (sep < 0) return { isAi: false, answer: raw };

  const headBlock = raw.slice(0, sep);
  const answer = raw.slice(sep + 3).trim();
  const lines = headBlock.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { isAi: false, answer: raw };

  const label = lines[0];
  // Matches EN "AI · …" / RU "ИИ · …" produced by formatAiNoteBody
  const looksAi = /^(AI|ИИ)\s*·/.test(label);
  if (!looksAi) return { isAi: false, answer: raw };

  let question: string | undefined;
  for (const line of lines.slice(1)) {
    // EN "Q:" / RU "Вопрос:" from formatAiNoteBody
    const m = /^(?:Q|Вопрос)\s*:\s*(.+)$/i.exec(line);
    if (m) {
      question = m[1].trim();
      break;
    }
  }

  return { isAi: true, label, question, answer: answer || raw };
}
