export type {
  AiMessage,
  AiChatRequest,
  AiChatResponse,
  AiProvider,
  OpenAiCompatibleConfig,
  AiSettings,
  AiProviderKind,
  AiProviderPreset,
  AiAction,
  AiActionKind,
  TranslateMode,
  SummarizeLevel,
  SummarizeStyle,
  SpoilerMode,
} from "./types.js";
export { proposePlayAdaptation, proposePlayCharacterStats, interpretPlayIntent, applyPlayIntent, narratePlayTurn } from "./play.js";
export type { PlayAdaptationInput, PlayAdaptationDraft, PlayIntent, PlayTurnNarration } from "./play.js";

export type { RateLimitStatus } from "./rateLimit.js";
export type { PlanTier, PlanEntitlements } from "./entitlements.js";
export type { CreditBalance, CreditKind, CreditPackSku } from "./credits.js";
export type { LifetimeState } from "./lifetime.js";

export {
  TRANSLATE_MODES,
  SUMMARIZE_LEVELS,
  SUMMARIZE_STYLES,
  SPOILER_MODES,
  AI_SETTINGS_KEY,
  AI_PROVIDER_PRESETS,
  OLLAMA_PRESET,
  CLOUD_DAILY_SOFT_LIMIT,
  VISUAL_CLOUD_DAILY_SOFT_LIMIT,
} from "./types.js";

export {
  PLAN_STORAGE_KEY,
  PLAN_CHANGED_EVENT,
  PLAN_TIERS,
  PLAN_LIMITS,
  isPlanTier,
  loadPlanTier,
  savePlanTier,
  getEffectivePlanTier,
  getPlanEntitlements,
  canAccessStudio,
  canAccessCondense,
  canExportCreatedBooks,
  canUseVisualCloud,
  canCompareMultiBook,
  cloudAiDailyLimit,
  visualCloudDailyLimit,
  upgradeTarget,
} from "./entitlements.js";

export {
  LIFETIME_STORAGE_KEY,
  LIFETIME_CHANGED_EVENT,
  LIFETIME_PRICE_LABEL,
  LIFETIME_SKU_ID,
  loadLifetimeState,
  isLifetimeActive,
  activateLifetimeStub,
  revokeLifetimeStub,
} from "./lifetime.js";

export { buildReadingContext, spoilerBoundChapterIndex } from "./context.js";
export {
  buildSystemPrompt,
  buildActionUserPrompt,
  buildChatMessages,
  buildBookDescriptionSystemPrompt,
  buildBookDescriptionUserPrompt,
  SUGGESTED_PROMPTS,
} from "./prompts.js";
export type { BookDescriptionPromptInput } from "./prompts.js";
export {
  MockAiProvider,
  OpenAiCompatibleProvider,
  GeminiProvider,
  AnthropicProvider,
  createDefaultProvider,
  createProviderFromSettings,
  testAiConnection,
  generateBookDescription,
} from "./providers.js";
export {
  extractCharacters,
  generateCharacterDossier,
  formatKnownCast,
} from "./characters.js";
export type {
  CharacterExtractProposal,
  ExtractCharactersInput,
  CharacterDossierInput,
} from "./characters.js";
export {
  extractCanonAndTimeline,
  formatKnownCanon,
  formatKnownTimeline,
} from "./canon.js";
export type {
  CanonFactProposal,
  TimelineEventProposal,
  ExtractCanonInput,
  ExtractCanonResult,
} from "./canon.js";
export {
  checkCloudRateLimit,
  recordCloudAiUse,
  isLocalAiEndpoint,
  applyOllamaPreset,
} from "./rateLimit.js";
export {
  CREDITS_STORAGE_KEY,
  CREDITS_CHANGED_EVENT,
  CREDIT_PACKS,
  loadCreditBalance,
  saveCreditBalance,
  getCreditPack,
  purchaseCreditPackStub,
  spendPackCredit,
  packCreditsRemaining,
} from "./credits.js";
export {
  classifyProviderError,
  type ClassifiedProviderError,
  type ProviderErrorKind,
} from "./providerError.js";
export {
  loadAiSettings,
  saveAiSettings,
  normalizeAiSettings,
  applyProviderPreset,
  aiCredentialScope,
  changeAiEndpoint,
  withAiApiKey,
  defaultAiSettings,
  settingsAreLocal,
} from "./settings.js";
export { aiFetch, joinApiUrl, isTauriRuntime } from "./http.js";
export {
  generateVisualImage,
  buildMockVisualDataUrl,
  checkVisualCreditLimit,
  recordVisualCreditUse,
} from "./images.js";
export type {
  VisualImageKind,
  VisualImageRequest,
  VisualImageResult,
  VisualCreditStatus,
} from "./images.js";
export {
  proposeChapterIllustrationMoments,
  pickHeuristicChapterMoments,
  scoreChapterMoments,
  suggestKeyChapterIndices,
} from "./illustrations.js";
export type {
  ChapterIllustrationMoment,
  ChapterMomentCandidate,
  ProposeChapterMomentsInput,
} from "./illustrations.js";
export {
  checkVisualConsistency,
  checkVisualConsistencyHeuristic,
  appearanceLooksDrifted,
  extractSceneTextFromPrompt,
} from "./consistency.js";
export type {
  VisualConsistencySeverity,
  VisualConsistencyKind,
  VisualConsistencyIssue,
  VisualConsistencyResult,
  VisualConsistencyCastMember,
  CheckVisualConsistencyInput,
} from "./consistency.js";
export {
  LIBRIS_REFERENCE_PAGE_WORDS_RESEARCH,
  countWords,
  resolveTargetWordBudget,
  allocateChapterBudgets,
  chapterImportanceWeights,
  resolveCondenseMode,
  resolveContentKind,
  splitIntoSections,
  mapSectionSpans,
  extractiveCondense,
  assembleAbridgedBook,
  runCondensePipeline,
  createCondensePauseHandle,
  condenseCheckpointMatches,
  heuristicNameConsistency,
  applyContinuityPass,
  CondensePausedError,
} from "./condense.js";
export type {
  CondenseMode,
  CondenseContentKind,
  CondenseResolvedContentKind,
  CondenseJobPhase,
  CondenseTarget,
  CondenseChapterInput,
  CondenseBudgetAllocation,
  CondenseJobProgress,
  CondensePipelineInput,
  CondensePipelineResult,
  CondensePauseHandle,
  CondenseCheckpoint,
} from "./condense.js";
