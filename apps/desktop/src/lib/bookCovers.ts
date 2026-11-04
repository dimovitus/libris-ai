import { isTauri } from "@tauri-apps/api/core";

export interface CoverCandidate { id: number; title: string; }

async function request(url: string, signal?: AbortSignal) {
  const fetcher = isTauri() ? (await import("@tauri-apps/plugin-http")).fetch : fetch;
  const response = await fetcher(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
}

export async function findCovers(query: string, signal: AbortSignal): Promise<CoverCandidate[]> {
  const response = await request(`https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&fields=title,cover_i&limit=20`, signal);
  const data = await response.json();
  const seen = new Set<number>();
  return (Array.isArray(data.docs) ? data.docs : []).flatMap((doc: { cover_i?: number; title?: string }) => {
    if (!Number.isSafeInteger(doc.cover_i) || !doc.cover_i || doc.cover_i < 1 || seen.has(doc.cover_i)) return [];
    seen.add(doc.cover_i);
    return [{ id: doc.cover_i, title: String(doc.title ?? "") }];
  });
}

export function coverUrl(id: number) { return `https://covers.openlibrary.org/b/id/${id}-L.jpg?default=false`; }

export async function downloadCover(id: number): Promise<string> {
  const response = await request(coverUrl(id), AbortSignal.timeout(20000));
  return normalizeCover(await response.blob());
}

/** Validate and rasterize before persisting: no remote URL dependency or SVG content. */
export async function normalizeCover(file: Blob): Promise<string> {
  // Tauri HTTP may return an empty blob MIME type. Validate file signatures.
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const type = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? 'image/jpeg'
    : [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b) ? 'image/png'
    : String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP' ? 'image/webp'
    : null;
  if (!type || file.size > 8 * 1024 * 1024) {
    throw new Error("Use JPG, PNG or WebP, up to 8 MB.");
  }
  const bitmap = await createImageBitmap(new Blob([file], { type }));
  try {
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image decoding unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.88);
  } finally { bitmap.close(); }
}
