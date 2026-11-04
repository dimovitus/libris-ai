import { useEffect, useState } from "react";
import type { Book, ReadingProgress } from "@libris/core";
import type { BookSearchHit, LibrisDatabase } from "@libris/db";
import { IMPORT_ACCEPT } from "@libris/book-parser";
import { BookCover, Button, IconButton, Progress } from "@libris/ui";
import { formatAuthors } from "@libris/reader";
import {
  libraryBookCount,
  t,
  tf,
  type AppLocale,
} from "../lib/locale";
import {
  loadLibrarySort,
  saveLibrarySort,
  sortLibraryBooks,
  type LibrarySort,
} from "../lib/librarySort";
import { SearchOverlay, useDebouncedValue } from "./SearchOverlay";
import { ReaderContextMenu } from "./ReaderContextMenu";
import { BookCoverDialog } from "./BookCoverDialog";

interface LibraryViewProps {
  locale: AppLocale;
  db: LibrisDatabase;
  books: Book[];
  progressByBook: Record<string, ReadingProgress | null>;
  importing: boolean;
  importError: string | null;
  onImport: (files: FileList | null) => void;
  onOpenDetails: (bookId: string) => void;
  onOpenSearchHit: (hit: BookSearchHit) => void;
  onDelete: (bookId: string) => void;
  onRead: (bookId: string) => void;
  onChanged: () => void | Promise<void>;
}

const SORTS: LibrarySort[] = ["recent", "title", "progress"];

type LibrarySearchMode = "library" | "compare";

export function LibraryView({
  locale,
  db,
  books,
  progressByBook,
  importing,
  importError,
  onImport,
  onOpenDetails,
  onOpenSearchHit,
  onDelete,
  onRead,
  onChanged,
}: LibraryViewProps) {
  const [menu, setMenu] = useState<{ book: Book; x: number; y: number } | null>(null);
  const [coverBook, setCoverBook] = useState<Book | null>(null);
  const [sort, setSort] = useState<LibrarySort>(() => loadLibrarySort());
  const sorted = sortLibraryBooks(books, progressByBook, sort);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchMode, setSearchMode] = useState<LibrarySearchMode>("library");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchHits, setSearchHits] = useState<BookSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [compareBookIds, setCompareBookIds] = useState<string[]>([]);
  const debouncedSearch = useDebouncedValue(searchQuery, 240);

  const setSortMode = (next: LibrarySort) => {
    setSort(next);
    saveLibrarySort(next);
  };

  const openSearch = (mode: LibrarySearchMode) => {
    setSearchMode(mode);
    setSearchQuery("");
    setSearchHits([]);
    if (mode === "compare" && compareBookIds.length === 0 && sorted.length >= 2) {
      setCompareBookIds(sorted.slice(0, Math.min(3, sorted.length)).map((b) => b.id));
    }
    setSearchOpen(true);
  };

  const closeSearch = () => {
    setSearchOpen(false);
    setSearchQuery("");
    setSearchHits([]);
  };

  useEffect(() => {
    if (!searchOpen) return;
    const q = debouncedSearch.trim();
    if (q.length < 2) {
      setSearchHits([]);
      setSearching(false);
      return;
    }
    if (searchMode === "compare") {
      if (compareBookIds.length < 2) {
        setSearchHits([]);
        setSearching(false);
        return;
      }
    }
    let cancelled = false;
    setSearching(true);
    void (async () => {
      try {
        const hits =
          searchMode === "compare"
            ? await db.searchLibrary(q, {
                bookIds: compareBookIds,
                perBookLimit: 8,
                limit: 48,
              })
            : await db.searchLibrary(q, { limit: 50 });
        if (!cancelled) setSearchHits(hits);
      } catch {
        if (!cancelled) setSearchHits([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    searchOpen,
    debouncedSearch,
    db,
    searchMode,
    compareBookIds,
  ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key !== "f" && e.key !== "F") return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      e.preventDefault();
      setSearchMode("library");
      setSearchQuery("");
      setSearchHits([]);
      setSearchOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="library">
      <header className="library-header">
        <div>
          <h1 className="library-heading">{t(locale, "library")}</h1>
          <p className="library-sub">{libraryBookCount(locale, sorted.length)}</p>
        </div>
        <div className="library-header-actions">
          {sorted.length > 0 && (
            <>
              <div
                className="library-sort"
                role="group"
                aria-label={t(locale, "sortBy")}
              >
                {SORTS.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={sort === mode ? "active" : undefined}
                    aria-pressed={sort === mode}
                    onClick={() => setSortMode(mode)}
                  >
                    {mode === "recent"
                      ? t(locale, "sortRecent")
                      : mode === "title"
                        ? t(locale, "sortTitle")
                        : t(locale, "sortProgress")}
                  </button>
                ))}
              </div>
              <Button variant="secondary" onClick={() => openSearch("library")}>
                {t(locale, "searchLibrary")}
              </Button>
              {sorted.length >= 2 && (
                <Button variant="secondary" onClick={() => openSearch("compare")}>
                  {t(locale, "compareBooks")}
                </Button>
              )}
            </>
          )}
          <label className={`libris-btn${importing ? " is-busy" : ""}`}>
            {importing ? t(locale, "importing") : t(locale, "importBook")}
            <input
              type="file"
              accept={IMPORT_ACCEPT}
              multiple
              hidden
              disabled={importing}
              onChange={(e) => {
                void onImport(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </header>

      {importError && <p className="library-error">{importError}</p>}

      {sorted.length === 0 ? (
        <div className="library-empty">
          <div className="library-empty-card">
            <img className="library-brand-banner" src="/brand/classic/banner.svg" width={1200} height={480} alt={locale === "ru" ? "Libris AI — Больше, чем чтение" : "Libris AI — More than reading"} />
            <h2>{t(locale, "libraryEmptyTitle")}</h2>
            <p>{t(locale, "libraryEmptyBody")}</p>
            <label className="libris-btn">
              {t(locale, "importFirstBook")}
              <input
                type="file"
                accept={IMPORT_ACCEPT}
                multiple
                hidden
                onChange={(e) => {
                  void onImport(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        </div>
      ) : (
        <div className="library-grid">
          {sorted.map((book) => {
            const progress = progressByBook[book.id];
            const pct = progress?.percent ?? 0;
            return (
              <div key={book.id} className="library-item-wrap" onContextMenu={(e) => {
                e.preventDefault(); setMenu({ book, x: e.clientX, y: e.clientY });
              }}>
                <button
                  type="button"
                  className="library-item"
                  onClick={() => onOpenDetails(book.id)}
                >
                  <div className="library-cover-wrap">
                    <BookCover title={book.title} coverDataUrl={book.coverDataUrl} />
                  </div>
                  <div className="library-meta">
                    <h3>{book.title}</h3>
                    <p>{formatAuthors(book.authors)}</p>
                    <div className="library-progress-row">
                      <Progress value={pct} />
                      <span>{Math.round(pct)}%</span>
                    </div>
                  </div>
                </button>
                <IconButton
                  className="library-item-delete"
                  title={locale === "ru" ? "Действия с книгой" : "Book actions"}
                  aria-label={`${locale === "ru" ? "Действия с книгой" : "Book actions"}: ${book.title}`}
                  aria-haspopup="menu"
                  onClick={(e) => {
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    setMenu({ book, x: rect.left, y: rect.bottom });
                  }}
                >
                  ⋯
                </IconButton>
              </div>
            );
          })}
          <button type="button" className="library-add-tile" disabled={importing} onClick={() => {
            const input = document.createElement("input"); input.type = "file"; input.accept = IMPORT_ACCEPT; input.multiple = true;
            input.onchange = () => void onImport(input.files); input.click();
          }}><span aria-hidden="true">＋</span>{t(locale, "addAnotherBook")}</button>
        </div>
      )}

      {sorted.length > 0 && (
        <div className="library-footer-actions">
          <Button
            variant="secondary"
            onClick={() => {
              const input = document.createElement("input");
              input.type = "file";
              input.accept = IMPORT_ACCEPT;
              input.multiple = true;
              input.onchange = () => void onImport(input.files);
              input.click();
            }}
          >
            {t(locale, "addAnotherBook")}
          </Button>
        </div>
      )}

      {menu && <ReaderContextMenu keyboardFocus x={menu.x} y={menu.y} ariaLabel={menu.book.title} onClose={() => setMenu(null)} items={[
        { id: "read", label: locale === "ru" ? "Читать / продолжить" : "Read / continue", onSelect: () => { setMenu(null); onRead(menu.book.id); } },
        { id: "details", label: locale === "ru" ? "О книге и заметки" : "Book details and notes", onSelect: () => { setMenu(null); onOpenDetails(menu.book.id); } },
        { id: "cover", label: locale === "ru" ? "Изменить обложку…" : "Change cover…", onSelect: () => { setMenu(null); setCoverBook(menu.book); } },
        { id: "delete", separatorBefore: true, label: t(locale, "removeBook"), onSelect: () => {
          setMenu(null);
          if (window.confirm(tf(locale, "removeBookConfirm", { title: menu.book.title }))) onDelete(menu.book.id);
        } },
      ]} />}
      {coverBook && <BookCoverDialog book={coverBook} db={db} locale={locale} onClose={() => setCoverBook(null)} onSaved={onChanged} />}
      <SearchOverlay
        locale={locale}
        open={searchOpen}
        title={
          searchMode === "compare"
            ? t(locale, "compareBooks")
            : t(locale, "searchLibrary")
        }
        placeholder={
          searchMode === "compare"
            ? t(locale, "comparePlaceholder")
            : t(locale, "searchLibraryPlaceholder")
        }
        hits={searchHits}
        searching={searching}
        query={searchQuery}
        emptyLabel={
          searchMode === "compare"
            ? t(locale, "compareEmpty")
            : t(locale, "searchEmptyLibrary")
        }
        onQueryChange={setSearchQuery}
        onClose={closeSearch}
        showBookTitle={searchMode === "library"}
        compareMode={searchMode === "compare"}
        compareHint={
          searchMode === "compare" ? t(locale, "compareHint") : undefined
        }
        books={sorted.map((b) => ({ id: b.id, title: b.title }))}
        selectedBookIds={compareBookIds}
        onSelectedBookIdsChange={setCompareBookIds}
        onPick={(hit) => {
          closeSearch();
          onOpenSearchHit(hit);
        }}
      />
    </div>
  );
}
