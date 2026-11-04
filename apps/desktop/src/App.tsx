import { useCallback, useEffect, useMemo, useState } from "react";
import type { Book, Note, ReadingProgress } from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import { parseBookFile } from "@libris/book-parser";
import { loadLocale, saveLocale, t, type AppLocale } from "./lib/locale";
import { AppShell, type AppView } from "./components/AppShell";
import { BookDetailsView } from "./components/BookDetailsView";
import { LibraryView } from "./components/LibraryView";
import { ReaderView, type ReaderJumpTarget } from "./components/ReaderView";
import { SettingsView } from "./components/SettingsView";
import { StudioView } from "./components/StudioView";
import { PlayView } from "./components/PlayView";
import type { BookSearchHit } from "@libris/db";
import { applyUiChrome, loadUiChrome, saveUiChrome, type UiChrome } from "./lib/uiChrome";

async function loadDatabase(): Promise<LibrisDatabase> {
  const [{ openLibrisDatabase: openDb }, wasmMod] = await Promise.all([
    import("@libris/db"),
    import("sql.js/dist/sql-wasm.wasm?url"),
  ]);
  return openDb({
    locateFile: () => wasmMod.default,
  });
}

function loadTheme(): "light" | "dark" {
  const saved = localStorage.getItem("libris.theme");
  if (saved === "dark" || saved === "light") return saved;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export default function App() {
  const [db, setDb] = useState<LibrisDatabase | null>(null);
  const [books, setBooks] = useState<Book[]>([]);
  const [progressByBook, setProgressByBook] = useState<Record<string, ReadingProgress | null>>(
    {},
  );
  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [readerJump, setReaderJump] = useState<ReaderJumpTarget | null>(null);
  const [detailsBookId, setDetailsBookId] = useState<string | null>(null);
  const [detailsNotes, setDetailsNotes] = useState<Note[]>([]);
  const [view, setView] = useState<AppView>("library");
  const [bootError, setBootError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [theme, setTheme] = useState<"light" | "dark">(() => loadTheme());
  const [uiChrome, setUiChrome] = useState<UiChrome>(() => loadUiChrome());
  const [locale, setLocale] = useState<AppLocale>(() => loadLocale());
  const [readerPaper, setReaderPaper] = useState(
    () => localStorage.getItem("libris.readerPaper") ?? "paper",
  );
  const [readerFlow, setReaderFlow] = useState<"paginated" | "scroll">(() => {
    const raw = localStorage.getItem("libris.readerFlow");
    return raw === "paginated" || raw === "scroll" ? raw : "scroll";
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("libris.theme", theme);
  }, [theme]);

  useEffect(() => {
    applyUiChrome(uiChrome);
    saveUiChrome(uiChrome);
  }, [uiChrome]);

  useEffect(() => {
    saveLocale(locale);
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    localStorage.setItem("libris.readerPaper", readerPaper);
  }, [readerPaper]);

  useEffect(() => {
    localStorage.setItem("libris.readerFlow", readerFlow);
  }, [readerFlow]);

  useEffect(() => {
    let cancelled = false;
    let opened = false;
    const timer = window.setTimeout(() => {
      if (!cancelled && !opened) {
        setBootError(t(loadLocale(), "bootTimeout"));
      }
    }, 12000);

    (async () => {
      try {
        const database = await loadDatabase();
        if (cancelled) return;
        opened = true;
        setDb(database);
        const list = await database.listBooks();
        setBooks(list);
        const map: Record<string, ReadingProgress | null> = {};
        for (const b of list) {
          map[b.id] = await database.getProgress(b.id);
        }
        setProgressByBook(map);
        setBootError(null);
      } catch (e) {
        if (!cancelled) {
          const raw = e instanceof Error ? e.message : String(e);
          const loc = loadLocale();
          setBootError(/fts5/i.test(raw) ? t(loc, "bootErrorFts") : raw);
        }
      } finally {
        window.clearTimeout(timer);
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  const refreshBooks = useCallback(async () => {
    if (!db) return;
    const list = await db.listBooks();
    setBooks(list);
    // Sequential progress reads — avoids concurrent SQLite pool checkouts (SQLITE_BUSY).
    const map: Record<string, ReadingProgress | null> = {};
    for (const b of list) {
      map[b.id] = await db.getProgress(b.id);
    }
    setProgressByBook(map);
  }, [db]);

  const openDetails = useCallback(
    async (bookId: string) => {
      if (!db) return;
      setDetailsBookId(bookId);
      setView("library");
      const notes = await db.listNotes(bookId);
      setDetailsNotes(notes);
    },
    [db],
  );

  const onDeleteBook = useCallback(
    async (bookId: string) => {
      if (!db) return;
      await db.deleteBook(bookId);
      if (detailsBookId === bookId) {
        setDetailsBookId(null);
        setDetailsNotes([]);
      }
      if (activeBookId === bookId) setActiveBookId(null);
      await refreshBooks();
    },
    [db, detailsBookId, activeBookId, refreshBooks],
  );

  const onImportFiles = useCallback(
    async (files: FileList | null) => {
      if (!db || !files?.length) return;
      setImporting(true);
      setImportError(null);
      try {
        for (const file of Array.from(files)) {
          const buffer = await file.arrayBuffer();
          const normalized = await parseBookFile(buffer, {
            filename: file.name,
            mime: file.type,
            sourcePath: file.name,
          });
          await db.saveNormalizedBook(normalized);
        }
        await refreshBooks();
      } catch (e) {
        setImportError(e instanceof Error ? e.message : String(e));
      } finally {
        setImporting(false);
      }
    },
    [db, refreshBooks],
  );

  const onDescriptionSaved = useCallback((bookId: string, description: string) => {
    setBooks((prev) =>
      prev.map((b) => (b.id === bookId ? { ...b, description, updatedAt: Date.now() } : b)),
    );
  }, []);

  const activeBook = useMemo(
    () => books.find((b) => b.id === activeBookId) ?? null,
    [books, activeBookId],
  );

  const detailsBook = useMemo(
    () => books.find((b) => b.id === detailsBookId) ?? null,
    [books, detailsBookId],
  );

  if (bootError) {
    return (
      <div className="boot-fatal" data-theme={theme}>
        <h1>{t(locale, "bootCouldNotStart")}</h1>
        <p>{bootError}</p>
      </div>
    );
  }

  if (!db) {
    return (
      <div className="boot-screen" data-theme={theme}>
        <span className="shell-mark" aria-hidden />
        <img src="/brand/web/icons/maskable/maskable-192.png" width={96} height={96} alt="" />
        <h1>Libris AI</h1>
        <p>{t(locale, "bootOpening")}</p>
      </div>
    );
  }

  if (activeBook) {
    return (
      <div className="app-root" data-theme={theme}>
        <ReaderView
          db={db}
          book={activeBook}
          readerPaper={readerPaper}
          onReaderPaperChange={setReaderPaper}
          readerFlow={readerFlow}
          onReaderFlowChange={setReaderFlow}
          initialJump={readerJump}
          onJumpConsumed={() => setReaderJump(null)}
          onBack={async () => {
            setActiveBookId(null);
            setReaderJump(null);
            setView("library");
            await refreshBooks();
            if (detailsBookId) {
              const notes = await db.listNotes(detailsBookId);
              setDetailsNotes(notes);
            }
          }}
        />
      </div>
    );
  }

  const shellTitle =
    view === "play" ? "Libris Play" : view === "settings"
      ? t(locale, "settings")
      : view === "studio"
        ? t(locale, "studio")
        : detailsBook
          ? detailsBook.title
          : t(locale, "library");

  return (
    <div className="app-root" data-theme={theme}>
      <AppShell
        view={view}
        title={shellTitle}
        theme={theme}
        locale={locale}
        onThemeToggle={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
        onNavigate={(v) => {
          setActiveBookId(null);
          setDetailsBookId(null);
          setDetailsNotes([]);
          setView(v);
        }}
      >
        {view === "play" ? (
          <PlayView db={db} books={books} locale={locale} initialBookId={detailsBookId}
            onSettings={() => setView("settings")}
            onRead={(id) => { setReaderJump(null); setActiveBookId(id); setView("reader"); }} />
        ) : view === "settings" ? (
          <SettingsView
            locale={locale}
            onLocaleChange={setLocale}
            theme={theme}
            onThemeChange={setTheme}
            uiChrome={uiChrome}
            onUiChromeChange={setUiChrome}
            readerPaper={readerPaper}
            onReaderPaperChange={setReaderPaper}
            readerFlow={readerFlow}
            onReaderFlowChange={setReaderFlow}
            db={db}
            onLibraryChanged={() => {
              setActiveBookId(null);
              setDetailsBookId(null);
              setDetailsNotes([]);
              setReaderJump(null);
              void refreshBooks();
            }}
          />
        ) : view === "studio" ? (
          <StudioView
            locale={locale}
            db={db}
            books={books}
            onLibraryChanged={() => void refreshBooks()}
            onOpenBook={(bookId) => {
              void (async () => {
                await refreshBooks();
                setDetailsBookId(null);
                setDetailsNotes([]);
                setActiveBookId(bookId);
                setView("reader");
              })();
            }}
          />
        ) : detailsBook ? (
          <BookDetailsView
            onPlay={() => setView("play")}
            db={db}
            book={detailsBook}
            locale={locale}
            progress={progressByBook[detailsBook.id] ?? null}
            notes={detailsNotes}
            onContinue={() => {
              setActiveBookId(detailsBook.id);
              setView("reader");
            }}
            onBack={() => {
              setDetailsBookId(null);
              setDetailsNotes([]);
            }}
            onDelete={() => void onDeleteBook(detailsBook.id)}
            onDescriptionSaved={onDescriptionSaved}
            onAbridgedCreated={() => {
              void refreshBooks();
            }}
            onOpenAbridged={(bookId) => {
              void (async () => {
                await refreshBooks();
                setDetailsBookId(null);
                setDetailsNotes([]);
                setActiveBookId(bookId);
                setView("reader");
              })();
            }}
            sourceBookAvailable={
              detailsBook.origin === "abridged" && detailsBook.sourceBookId
                ? books.some((b) => b.id === detailsBook.sourceBookId)
                : undefined
            }
            onOpenSourceBook={(bookId, chapterIndex) => {
              void (async () => {
                await refreshBooks();
                setDetailsBookId(null);
                setDetailsNotes([]);
                if (typeof chapterIndex === "number") {
                  setReaderJump({ chapterIndex });
                } else {
                  setReaderJump(null);
                }
                setActiveBookId(bookId);
                setView("reader");
              })();
            }}
          />
        ) : (
          <LibraryView
            onChanged={refreshBooks}
            onRead={(id) => {
              setReaderJump(null);
              setActiveBookId(id);
              setView("reader");
            }}
            locale={locale}
            db={db}
            books={books}
            progressByBook={progressByBook}
            importing={importing}
            importError={importError}
            onImport={onImportFiles}
            onOpenDetails={(id) => void openDetails(id)}
            onOpenSearchHit={(hit: BookSearchHit) => {
              setDetailsBookId(null);
              setDetailsNotes([]);
              setReaderJump({
                chapterIndex: hit.chapterIndex,
                paragraphId: hit.paragraphId,
              });
              setActiveBookId(hit.bookId);
              setView("reader");
            }}
            onDelete={(id) => void onDeleteBook(id)}
          />
        )}
      </AppShell>
    </div>
  );
}
