import type { PropsWithChildren, ReactNode } from "react";
import { IconButton } from "@libris/ui";
import { t, type AppLocale } from "../lib/locale";
import { IconLibrary, IconMoon, IconSettings, IconStudio, IconSun } from "./shellIcons";

export type AppView = "library" | "reader" | "settings" | "studio" | "play";

interface AppShellProps {
  view: AppView;
  title?: string;
  theme: "light" | "dark";
  locale: AppLocale;
  onThemeToggle: () => void;
  onNavigate: (view: AppView) => void;
  navCollapsed?: boolean;
  contextOpen?: boolean;
  contextPanel?: ReactNode;
  headerEnd?: ReactNode;
  focusMode?: boolean;
}

export function AppShell({
  view,
  title = "Libris",
  theme,
  locale,
  onThemeToggle,
  onNavigate,
  navCollapsed = false,
  contextOpen = false,
  contextPanel,
  headerEnd,
  focusMode = false,
  children,
}: PropsWithChildren<AppShellProps>) {
  const themeLabel = theme === "dark" ? t(locale, "themeToLight") : t(locale, "themeToDark");
  const themeNavLabel = theme === "dark" ? t(locale, "light") : t(locale, "dark");

  return (
    <div
      className={`shell${focusMode ? " shell--focus" : ""}${navCollapsed ? " shell--nav-collapsed" : ""}${contextOpen ? " shell--context-open" : ""}`}
    >
      <header className="shell-header">
        <button type="button" className="shell-brand" onClick={() => onNavigate("library")}>
          <img className="shell-mark" src="/brand/web/icons/maskable/maskable-96.png" width={32} height={32} alt="" />
          <img className="classic-brand-icon" src="/brand/classic/icon.svg" alt="" />
          <span className="shell-brand-text">Libris AI</span>
        </button>
        <div className="shell-title" title={title}>
          {title}
        </div>
        <div className="shell-header-actions">
          {headerEnd}
          <IconButton aria-label={themeLabel} onClick={onThemeToggle} title={t(locale, "themeToggle")}>
            {theme === "dark" ? <IconSun /> : <IconMoon />}
          </IconButton>
        </div>
      </header>

      <div className="shell-body">
        {!focusMode && (
          <nav className="shell-nav" aria-label={t(locale, "shellNavAria")}>
            <button
              type="button"
              className="shell-nav-brand"
              onClick={() => onNavigate("library")}
            >
              <img className="shell-mark" src="/brand/web/icons/maskable/maskable-96.png" width={28} height={28} alt="" />
              <span>Libris AI</span>
            </button>

            <div className="shell-nav-primary">
              <button
                type="button"
                className={`shell-nav-item${view === "library" ? " active" : ""}`}
                aria-current={view === "library" ? "page" : undefined}
                onClick={() => onNavigate("library")}
              >
                <span className="shell-nav-icon">
                  <IconLibrary />
                </span>
                <span className="shell-nav-label">{t(locale, "library")}</span>
              </button>
              <button
                type="button"
                className={`shell-nav-item${view === "studio" ? " active" : ""}`}
                aria-current={view === "studio" ? "page" : undefined}
                onClick={() => onNavigate("studio")}
              >
                <span className="shell-nav-icon">
                  <IconStudio />
                </span>
                <span className="shell-nav-label">{t(locale, "studio")}</span>
              </button>
              <button
                type="button"
                className={`shell-nav-item${view === "play" ? " active" : ""}`}
                aria-current={view === "play" ? "page" : undefined}
                onClick={() => onNavigate("play")}
              >
                <span className="shell-nav-icon" aria-hidden="true">
                  ▷
                </span>
                <span className="shell-nav-label">Libris Play</span>
              </button>
            </div>

            <p className="shell-literary-note">{locale === "ru"
              ? view === "studio" ? "Пишите, чтобы лучше понимать мир." : view === "play" ? "Другие миры начинаются со страницы." : "Хорошие книги делают нас более человечными."
              : view === "studio" ? "Write to understand the world." : view === "play" ? "Other worlds begin on a page." : "Good books make us more human."}</p>
            <div className="shell-nav-secondary">
              <div className="shell-nav-sep" role="separator" />
              <button
                type="button"
                className="shell-nav-item shell-nav-item--secondary shell-nav-theme"
                aria-label={themeLabel}
                title={t(locale, "themeToggle")}
                onClick={onThemeToggle}
              >
                <span className="shell-nav-icon">
                  {theme === "dark" ? <IconSun /> : <IconMoon />}
                </span>
                <span className="shell-nav-label">{themeNavLabel}</span>
              </button>
              <button
                type="button"
                className={`shell-nav-item shell-nav-item--secondary${view === "settings" ? " active" : ""}`}
                aria-current={view === "settings" ? "page" : undefined}
                onClick={() => onNavigate("settings")}
              >
                <span className="shell-nav-icon">
                  <IconSettings />
                </span>
                <span className="shell-nav-label">{t(locale, "settings")}</span>
              </button>
            </div>
          </nav>
        )}

        <main className="shell-main">{children}</main>

        {contextOpen && contextPanel && (
          <aside className="shell-context" aria-label={t(locale, "shellContextAria")}>
            {contextPanel}
          </aside>
        )}
      </div>
    </div>
  );
}
