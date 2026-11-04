import type { SceneIllustration, VisualBible, VisualStyleId } from "@libris/core";
import type { AiProvider } from "./types.js";

export type VisualConsistencySeverity = "info" | "warn";

export type VisualConsistencyKind =
  | "style_unlocked"
  | "no_visual_assets"
  | "portrait_missing_appearance"
  | "portrait_missing_image"
  | "scene_missing_style_lock"
  | "scene_style_drift"
  | "scene_appearance_drift"
  | "character_gone"
  | "ai_flag";

export interface VisualConsistencyIssue {
  id: string;
  kind: VisualConsistencyKind;
  severity: VisualConsistencySeverity;
  target: "bible" | "portrait" | "scene";
  /** Character id or scene illustration id. */
  targetId?: string;
  chapterId?: string;
  characterId?: string;
  /** Localized / display params (expected style, character name, …). */
  params?: Record<string, string>;
  canRegenerate: boolean;
  /** Free-text detail when kind is ai_flag (Eng/Ru from model). */
  detail?: string;
}

export interface VisualConsistencyResult {
  ok: boolean;
  mocked: boolean;
  checkedAt: number;
  issueCount: number;
  issues: VisualConsistencyIssue[];
}

export interface VisualConsistencyCastMember {
  id: string;
  name: string;
}

export interface CheckVisualConsistencyInput {
  bible: VisualBible | null | undefined;
  cast?: VisualConsistencyCastMember[];
  /** Prefer "en" | "ru" for AI flag details. */
  preferredLanguage?: string;
}

function clip(text: string, max: number): string {
  const t = text.trim().replace(/\s+/g, " ");
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1).trim()}…`;
}

function normalizeLoose(s: string): string {
  return s
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9а-яё\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function styleLabel(styleId: VisualStyleId): string {
  return styleId.replace(/_/g, " ");
}

function extractLine(prompt: string, prefix: string): string | null {
  const lines = prompt.split(/\r?\n/);
  const needle = prefix.toLowerCase();
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.toLowerCase().startsWith(needle)) {
      return trimmed.slice(prefix.length).trim();
    }
  }
  return null;
}

function extractSceneExcerpt(prompt: string): string {
  return extractLine(prompt, "Scene:") ?? clip(prompt, 400);
}

/** Exported for regenerate helpers that rebuild from stored prompts. */
export function extractSceneTextFromPrompt(prompt: string): string {
  return extractSceneExcerpt(prompt);
}

function appearanceTokens(summary: string): Set<string> {
  return new Set(
    normalizeLoose(summary)
      .split(" ")
      .filter((w) => w.length >= 3),
  );
}

/** True when locked appearance and prompt appearance share little vocabulary. */
export function appearanceLooksDrifted(locked: string, promptAppearance: string): boolean {
  const a = appearanceTokens(locked);
  const b = appearanceTokens(promptAppearance);
  if (a.size === 0 || b.size === 0) return false;
  let overlap = 0;
  for (const t of a) {
    if (b.has(t)) overlap += 1;
  }
  const ratio = overlap / Math.min(a.size, b.size);
  // Soft threshold: regenerating Style Lock after rewriting appearance should flag.
  return ratio < 0.35;
}

function visualQaReadingContext(
  bookId: string,
  preferredLanguage?: string,
): import("@libris/core").ReadingContext {
  return {
    bookId,
    bookTitle: "Visual Bible",
    chapterId: "visual-qa",
    chapterIndex: 0,
    chapterTitle: "Consistency",
    chapterCount: 1,
    percent: 0,
    surroundingParagraphs: [],
    recentNotes: [],
    preferredLanguage,
  };
}

/**
 * Offline / mock-friendly structural QA against locked Visual Bible.
 * Does not call vision models — compares Style Lock metadata in stored prompts.
 */
export function checkVisualConsistencyHeuristic(
  input: CheckVisualConsistencyInput,
): VisualConsistencyResult {
  const checkedAt = Date.now();
  const bible = input.bible;
  const cast = input.cast ?? [];
  const castById = new Map(cast.map((c) => [c.id, c]));
  const issues: VisualConsistencyIssue[] = [];

  if (!bible?.styleId) {
    issues.push({
      id: "style_unlocked",
      kind: "style_unlocked",
      severity: "warn",
      target: "bible",
      canRegenerate: false,
    });
    return { ok: false, mocked: true, checkedAt, issueCount: issues.length, issues };
  }

  const expectedStyle = styleLabel(bible.styleId);
  const expectedNorm = normalizeLoose(expectedStyle);

  for (const ref of bible.characters) {
    const name = castById.get(ref.characterId)?.name ?? ref.characterId;
    if (!castById.has(ref.characterId) && cast.length > 0) {
      issues.push({
        id: `character_gone:${ref.characterId}`,
        kind: "character_gone",
        severity: "info",
        target: "portrait",
        targetId: ref.characterId,
        characterId: ref.characterId,
        params: { name },
        canRegenerate: false,
      });
    }
    if (!ref.appearanceSummary?.trim()) {
      issues.push({
        id: `portrait_missing_appearance:${ref.characterId}`,
        kind: "portrait_missing_appearance",
        severity: "warn",
        target: "portrait",
        targetId: ref.characterId,
        characterId: ref.characterId,
        params: { name },
        canRegenerate: false,
      });
      continue;
    }
    if (!ref.portraitAssetId) {
      issues.push({
        id: `portrait_missing_image:${ref.characterId}`,
        kind: "portrait_missing_image",
        severity: "warn",
        target: "portrait",
        targetId: ref.characterId,
        characterId: ref.characterId,
        params: { name },
        canRegenerate: true,
      });
    }
  }

  const primaryPortrait =
    bible.characters.find((c) => c.appearanceSummary?.trim()) ?? bible.characters[0];

  for (const scene of bible.illustrations) {
    const label = scene.source === "chapter" ? "chapter plate" : "scene";
    const prompt = scene.promptSummary ?? "";
    if (!/style\s*lock\s*:/i.test(prompt)) {
      issues.push({
        id: `scene_missing_style_lock:${scene.id}`,
        kind: "scene_missing_style_lock",
        severity: "warn",
        target: "scene",
        targetId: scene.id,
        chapterId: scene.chapterId,
        params: { label },
        canRegenerate: Boolean(scene.assetId || scene.promptSummary),
      });
      continue;
    }

    const lockedInPrompt = extractLine(prompt, "Style Lock:");
    if (lockedInPrompt) {
      const got = normalizeLoose(lockedInPrompt);
      if (got && expectedNorm && got !== expectedNorm && !got.includes(expectedNorm) && !expectedNorm.includes(got)) {
        issues.push({
          id: `scene_style_drift:${scene.id}`,
          kind: "scene_style_drift",
          severity: "warn",
          target: "scene",
          targetId: scene.id,
          chapterId: scene.chapterId,
          params: {
            label,
            expected: expectedStyle,
            actual: lockedInPrompt,
          },
          canRegenerate: true,
        });
      }
    }

    const promptAppearance = extractLine(prompt, "Appearance lock:");
    if (promptAppearance && primaryPortrait?.appearanceSummary) {
      if (appearanceLooksDrifted(primaryPortrait.appearanceSummary, promptAppearance)) {
        const name =
          castById.get(primaryPortrait.characterId)?.name ?? primaryPortrait.characterId;
        issues.push({
          id: `scene_appearance_drift:${scene.id}`,
          kind: "scene_appearance_drift",
          severity: "warn",
          target: "scene",
          targetId: scene.id,
          chapterId: scene.chapterId,
          characterId: primaryPortrait.characterId,
          params: { label, name },
          canRegenerate: true,
        });
      }
    }
  }

  const hasAssets =
    bible.characters.some((c) => Boolean(c.portraitAssetId)) ||
    bible.illustrations.some((s) => Boolean(s.assetId));
  if (!hasAssets && issues.length === 0) {
    issues.push({
      id: "no_visual_assets",
      kind: "no_visual_assets",
      severity: "info",
      target: "bible",
      canRegenerate: false,
    });
  }

  const warnCount = issues.filter((i) => i.severity === "warn").length;
  return {
    ok: warnCount === 0,
    mocked: true,
    checkedAt,
    issueCount: issues.length,
    issues,
  };
}

function parseJsonObjectLoose(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1] : trimmed).trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(body.slice(start, end + 1)) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Wave 5D: consistency QA vs Visual Bible.
 * Always runs heuristics (mock/offline). Optionally asks the chat provider for extra flags.
 */
export async function checkVisualConsistency(
  provider: AiProvider | null | undefined,
  input: CheckVisualConsistencyInput,
): Promise<VisualConsistencyResult> {
  const base = checkVisualConsistencyHeuristic(input);
  if (!input.bible?.styleId || !provider) {
    return base;
  }

  const scenes = input.bible.illustrations.filter((s) => s.promptSummary?.trim()).slice(0, 12);
  const portraits = input.bible.characters.filter((c) => c.appearanceSummary?.trim()).slice(0, 8);
  if (scenes.length === 0 && portraits.length === 0) {
    return base;
  }

  const lang = input.preferredLanguage === "ru" ? "Russian" : "English";
  const castNames = (input.cast ?? []).map((c) => c.name).slice(0, 24).join(", ") || "(none)";
  const portraitBlock =
    portraits.length === 0
      ? "(none)"
      : portraits
          .map((p) => {
            const name =
              (input.cast ?? []).find((c) => c.id === p.characterId)?.name ?? p.characterId;
            return `- ${name}: ${clip(p.appearanceSummary ?? "", 160)}${
              p.clothingSummary ? ` / ${clip(p.clothingSummary, 80)}` : ""
            }${p.portraitAssetId ? " [has image]" : " [no image]"}`;
          })
          .join("\n");
  const sceneBlock =
    scenes.length === 0
      ? "(none)"
      : scenes
          .map(
            (s) =>
              `- id=${s.id} source=${s.source ?? "selection"} ch=${s.chapterId ?? "-"}\n  ${clip(s.promptSummary, 280)}`,
          )
          .join("\n");

  const systemPrompt = `You are a visual consistency checker for Libris Visual Bible (Wave 5D).
Compare Style Lock + portrait locks against stored illustration prompts.
Return JSON only:
{"ok":true,"issues":[{"sceneId":"…","characterId":"…","detail":"…"}]}
Rules:
- Flag clear style or character-appearance drift only (not artistic taste).
- Prefer sparse issues (max 6).
- detail in ${lang}.
- If nothing conflicts beyond structural metadata, ok=true and issues=[].
- Do not invent sceneIds — use provided ids or omit.`;

  const userContent = [
    `Style Lock: ${styleLabel(input.bible.styleId)}`,
    input.bible.artDirection ? `Art direction: ${clip(input.bible.artDirection, 200)}` : null,
    input.bible.styleNotes ? `Style notes: ${clip(input.bible.styleNotes, 200)}` : null,
    `Cast: ${castNames}`,
    "",
    "Portrait locks:",
    portraitBlock,
    "",
    "Illustration prompts:",
    sceneBlock,
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const res = await provider.chat({
      systemPrompt,
      messages: [{ role: "user", content: userContent }],
      context: visualQaReadingContext(input.bible.bookId, input.preferredLanguage),
    });

    if (res.mocked) {
      return { ...base, mocked: true };
    }

    const obj = parseJsonObjectLoose(res.content);
    if (!obj) {
      return { ...base, mocked: false };
    }

    const issuesRaw = Array.isArray(obj.issues) ? obj.issues : [];
    const sceneIds = new Set(input.bible.illustrations.map((s) => s.id));
    const charIds = new Set(input.bible.characters.map((c) => c.characterId));
    const extra: VisualConsistencyIssue[] = [];

    for (const row of issuesRaw.slice(0, 6)) {
      if (!row || typeof row !== "object") continue;
      const rec = row as Record<string, unknown>;
      const detail = String(rec.detail ?? "").trim();
      if (!detail) continue;
      const sceneId = String(rec.sceneId ?? "").trim();
      const characterId = String(rec.characterId ?? "").trim();
      const scene: SceneIllustration | undefined = sceneId
        ? input.bible.illustrations.find((s) => s.id === sceneId)
        : undefined;
      const target: VisualConsistencyIssue["target"] =
        sceneId && sceneIds.has(sceneId)
          ? "scene"
          : characterId && charIds.has(characterId)
            ? "portrait"
            : "bible";
      const targetId =
        target === "scene" ? sceneId : target === "portrait" ? characterId : undefined;
      extra.push({
        id: `ai_flag:${targetId ?? extra.length}:${clip(detail, 40)}`,
        kind: "ai_flag",
        severity: "warn",
        target,
        targetId,
        chapterId: scene?.chapterId,
        characterId: characterId || undefined,
        detail: clip(detail, 280),
        canRegenerate: target === "scene" || target === "portrait",
      });
    }

    // Dedupe against heuristic ids that already cover the same target.
    const existingTargets = new Set(
      base.issues.filter((i) => i.targetId).map((i) => `${i.target}:${i.targetId}`),
    );
    const merged = [
      ...base.issues,
      ...extra.filter((i) => {
        if (!i.targetId) return true;
        return !existingTargets.has(`${i.target}:${i.targetId}`);
      }),
    ];
    const warnCount = merged.filter((i) => i.severity === "warn").length;
    return {
      ok: warnCount === 0,
      mocked: false,
      checkedAt: Date.now(),
      issueCount: merged.length,
      issues: merged,
    };
  } catch {
    return { ...base, mocked: false };
  }
}
