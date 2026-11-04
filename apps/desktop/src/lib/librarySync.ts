import {
  buildLibraryBackup,
  parseLibraryBackupPayload,
  restoreLibraryBackup,
  type LibraryBackupPayload,
  type LibraryBackupRestoreResult,
  type LibrisDatabase,
} from "@libris/db";
import { unzipSync, zipSync, strToU8, strFromU8 } from "fflate";

const MANIFEST_NAME = "manifest.json";
const LIBRARY_NAME = "library.json";

function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function stampFilename(exportedAt: number): string {
  const d = new Date(exportedAt);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `libris-library-${y}${m}${day}.zip`;
}

/** Build ZIP bytes for a library backup payload. */
export function encodeLibraryBackupZip(payload: LibraryBackupPayload): Uint8Array {
  const manifestJson = JSON.stringify(payload.manifest, null, 2);
  const libraryJson = JSON.stringify(
    { manifest: payload.manifest, books: payload.books },
    null,
    0,
  );
  return zipSync(
    {
      [MANIFEST_NAME]: strToU8(manifestJson),
      [LIBRARY_NAME]: strToU8(libraryJson),
    },
    { level: 6 },
  );
}

/** Parse a .zip / .libris-backup file into a validated payload. */
export function decodeLibraryBackupZip(bytes: Uint8Array): LibraryBackupPayload {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error("Could not read backup ZIP.");
  }
  const libraryBytes = files[LIBRARY_NAME] ?? files[`/${LIBRARY_NAME}`];
  if (!libraryBytes) throw new Error("Backup ZIP missing library.json.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(strFromU8(libraryBytes));
  } catch {
    throw new Error("Backup library.json is not valid JSON.");
  }
  return parseLibraryBackupPayload(parsed);
}

export interface LibraryBackupDownloadResult {
  bookCount: number;
  filename: string;
}

/** Export full library → download ZIP (file-based sync / offline backup). */
export async function downloadLibraryBackup(
  db: LibrisDatabase,
): Promise<LibraryBackupDownloadResult> {
  const payload = await buildLibraryBackup(db);
  const zip = encodeLibraryBackupZip(payload);
  const filename = stampFilename(payload.manifest.exportedAt);
  const copy = new Uint8Array(zip.byteLength);
  copy.set(zip);
  downloadBlob(filename, new Blob([copy], { type: "application/zip" }));
  return { bookCount: payload.manifest.bookCount, filename };
}

/** Restore from a user-picked backup file (replace-all library). */
export async function restoreLibraryBackupFromFile(
  db: LibrisDatabase,
  file: File,
): Promise<LibraryBackupRestoreResult> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const payload = decodeLibraryBackupZip(buf);
  return restoreLibraryBackup(db, payload);
}
