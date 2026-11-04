/** Development-only visual fixture using the real screens and an isolated read-only DB. */
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Book } from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import { AppShell, type AppView } from "./components/AppShell";
import { LibraryView } from "./components/LibraryView";
import { StudioView } from "./components/StudioView";
import { PlayView } from "./components/PlayView";
import { SettingsView } from "./components/SettingsView";
import { applyUiChrome, type UiChrome } from "./lib/uiChrome";
import "./fonts.css";
import "@libris/ui/styles.css";
import "./app.css";
import "./ice-app.css";
import "./literary-concept.css";

if (!import.meta.env.DEV) throw new Error("Development preview only");
applyUiChrome("classic");
const demoBooks: Book[] = [
  { id: "qa-1", title: "Легенда о Сонной Лощине", authors: ["Вашингтон Ирвинг"], format: "txt", importedAt: 1, updatedAt: 1 },
  { id: "qa-2", title: "Таинственный остров", authors: ["Жюль Верн"], format: "txt", importedAt: 2, updatedAt: 2 },
];
const books = new URLSearchParams(location.search).has("empty") ? [] : demoBooks;
const db = { listPlaySessions: async () => [], listCanonFacts: async () => [], search: async () => [] } as unknown as LibrisDatabase;
const noop = () => {};
function Preview() {
  const [view, setView] = useState<AppView>("library");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [uiChrome, setUiChrome] = useState<UiChrome>("classic");
  useEffect(() => { document.documentElement.setAttribute("data-theme", theme); }, [theme]);
  const title = { library: "Библиотека", studio: "Студия", play: "Libris Play", settings: "Настройки", reader: "Чтение" }[view];
  return <div className="app-root" data-theme={theme}><AppShell locale="ru" view={view} title={title} theme={theme} onNavigate={setView} onThemeToggle={() => setTheme(theme === "light" ? "dark" : "light")}>
    {view === "library" ? <LibraryView locale="ru" db={db} books={books} progressByBook={{}} importing={false} importError={null} onImport={noop} onOpenDetails={noop} onOpenSearchHit={noop} onDelete={noop} onRead={noop} onChanged={noop} />
      : view === "studio" ? <StudioView locale="ru" db={db} books={books} onLibraryChanged={noop} onOpenBook={noop} />
      : view === "play" ? <PlayView locale="ru" db={db} books={books} onSettings={() => setView("settings")} onRead={noop} />
      : <SettingsView locale="ru" onLocaleChange={noop} theme={theme} onThemeChange={setTheme} uiChrome={uiChrome} onUiChromeChange={(c) => { setUiChrome(c); applyUiChrome(c); }} readerPaper="paper" onReaderPaperChange={noop} readerFlow="paginated" onReaderFlowChange={noop} db={null} onLibraryChanged={noop} />}
  </AppShell></div>;
}
createRoot(document.getElementById("root")!).render(<Preview />);
