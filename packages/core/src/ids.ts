export function createId(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

export function createBookId(): string {
  return createId("book");
}

export function createChapterId(): string {
  return createId("ch");
}

export function createParagraphId(): string {
  return createId("p");
}

export function createHighlightId(): string {
  return createId("hl");
}

export function createNoteId(): string {
  return createId("note");
}

export function createBookmarkId(): string {
  return createId("bm");
}

export function createCharacterId(): string {
  return createId("char");
}

export function createCanonFactId(): string {
  return createId("canon");
}

export function createTimelineEventId(): string {
  return createId("tl");
}

export function createSceneIllustrationId(): string {
  return createId("scene");
}

export function createWorldPlaceId(): string {
  return createId("place");
}

export function createWorldFactionId(): string {
  return createId("faction");
}

export function createWorldRuleId(): string {
  return createId("rule");
}

export function createPlotActId(): string {
  return createId("act");
}

export function createPlotSceneId(): string {
  return createId("pscene");
}

export function createPlotBeatId(): string {
  return createId("beat");
}

export function createBookVersionId(): string {
  return createId("bver");
}
