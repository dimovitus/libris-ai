export {
  STUDIO_GENRES,
  STUDIO_ENDINGS,
  STUDIO_POVS,
  STUDIO_LENGTHS,
  BASIC_TONE_KEYS,
  defaultBookDna,
  lengthIdFromDna,
  applyLengthPreset,
  formatBookDnaForPrompt,
} from "./book-dna.js";
export type { StudioLengthId, BasicToneKey } from "./book-dna.js";

export {
  generateWorldBible,
  formatWorldBibleForPrompt,
} from "./world-bible.js";
export type { GenerateWorldBibleInput } from "./world-bible.js";

export {
  generateBookPlot,
  formatBookPlotForPrompt,
  formatChapterPlotForPrompt,
  scenesForChapter,
} from "./plot.js";
export type { GenerateBookPlotInput } from "./plot.js";

export { generateOutline } from "./outline.js";
export type { OutlineChapter, GenerateOutlineInput } from "./outline.js";

export {
  proposeCoAuthorChoices,
  generateChapterProse,
} from "./generation.js";
export type {
  CoAuthorLabel,
  CoAuthorChoice,
  ChapterDraft,
  CoAuthorInput,
  GenerateChapterInput,
} from "./generation.js";

export {
  checkContinuityFull,
  checkContinuityLite,
  fixContinuityIssues,
  runEditorialPass,
  formatContinuityForPrompt,
} from "./continuity.js";
export type {
  ContinuityFactSeed,
  ContinuityEventSeed,
  ContinuityIssue,
  ContinuityIssueKind,
  ContinuityIssueSeverity,
  ContinuityCheckInput,
  ContinuityCheckResult,
  FixContinuityInput,
  FixContinuityResult,
  EditorialPassInput,
  EditorialPassResult,
} from "./continuity.js";

export { remixToneOnce, remixBookBranch, applyToneShift, applyRemixToDna, remixDetailLabel, REMIX_TONE_PRESETS, REMIX_STYLE_PRESETS } from "./remix.js";
export type {
  RemixToneInput,
  RemixBranchInput,
  RemixSpec,
  RemixTonePresetId,
  RemixStylePresetId,
} from "./remix.js";

export { assembleCreatedBook } from "./assemble.js";
export type { AssembleCreatedBookInput } from "./assemble.js";

export { studioReadingContext } from "./context.js";
