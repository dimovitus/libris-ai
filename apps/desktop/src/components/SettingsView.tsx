import { useRef, useState } from "react";
import {
  AI_PROVIDER_PRESETS,
  applyProviderPreset,
  changeAiEndpoint,
  withAiApiKey,
  loadAiSettings,
  saveAiSettings,
  settingsAreLocal,
  testAiConnection,
  type AiProviderKind,
  type AiSettings,
} from "@libris/ai";
import type { LibrisDatabase } from "@libris/db";
import { Button } from "@libris/ui";
import { ReaderTypographyControls } from "./ReaderTypographyControls";
import { loadReadingTypographyPrefs, saveReadingTypographyPrefs } from "../lib/readingTypography";
import { downloadLibraryBackup, restoreLibraryBackupFromFile } from "../lib/librarySync";
import { type AppLocale, type UiKey, t, tf } from "../lib/locale";
import {
  loadWebTranslator,
  saveWebTranslator,
  type WebTranslatorProvider,
} from "../lib/webTools";
import {
  DEFAULT_LOCAL_TRANSLATOR,
  loadLocalTranslatorSettings,
  saveLocalTranslatorSettings,
  testLocalTranslator,
  type LocalTranslatorProvider,
  type LocalTranslatorSettings,
} from "../lib/localTranslator";
import {
  STORE_BUNDLE_ID,
  STORE_MSI_SILENT_ARG,
  STORE_NSIS_SILENT_ARG,
  STORE_PUBLISHER,
  storePackagingChecklist,
} from "../lib/microsoftStore";
import type { UiChrome } from "../lib/uiChrome";

interface SettingsViewProps {
  locale: AppLocale;
  onLocaleChange: (locale: AppLocale) => void;
  theme: "light" | "dark";
  onThemeChange: (theme: "light" | "dark") => void;
  uiChrome: UiChrome;
  onUiChromeChange: (chrome: UiChrome) => void;
  readerPaper: string;
  onReaderPaperChange: (paper: string) => void;
  readerFlow: "paginated" | "scroll";
  onReaderFlowChange: (flow: "paginated" | "scroll") => void;
  db: LibrisDatabase | null;
  onLibraryChanged: () => void;
}

type SettingsCategory =
  | "general"
  | "reading"
  | "bookAi"
  | "data"
  | "about"
  | "dev";

const IS_DEV = import.meta.env.DEV;

const PAPERS: Array<{ id: string; labelKey: UiKey }> = [
  { id: "paper", labelKey: "paperWarm" },
  { id: "white", labelKey: "paperWhite" },
  { id: "cream", labelKey: "paperCream" },
  { id: "gray", labelKey: "paperGray" },
  { id: "sepia", labelKey: "paperSepia" },
  { id: "dark", labelKey: "paperDark" },
  { id: "oled", labelKey: "paperOled" },
];

const FLOW_OPTIONS = [
  { id: "paginated" as const, labelKey: "flowPaginated" as const },
  { id: "scroll" as const, labelKey: "flowScroll" as const },
];

const WEB_TRANSLATOR_OPTIONS: Array<{
  id: WebTranslatorProvider;
  labelKey: UiKey;
}> = [
  { id: "google", labelKey: "webTranslatorGoogle" },
  { id: "microsoft", labelKey: "webTranslatorMicrosoft" },
  { id: "yandex", labelKey: "webTranslatorYandex" },
];

const LOCAL_TRANSLATOR_PROVIDERS: Array<{
  id: LocalTranslatorProvider;
  labelKey: UiKey;
}> = [
  { id: "google", labelKey: "localTranslatorGoogle" },
  { id: "windows", labelKey: "localTranslatorWindows" },
  { id: "libretranslate", labelKey: "localTranslatorLibre" },
];

const PROVIDER_HINT: Record<AiProviderKind, UiKey> = {
  lmstudio: "providerHintLmstudio",
  ollama: "providerHintOllama",
  openai: "providerHintOpenai",
  gemini: "providerHintGemini",
  anthropic: "providerHintAnthropic",
  openrouter: "providerHintOpenrouter",
  groq: "providerHintGroq",
  "openai-compatible": "providerHintOpenaiCompatible",
  mock: "providerHintMock",
};

const CATEGORIES: Array<{
  id: SettingsCategory;
  labelKey: UiKey;
  devOnly?: boolean;
}> = [
  { id: "general", labelKey: "settingsCatGeneral" },
  { id: "reading", labelKey: "settingsCatReading" },
  { id: "bookAi", labelKey: "settingsCatBookAi" },
  { id: "data", labelKey: "settingsCatData" },
  { id: "about", labelKey: "settingsCatAbout" },
  { id: "dev", labelKey: "settingsCatDev", devOnly: true },
];

const APP_VERSION = "0.1.0";

export function SettingsView({
  locale,
  onLocaleChange,
  theme,
  onThemeChange,
  uiChrome,
  onUiChromeChange,
  readerPaper,
  onReaderPaperChange,
  readerFlow,
  onReaderFlowChange,
  db,
  onLibraryChanged,
}: SettingsViewProps) {
  const [category, setCategory] = useState<SettingsCategory>("general");
  const [typography, setTypography] = useState(loadReadingTypographyPrefs);
  const [webTranslator, setWebTranslator] = useState(loadWebTranslator);
  const [localTranslator, setLocalTranslator] = useState<LocalTranslatorSettings>(
    loadLocalTranslatorSettings,
  );
  const [localTranslatorTest, setLocalTranslatorTest] = useState<
    "idle" | "busy" | "ok" | "fail"
  >("idle");
  const [localTranslatorTestMsg, setLocalTranslatorTestMsg] = useState("");
  const [ai, setAi] = useState<AiSettings>(() => loadAiSettings());
  const [aiSaved, setAiSaved] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  const visibleCategories = CATEGORIES.filter((c) => !c.devOnly || IS_DEV);
  const activeCategory =
    category === "dev" && !IS_DEV ? "general" : category;

  const saveAi = (next: AiSettings, note: string) => {
    setAi(next);
    saveAiSettings(next);
    setAiSaved(note);
  };

  const pickPreset = (kind: AiProviderKind) => {
    const next = applyProviderPreset(kind);
    const name = AI_PROVIDER_PRESETS.find((p) => p.id === kind)?.label ?? kind;
    saveAi(next, tf(locale, "aiProviderSelected", { name }));
  };

  const backupLibrary = () => {
    if (!db || syncBusy) return;
    void (async () => {
      setSyncBusy(true);
      setAiSaved(null);
      try {
        const result = await downloadLibraryBackup(db);
        setAiSaved(
          tf(locale, "syncBackupDone", {
            n: result.bookCount,
            file: result.filename,
          }),
        );
      } catch (e) {
        setAiSaved(
          tf(locale, "syncFailed", {
            err: e instanceof Error ? e.message : String(e),
          }),
        );
      } finally {
        setSyncBusy(false);
      }
    })();
  };

  const onRestoreFile = (file: File | undefined) => {
    if (!db || !file || syncBusy) return;
    if (!window.confirm(t(locale, "syncRestoreConfirm"))) return;
    void (async () => {
      setSyncBusy(true);
      setAiSaved(null);
      try {
        const result = await restoreLibraryBackupFromFile(db, file);
        onLibraryChanged();
        setAiSaved(
          tf(locale, "syncRestoreDone", {
            n: result.bookCount,
            deleted: result.deletedCount,
          }),
        );
      } catch (e) {
        setAiSaved(
          tf(locale, "syncFailed", {
            err: e instanceof Error ? e.message : String(e),
          }),
        );
      } finally {
        setSyncBusy(false);
        if (restoreInputRef.current) restoreInputRef.current.value = "";
      }
    })();
  };

  const local = settingsAreLocal(ai);
  const needsKey = !local && ai.provider !== "mock";
  const providerPresets = IS_DEV
    ? AI_PROVIDER_PRESETS
    : AI_PROVIDER_PRESETS.filter((p) => p.id !== "mock");

  return (
    <div className="settings">
      <header className="settings-header">
        <h1>{t(locale, "settings")}</h1>
        <p>{t(locale, "settingsBlurb")}</p>
      </header>

      <nav className="settings-nav" aria-label={t(locale, "settingsNavAria")}>
        {visibleCategories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            className={`settings-nav-item${activeCategory === cat.id ? " active" : ""}`}
            aria-current={activeCategory === cat.id ? "page" : undefined}
            onClick={() => {
              setCategory(cat.id);
              setAiSaved(null);
            }}
          >
            {t(locale, cat.labelKey)}
          </button>
        ))}
      </nav>

      <div className="settings-panel" key={activeCategory}>
        {activeCategory === "general" && (
          <>
            <section className="settings-block">
              <h2>{t(locale, "language")}</h2>
              <p className="settings-hint">{t(locale, "languageHint")}</p>
              <div
                className="settings-row settings-locale"
                role="radiogroup"
                aria-label={t(locale, "language")}
              >
                <Button
                  variant={locale === "en" ? "primary" : "secondary"}
                  aria-checked={locale === "en"}
                  onClick={() => onLocaleChange("en")}
                >
                  {t(locale, "eng")}
                </Button>
                <Button
                  variant={locale === "ru" ? "primary" : "secondary"}
                  aria-checked={locale === "ru"}
                  onClick={() => onLocaleChange("ru")}
                >
                  {t(locale, "ru")}
                </Button>
              </div>
            </section>

            <section className="settings-block">
              <h2>{t(locale, "appTheme")}</h2>
              <div className="settings-row">
                <Button
                  variant={theme === "light" ? "primary" : "secondary"}
                  onClick={() => onThemeChange("light")}
                >
                  {t(locale, "light")}
                </Button>
                <Button
                  variant={theme === "dark" ? "primary" : "secondary"}
                  onClick={() => onThemeChange("dark")}
                >
                  {t(locale, "dark")}
                </Button>
              </div>
            </section>

            <section className="settings-block">
              <h2>{t(locale, "uiChrome")}</h2>
              <p className="settings-hint">{t(locale, "uiChromeHint")}</p>
              <div
                className="settings-row"
                role="radiogroup"
                aria-label={t(locale, "uiChrome")}
              >
                <Button
                  variant={uiChrome === "classic" ? "primary" : "secondary"}
                  aria-checked={uiChrome === "classic"}
                  onClick={() => onUiChromeChange("classic")}
                >
                  {t(locale, "uiChromeClassic")}
                </Button>
                <Button
                  variant={uiChrome === "modern" ? "primary" : "secondary"}
                  aria-checked={uiChrome === "modern"}
                  onClick={() => onUiChromeChange("modern")}
                >
                  {t(locale, "uiChromeModern")}
                </Button>
              </div>
            </section>
          </>
        )}

        {activeCategory === "reading" && (
          <>
            <section className="settings-block">
              <h2>{t(locale, "fontFamily")}</h2>
              <ReaderTypographyControls
                locale={locale}
                defaultExpanded
                overrides={typography.overrides}
                onChange={(overrides) => {
                  const next = { ...typography, overrides };
                  saveReadingTypographyPrefs(next);
                  setTypography(next);
                }}
                onResetToProfile={() => {
                  const next = { ...typography, overrides: {} };
                  saveReadingTypographyPrefs(next);
                  setTypography(next);
                }}
              />
            </section>
            <section className="settings-block">
              <h2>{t(locale, "readerPaper")}</h2>
              <p className="settings-hint">{t(locale, "readerPaperHint")}</p>
              <div className="settings-papers">
                {PAPERS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`paper-swatch${readerPaper === p.id ? " active" : ""}`}
                    data-reader-paper={p.id}
                    onClick={() => onReaderPaperChange(p.id)}
                  >
                    <span className="paper-swatch-chip" />
                    {t(locale, p.labelKey)}
                  </button>
                ))}
              </div>
            </section>

            <section className="settings-block">
              <h2>{t(locale, "webTranslator")}</h2>
              <p className="settings-hint">{t(locale, "webTranslatorHint")}</p>
              <div
                className="settings-row"
                role="radiogroup"
                aria-label={t(locale, "webTranslator")}
              >
                {WEB_TRANSLATOR_OPTIONS.map((opt) => (
                  <Button
                    key={opt.id}
                    variant={webTranslator === opt.id ? "primary" : "secondary"}
                    aria-checked={webTranslator === opt.id}
                    onClick={() => {
                      saveWebTranslator(opt.id);
                      setWebTranslator(opt.id);
                    }}
                  >
                    {t(locale, opt.labelKey)}
                  </Button>
                ))}
              </div>
            </section>

            <section className="settings-block">
              <h2>{t(locale, "localTranslator")}</h2>
              <p className="settings-hint">{t(locale, "localTranslatorHint")}</p>
              <div
                className="settings-row"
                role="radiogroup"
                aria-label={t(locale, "localTranslator")}
              >
                {LOCAL_TRANSLATOR_PROVIDERS.map((opt) => (
                  <Button
                    key={opt.id}
                    variant={localTranslator.provider === opt.id ? "primary" : "secondary"}
                    aria-checked={localTranslator.provider === opt.id}
                    onClick={() => {
                      const next = { ...localTranslator, provider: opt.id };
                      setLocalTranslator(next);
                      saveLocalTranslatorSettings(next);
                      setLocalTranslatorTest("idle");
                      setLocalTranslatorTestMsg("");
                    }}
                  >
                    {t(locale, opt.labelKey)}
                  </Button>
                ))}
              </div>
              <div className="settings-ai-fields" style={{ marginTop: "0.75rem" }}>
                {localTranslator.provider === "libretranslate" ? (
                  <>
                    <label>
                      {t(locale, "localTranslatorUrl")}
                      <input
                        value={localTranslator.baseUrl}
                        placeholder={DEFAULT_LOCAL_TRANSLATOR.baseUrl}
                        onChange={(e) => {
                          const next = { ...localTranslator, baseUrl: e.target.value };
                          setLocalTranslator(next);
                          saveLocalTranslatorSettings(next);
                          setLocalTranslatorTest("idle");
                          setLocalTranslatorTestMsg("");
                        }}
                      />
                    </label>
                    <label>
                      {t(locale, "localTranslatorApiKey")}
                      <input
                        type="password"
                        autoComplete="off"
                        value={localTranslator.apiKey}
                        onChange={(e) => {
                          const next = { ...localTranslator, apiKey: e.target.value };
                          setLocalTranslator(next);
                          saveLocalTranslatorSettings(next);
                        }}
                      />
                    </label>
                    <p className="settings-hint">
                      <code>{t(locale, "localTranslatorSetupDocker")}</code>
                    </p>
                  </>
                ) : localTranslator.provider === "windows" ? (
                  <p className="settings-hint">{t(locale, "localTranslatorWindowsHint")}</p>
                ) : (
                  <p className="settings-hint">{t(locale, "localTranslatorGoogleHint")}</p>
                )}
                <label>
                  {t(locale, "localTranslatorTarget")}
                  <select
                    value={localTranslator.targetLang}
                    onChange={(e) => {
                      const next = { ...localTranslator, targetLang: e.target.value };
                      setLocalTranslator(next);
                      saveLocalTranslatorSettings(next);
                    }}
                  >
                    <option value="">{t(locale, "localTranslatorTargetAuto")}</option>
                    <option value="ru">{t(locale, "localTranslatorTargetRu")}</option>
                    <option value="en">{t(locale, "localTranslatorTargetEn")}</option>
                  </select>
                </label>
              </div>
              <div className="settings-row" style={{ marginTop: "0.75rem" }}>
                <Button
                  variant="secondary"
                  disabled={localTranslatorTest === "busy"}
                  onClick={() => {
                    setLocalTranslatorTest("busy");
                    setLocalTranslatorTestMsg("");
                    void testLocalTranslator(localTranslator).then((r) => {
                      setLocalTranslatorTest(r.ok ? "ok" : "fail");
                      if (r.ok) {
                        setLocalTranslatorTestMsg(t(locale, "localTranslatorTestOk"));
                        return;
                      }
                      const refused =
                        /econnrefused|fetch failed|network|blocked|unreachable|failed to fetch/i.test(
                          r.message,
                        ) || r.message === "no_url";
                      const windowsMissing =
                        r.message === "windows_translator_unavailable" ||
                        r.message === "windows_translator_pair_unavailable";
                      const googleFail = /google_translate/i.test(r.message);
                      setLocalTranslatorTestMsg(
                        windowsMissing
                          ? t(locale, "localTranslatorWindowsMissing")
                          : googleFail
                            ? `${t(locale, "localTranslatorTestFail")}: Google`
                            : refused
                              ? t(locale, "localTranslatorTestDetailRefused")
                              : `${t(locale, "localTranslatorTestFail")}: ${r.message}`,
                      );
                    });
                  }}
                >
                  {t(locale, "localTranslatorTest")}
                </Button>
                {localTranslatorTest === "ok" || localTranslatorTest === "fail" ? (
                  <span className="settings-hint">{localTranslatorTestMsg}</span>
                ) : null}
              </div>
            </section>

            <section className="settings-block">
              <h2>{t(locale, "readingFlow")}</h2>
              <p className="settings-hint">{t(locale, "readingFlowHint")}</p>
              <div
                className="settings-row"
                role="radiogroup"
                aria-label={t(locale, "readingFlow")}
              >
                {FLOW_OPTIONS.map((opt) => (
                  <Button
                    key={opt.id}
                    variant={readerFlow === opt.id ? "primary" : "secondary"}
                    aria-checked={readerFlow === opt.id}
                    onClick={() => onReaderFlowChange(opt.id)}
                  >
                    {t(locale, opt.labelKey)}
                  </Button>
                ))}
              </div>
            </section>
          </>
        )}

        {activeCategory === "bookAi" && (
          <section className="settings-block">
            <h2>{t(locale, "bookAi")}</h2>
            <p className="settings-hint">{t(locale, "bookAiHint")}</p>
            <div className="settings-provider-grid">
              {providerPresets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`settings-provider-chip${ai.provider === p.id ? " active" : ""}`}
                  title={t(locale, PROVIDER_HINT[p.id])}
                  onClick={() => pickPreset(p.id)}
                >
                  <span className="settings-provider-name">{p.label}</span>
                  <span className="settings-provider-hint">
                    {t(locale, PROVIDER_HINT[p.id])}
                  </span>
                </button>
              ))}
            </div>

            {ai.provider === "lmstudio" && (
              <p className="settings-hint">{t(locale, "bookAiLmStudioHint")}</p>
            )}

            <div className="settings-ai-fields">
              <p className="settings-hint">{locale === "ru" ? "Ключ привязан к провайдеру и адресу сервиса. При смене сервиса введите его ключ заново." : "The key belongs to its provider and server address. Enter the new service’s key after switching."}</p>
              {ai.provider !== "mock" &&
                ai.provider !== "gemini" &&
                ai.provider !== "anthropic" && (
                  <label>
                    {t(locale, "aiBaseUrl")}
                    <input
                      value={ai.baseUrl ?? ""}
                      placeholder="http://127.0.0.1:1234/v1"
                      onChange={(e) => setAi((s) => changeAiEndpoint(s, e.target.value))}
                    />
                  </label>
                )}
              {(needsKey ||
                ai.provider === "gemini" ||
                ai.provider === "anthropic" ||
                !local) &&
                ai.provider !== "mock" && (
                  <label>
                    {t(locale, "aiApiKey")}
                    <input
                      type="password"
                      value={ai.apiKey ?? ""}
                      placeholder={
                        ai.provider === "gemini"
                          ? "AIza…"
                          : ai.provider === "anthropic"
                            ? "sk-ant-…"
                            : local
                              ? t(locale, "aiKeyOptionalLocal")
                              : "sk-…"
                      }
                      onChange={(e) => setAi((s) => withAiApiKey(s, e.target.value))}
                    />
                  </label>
                )}
              {ai.provider !== "mock" && (
                <label>
                  {t(locale, "aiModel")}
                  <input
                    value={ai.model ?? ""}
                    placeholder={
                      ai.provider === "lmstudio"
                        ? t(locale, "aiModelPhLmStudio")
                        : ai.provider === "gemini"
                          ? "gemini-2.0-flash"
                          : ai.provider === "anthropic"
                            ? "claude-sonnet-4-20250514"
                            : t(locale, "aiModelPhGeneric")
                    }
                    onChange={(e) => setAi((s) => ({ ...s, model: e.target.value }))}
                  />
                </label>
              )}
            </div>
            <div className="settings-row">
              <Button
                onClick={() =>
                  saveAi(
                    ai,
                    ai.provider === "mock"
                      ? t(locale, "aiSavedMock")
                      : tf(locale, "aiSavedProvider", {
                          provider: ai.provider,
                          model: ai.model || t(locale, "aiModelDefault"),
                        }),
                  )
                }
              >
                {t(locale, "aiSaveProvider")}
              </Button>
              <Button
                variant="secondary"
                disabled={testing || ai.provider === "mock"}
                onClick={() => {
                  void (async () => {
                    setTesting(true);
                    setAiSaved(null);
                    try {
                      saveAiSettings(ai);
                      const msg = await testAiConnection(ai);
                      setAiSaved(msg);
                    } catch (e) {
                      setAiSaved(e instanceof Error ? e.message : String(e));
                    } finally {
                      setTesting(false);
                    }
                  })();
                }}
              >
                {testing ? t(locale, "aiTesting") : t(locale, "aiTestConnection")}
              </Button>
            </div>
            {aiSaved && <p className="settings-saved">{aiSaved}</p>}
          </section>
        )}

        {activeCategory === "data" && (
          <section className="settings-block">
            <h2>{t(locale, "sync")}</h2>
            <p className="settings-hint">{t(locale, "syncHint")}</p>
            <p className="settings-hint settings-hint-tight">{t(locale, "syncCaveat")}</p>
            <div className="settings-row">
              <Button disabled={!db || syncBusy} onClick={backupLibrary}>
                {syncBusy ? t(locale, "syncWorking") : t(locale, "syncBackup")}
              </Button>
              <Button
                variant="secondary"
                disabled={!db || syncBusy}
                onClick={() => restoreInputRef.current?.click()}
              >
                {t(locale, "syncRestore")}
              </Button>
              <input
                ref={restoreInputRef}
                type="file"
                accept=".zip,application/zip"
                hidden
                onChange={(e) => onRestoreFile(e.target.files?.[0])}
              />
            </div>
            {aiSaved && <p className="settings-saved">{aiSaved}</p>}
          </section>
        )}

        {activeCategory === "about" && (
          <>
            <section className="settings-block settings-about">
              <h2>{t(locale, "aboutProduct")}</h2>
              <p className="settings-hint">{t(locale, "aboutBlurb")}</p>
              <p className="settings-credits-balance" role="status">
                {tf(locale, "aboutVersion", { v: APP_VERSION })}
              </p>
            </section>
            <section className="settings-block">
              <h2>{t(locale, "store")}</h2>
              <p className="settings-hint">{t(locale, "storeHint")}</p>
              <p className="settings-hint settings-hint-tight">{t(locale, "storeCaveat")}</p>
              <p className="settings-credits-balance" role="status">
                {t(locale, "storeStatusReady")}
              </p>
              <ul className="settings-store-checklist">
                {storePackagingChecklist().map((item) => {
                  const labelKey =
                    item.id === "publisher"
                      ? ("storeCheckPublisher" as const)
                      : item.id === "offlineWebView2"
                        ? ("storeCheckOffline" as const)
                        : item.id === "silentInstall"
                          ? ("storeCheckSilent" as const)
                          : ("storeCheckBundleId" as const);
                  return (
                    <li key={item.id}>
                      {item.done ? "✓ " : "○ "}
                      {t(locale, labelKey)}
                    </li>
                  );
                })}
              </ul>
              <p className="settings-hint settings-hint-tight">
                {tf(locale, "storePublisher", { name: STORE_PUBLISHER })}
              </p>
              <p className="settings-hint settings-hint-tight">
                {tf(locale, "storeBundleId", { id: STORE_BUNDLE_ID })}
              </p>
              <p className="settings-hint settings-hint-tight">
                {tf(locale, "storeSilentNsis", { arg: STORE_NSIS_SILENT_ARG })}
              </p>
              <p className="settings-hint settings-hint-tight">
                {tf(locale, "storeSilentMsi", { arg: STORE_MSI_SILENT_ARG })}
              </p>
              <p className="settings-hint settings-hint-tight">{t(locale, "storeBuildHint")}</p>
            </section>
          </>
        )}

        {activeCategory === "dev" && IS_DEV && (
          <section className="settings-block">
            <h2>{t(locale, "settingsCatDev")}</h2>
            <p className="settings-hint">{t(locale, "settingsDevHint")}</p>
          </section>
        )}
      </div>
    </div>
  );
}
