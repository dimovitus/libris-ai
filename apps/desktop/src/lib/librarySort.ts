import type { Book, ReadingProgress } from "@libris/core";

export type LibrarySort = "recent" | "title" | "progress";

const KEY = "libris.librarySort";

export function loadLibrarySort(): LibrarySort {
  const raw = localStorage.getItem(KEY);
  if (raw === "recent" || raw === "title" || raw === "progress") return raw;
  return "recent";
}

export function saveLibrarySort(sort: LibrarySort): void {
  localStorage.setItem(KEY, sort);
}

export function sortLibraryBooks(
  books: Book[],
  progressByBook: Record<string, ReadingProgress | null>,
  sort: LibrarySort,
): Book[] {
  const list = [...books];
  if (sort === "title") {
    list.sort((a, b) =>
      a.title.localeCompare(b.title, undefined, { sensitivity: "base" }),
    );
    return list;
  }
  if (sort === "progress") {
    list.sort((a, b) => {
      const pa = progressByBook[a.id]?.percent ?? 0;
      const pb = progressByBook[b.id]?.percent ?? 0;
      if (pb !== pa) return pb - pa;
      return b.updatedAt - a.updatedAt;
    });
    return list;
  }
  list.sort((a, b) => b.updatedAt - a.updatedAt);
  return list;
}
