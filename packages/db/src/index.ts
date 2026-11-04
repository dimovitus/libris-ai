export { SCHEMA_SQL } from "./schema.js";
export { validatePlayDraftRecord } from "./play.js";
export type { PlayDraftRecord, PlaySessionRecord, PlaySessionStorage } from "./play.js";
export type {
  LibrisDatabase,
  BookSearchHit,
  BookHitGroup,
  SearchBookOptions,
  SearchLibraryOptions,
  ListCharactersOptions,
  ListCanonFactsOptions,
  ListTimelineEventsOptions,
} from "./types.js";
export {
  readCanonByBound,
  canonListOptionsFromBound,
  timelineListOptionsFromBound,
} from "./continuity.js";
export type { ContinuityBoundInput, ContinuityBoundResult } from "./continuity.js";
export {
  buildFtsMatchQuery,
  snippetAround,
  groupHitsByBook,
  applyPerBookLimit,
} from "./fts.js";
export { SqliteLibrisDatabase, openLibrisDatabase } from "./sqlite.js";
export {
  LIBRARY_BACKUP_FORMAT,
  LIBRARY_BACKUP_VERSION,
  buildLibraryBackup,
  parseLibraryBackupPayload,
  restoreLibraryBackup,
} from "./libraryBackup.js";
export type {
  LibraryBackupBookEntry,
  LibraryBackupManifest,
  LibraryBackupPayload,
  LibraryBackupRestoreResult,
} from "./libraryBackup.js";
