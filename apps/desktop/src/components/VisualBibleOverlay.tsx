import { useCallback, useEffect, useId, useMemo, useState } from "react";
import type { Book, Chapter, Character, VisualBible, VisualStyleId } from "@libris/core";
import { VISUAL_STYLE_IDS, isVisualStyleLocked } from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import type { VisualConsistencyIssue, VisualConsistencyResult } from "@libris/ai";
import { CREDITS_CHANGED_EVENT } from "@libris/ai";
import { Button } from "@libris/ui";
import {
  generateChapterIllustration,
  generateKeyChapterIllustrations,
  generatePortraitImage,
  keyChapterMap,
  loadVisualBible,
  lockCharacterPortrait,
  lockVisualStyle,
  parsePaletteInput,
  regenerateConsistencyIssues,
  regenerateConsistencyTarget,
  runVisualConsistencyCheck,
  styleLabelKey,
  visualCreditHintRemaining,
} from "../lib/visual";
import {
  countVisualPackAssets,
  exportIllustratedHtml,
  exportVisualAssetPack,
} from "../lib/visualPacks";
import { t, tf, type AppLocale, type UiKey } from "../lib/locale";

interface VisualBibleOverlayProps {
  locale: AppLocale;
  open: boolean;
  db: LibrisDatabase;
  book: Book;
  chapters?: Chapter[];
  chapter?: Chapter | null;
  notice?: string | null;
  onClose: () => void;
  onBibleChanged?: () => void;
}

function consistencyIssueText(locale: AppLocale, issue: VisualConsistencyIssue): string {
  if (issue.kind === "ai_flag") {
    return tf(locale, "visualConsistency_ai_flag", {
      detail: issue.detail ?? "",
    });
  }
  const key = `visualConsistency_${issue.kind}` as UiKey;
  const params = issue.params ?? {};
  return Object.entries(params).reduce(
    (s, [k, v]) => s.replaceAll(`{${k}}`, v),
    t(locale, key),
  );
}

export function VisualBibleOverlay({
  locale,
  open,
  db,
  book,
  chapters = [],
  chapter = null,
  notice,
  onClose,
  onBibleChanged,
}: VisualBibleOverlayProps) {
  const titleId = useId();
  const [bible, setBible] = useState<VisualBible | null>(null);
  const [cast, setCast] = useState<Character[]>([]);
  const [styleId, setStyleId] = useState<VisualStyleId>("semi_realistic");
  const [styleNotes, setStyleNotes] = useState("");
  const [artDirection, setArtDirection] = useState("");
  const [paletteRaw, setPaletteRaw] = useState("");
  const [portraitCharId, setPortraitCharId] = useState("");
  const [appearance, setAppearance] = useState("");
  const [clothing, setClothing] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [credits, setCredits] = useState(() => visualCreditHintRemaining());
  const [consistency, setConsistency] = useState<VisualConsistencyResult | null>(null);
  const [consistencyBusy, setConsistencyBusy] = useState(false);

  const locked = isVisualStyleLocked(bible);
  const activePortrait = bible?.characters.find((c) => c.characterId === portraitCharId);
  const chapterMap = useMemo(
    () => keyChapterMap(chapters, bible, 6),
    [chapters, bible],
  );
  const fixableIssues = useMemo(
    () => (consistency?.issues ?? []).filter((i) => i.canRegenerate),
    [consistency],
  );
  const packAssetCount = countVisualPackAssets(bible);

  const applyBible = useCallback((b: VisualBible | null) => {
    setBible(b);
    if (!b) {
      setStyleId("semi_realistic");
      setStyleNotes("");
      setArtDirection("");
      setPaletteRaw("");
      return;
    }
    setStyleId(b.styleId);
    setStyleNotes(b.styleNotes ?? "");
    setArtDirection(b.artDirection ?? "");
    setPaletteRaw((b.colorPalette ?? []).join(", "));
    setPortraitCharId((prev) => {
      const keep =
        prev && b.characters.some((c) => c.characterId === prev)
          ? prev
          : b.characters[0]?.characterId ?? "";
      const ref = b.characters.find((c) => c.characterId === keep);
      setAppearance(ref?.appearanceSummary ?? "");
      setClothing(ref?.clothingSummary ?? "");
      return keep;
    });
  }, []);

  const reload = useCallback(async () => {
    const [b, chars] = await Promise.all([
      loadVisualBible(db, book.id),
      db.listCharacters(book.id, { confirmedOnly: true }),
    ]);
    applyBible(b);
    setCast(chars);
    setPortraitCharId((prev) => {
      if (prev) return prev;
      if (b?.characters[0]) return b.characters[0].characterId;
      return chars[0]?.id ?? "";
    });
    setCredits(visualCreditHintRemaining());
  }, [db, book.id, applyBible]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setFlash(notice ?? null);
    setConsistency(null);
    void reload().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [open, reload, notice]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const refresh = () => setCredits(visualCreditHintRemaining());
    window.addEventListener(CREDITS_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(CREDITS_CHANGED_EVENT, refresh);
  }, [open]);

  const styleOptions = useMemo(
    () =>
      VISUAL_STYLE_IDS.map((id) => ({
        id,
        label: t(locale, styleLabelKey(id) as UiKey),
      })),
    [locale],
  );

  const creditLine = credits.isLocal
    ? t(locale, "visualCreditsLocal")
    : credits.limit <= 0
      ? t(locale, "visualCreditsNeedCreator")
      : !credits.allowed || credits.remaining <= 0
        ? t(locale, "visualCreditsExhausted")
        : credits.usingPack
          ? t(locale, "visualCreditsPackRemaining").replace(
              "{n}",
              String(credits.packRemaining),
            )
          : t(locale, "visualCreditsRemaining").replace(
              "{n}",
              Number.isFinite(credits.remaining) ? String(credits.remaining) : "∞",
            );

  const onLockStyle = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await lockVisualStyle(db, book.id, {
        styleId,
        styleNotes,
        artDirection,
        colorPalette: parsePaletteInput(paletteRaw),
      });
      applyBible(next);
      setConsistency(null);
      setFlash(t(locale, "visualLocked"));
      onBibleChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const onLockPortrait = async () => {
    if (!portraitCharId) {
      setError(t(locale, "visualNoCast"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const next = await lockCharacterPortrait(
        db,
        book.id,
        portraitCharId,
        appearance,
        clothing,
      );
      applyBible(next);
      setConsistency(null);
      setFlash(t(locale, "visualPortraitLocked"));
      onBibleChanged?.();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg === "appearance_required" ? t(locale, "visualAppearanceRequired") : msg);
    } finally {
      setBusy(false);
    }
  };

  const onGeneratePortrait = async () => {
    if (!portraitCharId) {
      setError(t(locale, "visualNoCast"));
      return;
    }
    if (!locked) {
      setError(t(locale, "visualSceneNeedLock"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await lockCharacterPortrait(db, book.id, portraitCharId, appearance, clothing);
      const { bible: next, image } = await generatePortraitImage(db, book.id, portraitCharId);
      applyBible(next);
      setCredits(visualCreditHintRemaining());
      setConsistency(null);
      setFlash(
        image.mocked ? t(locale, "visualPortraitMocked") : t(locale, "visualPortraitGenerated"),
      );
      onBibleChanged?.();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg === "style_lock_required") setError(t(locale, "visualSceneNeedLock"));
      else if (msg === "appearance_required") setError(t(locale, "visualAppearanceRequired"));
      else setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const onIllustrateChapter = async () => {
    if (!chapter) {
      setError(t(locale, "visualDynamicNeedChapter"));
      return;
    }
    if (!locked) {
      setError(t(locale, "visualSceneNeedLock"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { bible: next, image } = await generateChapterIllustration(db, book.id, chapter, {
        preferredLanguage: locale,
        bookTitle: book.title,
      });
      applyBible(next);
      setCredits(visualCreditHintRemaining());
      setConsistency(null);
      setFlash(
        image.mocked ? t(locale, "visualDynamicMocked") : t(locale, "visualDynamicSaved"),
      );
      onBibleChanged?.();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg === "style_lock_required") setError(t(locale, "visualSceneNeedLock"));
      else if (msg === "chapter_empty") setError(t(locale, "visualDynamicEmpty"));
      else setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const onIllustrateKeyChapters = async () => {
    if (!chapters.length) {
      setError(t(locale, "visualDynamicNeedChapter"));
      return;
    }
    if (!locked) {
      setError(t(locale, "visualSceneNeedLock"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { bible: next, generated } = await generateKeyChapterIllustrations(
        db,
        book.id,
        chapters,
        {
          preferredLanguage: locale,
          limit: 3,
        },
      );
      applyBible(next);
      setCredits(visualCreditHintRemaining());
      setConsistency(null);
      if (!generated.length) {
        setFlash(t(locale, "visualDynamicKeysDone"));
      } else {
        setFlash(
          t(locale, "visualDynamicKeysSaved").replace("{n}", String(generated.length)),
        );
      }
      onBibleChanged?.();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg === "style_lock_required") setError(t(locale, "visualSceneNeedLock"));
      else setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const onCheckConsistency = async () => {
    setConsistencyBusy(true);
    setError(null);
    try {
      const result = await runVisualConsistencyCheck(db, book.id, {
        preferredLanguage: locale,
      });
      setConsistency(result);
      if (result.ok) {
        setFlash(
          result.mocked
            ? `${t(locale, "visualConsistencyOk")} · ${t(locale, "visualConsistencyMocked")}`
            : t(locale, "visualConsistencyOk"),
        );
      } else {
        setFlash(
          t(locale, "visualConsistencyWarn").replace("{n}", String(result.issueCount)),
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setConsistencyBusy(false);
    }
  };

  const onRegenerateIssue = async (issue: VisualConsistencyIssue) => {
    setBusy(true);
    setError(null);
    try {
      const { bible: next } = await regenerateConsistencyTarget(db, book.id, issue, {
        preferredLanguage: locale,
        chapters,
      });
      applyBible(next);
      setCredits(visualCreditHintRemaining());
      setFlash(t(locale, "visualConsistencyFixed").replace("{n}", "1"));
      onBibleChanged?.();
      const result = await runVisualConsistencyCheck(db, book.id, {
        preferredLanguage: locale,
      });
      setConsistency(result);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg === "style_lock_required") setError(t(locale, "visualSceneNeedLock"));
      else if (msg === "cannot_regenerate") setError(t(locale, "visualConsistencyEmpty"));
      else setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const onFixFlagged = async () => {
    if (!fixableIssues.length) return;
    setBusy(true);
    setError(null);
    try {
      const { bible: next, fixed } = await regenerateConsistencyIssues(
        db,
        book.id,
        fixableIssues,
        {
          preferredLanguage: locale,
          chapters,
          limit: 3,
        },
      );
      if (next) applyBible(next);
      setCredits(visualCreditHintRemaining());
      setFlash(t(locale, "visualConsistencyFixed").replace("{n}", String(fixed)));
      onBibleChanged?.();
      const result = await runVisualConsistencyCheck(db, book.id, {
        preferredLanguage: locale,
      });
      setConsistency(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const onExportAssetPack = async () => {
    setBusy(true);
    setError(null);
    try {
      const { bible: next, assetCount } = await exportVisualAssetPack(db, book.id);
      applyBible(next);
      setFlash(t(locale, "visualPackZipDone").replace("{n}", String(assetCount)));
      onBibleChanged?.();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg === "style_lock_required") setError(t(locale, "visualPackNeedLock"));
      else if (msg === "pack_empty") setError(t(locale, "visualPackEmpty"));
      else setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const onExportIllustratedHtml = async () => {
    setBusy(true);
    setError(null);
    try {
      const { bible: next, assetCount } = await exportIllustratedHtml(db, book.id);
      applyBible(next);
      setFlash(t(locale, "visualPackHtmlDone").replace("{n}", String(assetCount)));
      onBibleChanged?.();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg === "style_lock_required") setError(t(locale, "visualPackNeedLock"));
      else if (msg === "pack_empty") setError(t(locale, "visualPackEmpty"));
      else setError(msg);
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  const consistencyTone = !consistency ? "" : consistency.ok ? " ok" : " warn";

  return (
    <div className="chars-overlay" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <button
        type="button"
        className="chars-overlay-backdrop"
        aria-label={t(locale, "close")}
        onClick={onClose}
      />
      <div className="chars-panel visual-panel">
        <header className="chars-panel-head">
          <div>
            <h2 id={titleId}>{t(locale, "visual")}</h2>
            <p className="chars-spoiler-hint">
              {locked ? t(locale, "visualLocked") : t(locale, "visualUnlocked")}
              {" · "}
              {t(locale, "visualBlurb")}
            </p>
          </div>
          <button type="button" className="chars-close" onClick={onClose} aria-label={t(locale, "close")}>
            ×
          </button>
        </header>

        <div className="chars-body">
          {error && (
            <p className="chars-error" role="alert">
              {error}
            </p>
          )}
          {flash && <p className="visual-flash">{flash}</p>}
          <p className="visual-credit-hint">
            {t(locale, "visualCreditsHint")}
            {" · "}
            {creditLine}
          </p>

          <section className="visual-section">
            <h3>{t(locale, "visualStyleLabel")}</h3>
            <label className="visual-field">
              <span className="visual-field-label">{t(locale, "visualStyleLabel")}</span>
              <select
                value={styleId}
                disabled={busy}
                onChange={(e) => setStyleId(e.target.value as VisualStyleId)}
              >
                {styleOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="visual-field">
              <span className="visual-field-label">{t(locale, "visualArtDirection")}</span>
              <textarea
                rows={2}
                value={artDirection}
                disabled={busy}
                placeholder={t(locale, "visualArtDirectionPh")}
                onChange={(e) => setArtDirection(e.target.value)}
              />
            </label>
            <label className="visual-field">
              <span className="visual-field-label">{t(locale, "visualStyleNotes")}</span>
              <textarea
                rows={2}
                value={styleNotes}
                disabled={busy}
                placeholder={t(locale, "visualStyleNotesPh")}
                onChange={(e) => setStyleNotes(e.target.value)}
              />
            </label>
            <label className="visual-field">
              <span className="visual-field-label">{t(locale, "visualPalette")}</span>
              <input
                type="text"
                value={paletteRaw}
                disabled={busy}
                placeholder={t(locale, "visualPalettePh")}
                onChange={(e) => setPaletteRaw(e.target.value)}
              />
            </label>
            <div className="chars-toolbar">
              <Button variant="primary" disabled={busy} onClick={() => void onLockStyle()}>
                {locked ? t(locale, "visualSaveStyle") : t(locale, "visualLockStyle")}
              </Button>
            </div>
          </section>

          <section className="visual-section">
            <h3>{t(locale, "visualConsistencyHeading")}</h3>
            <p className="chars-spoiler-hint">{t(locale, "visualConsistencyHint")}</p>
            <div className="chars-toolbar">
              <Button
                variant="primary"
                disabled={busy || consistencyBusy || !locked}
                onClick={() => void onCheckConsistency()}
              >
                {consistencyBusy
                  ? t(locale, "visualConsistencyChecking")
                  : t(locale, "visualConsistencyCheck")}
              </Button>
              {fixableIssues.length > 0 && (
                <Button
                  variant="secondary"
                  disabled={busy || consistencyBusy}
                  onClick={() => void onFixFlagged()}
                >
                  {t(locale, "visualConsistencyFixAll")}
                </Button>
              )}
            </div>
            {consistency && (
              <div
                className={`visual-consistency${consistencyTone}`}
                role="status"
                aria-live="polite"
              >
                <p className="visual-consistency-summary">
                  {consistency.ok
                    ? consistency.issues.some((i) => i.severity === "info")
                      ? t(locale, "visualConsistencyInfo")
                      : t(locale, "visualConsistencyOk")
                    : t(locale, "visualConsistencyWarn").replace(
                        "{n}",
                        String(consistency.issues.filter((i) => i.severity === "warn").length),
                      )}
                  {consistency.mocked ? ` · ${t(locale, "visualConsistencyMocked")}` : null}
                </p>
                {consistency.issues.length > 0 && (
                  <ul className="visual-consistency-list">
                    {consistency.issues.map((issue) => (
                      <li key={issue.id} className="visual-consistency-item">
                        <span>{consistencyIssueText(locale, issue)}</span>
                        {issue.canRegenerate && (
                          <Button
                            variant="ghost"
                            disabled={busy || consistencyBusy}
                            onClick={() => void onRegenerateIssue(issue)}
                          >
                            {t(locale, "visualConsistencyRegenerate")}
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>

          <section className="visual-section">
            <h3>{t(locale, "visualDynamicHeading")}</h3>
            <p className="chars-spoiler-hint">{t(locale, "visualDynamicHint")}</p>
            <div className="chars-toolbar">
              <Button
                variant="primary"
                disabled={busy || !locked || !chapter}
                onClick={() => void onIllustrateChapter()}
              >
                {t(locale, "visualDynamicThisChapter")}
              </Button>
              <Button
                variant="secondary"
                disabled={busy || !locked || chapters.length === 0}
                onClick={() => void onIllustrateKeyChapters()}
              >
                {t(locale, "visualDynamicKeyChapters")}
              </Button>
            </div>
            {chapterMap.length > 0 && (
              <ul className="visual-chapter-map" aria-label={t(locale, "visualDynamicHeading")}>
                {chapterMap.map(({ chapter: ch, illustrated, suggested }) => (
                  <li
                    key={ch.id}
                    className={
                      illustrated
                        ? "visual-chapter-map-item is-illustrated"
                        : suggested
                          ? "visual-chapter-map-item is-suggested"
                          : "visual-chapter-map-item"
                    }
                  >
                    <span className="visual-chapter-map-mark" aria-hidden>
                      {illustrated ? "▣" : suggested ? "◇" : "·"}
                    </span>
                    <span>
                      {ch.index + 1}. {ch.title}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="visual-section">
            <h3>{t(locale, "visualPortraitHeading")}</h3>
            <p className="chars-spoiler-hint">{t(locale, "visualPortraitHint")}</p>
            {cast.length === 0 ? (
              <p className="chars-empty">{t(locale, "visualNoCast")}</p>
            ) : (
              <>
                <label className="visual-field">
                  <span className="visual-field-label">{t(locale, "visualPortraitCharacter")}</span>
                  <select
                    value={portraitCharId}
                    disabled={busy}
                    onChange={(e) => {
                      const id = e.target.value;
                      setPortraitCharId(id);
                      const ref = bible?.characters.find((c) => c.characterId === id);
                      setAppearance(ref?.appearanceSummary ?? "");
                      setClothing(ref?.clothingSummary ?? "");
                    }}
                  >
                    <option value="">{t(locale, "visualPortraitNone")}</option>
                    {cast.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="visual-field">
                  <span className="visual-field-label">{t(locale, "visualAppearance")}</span>
                  <textarea
                    rows={2}
                    value={appearance}
                    disabled={busy}
                    placeholder={t(locale, "visualAppearancePh")}
                    onChange={(e) => setAppearance(e.target.value)}
                  />
                </label>
                <label className="visual-field">
                  <span className="visual-field-label">{t(locale, "visualClothing")}</span>
                  <textarea
                    rows={2}
                    value={clothing}
                    disabled={busy}
                    placeholder={t(locale, "visualClothingPh")}
                    onChange={(e) => setClothing(e.target.value)}
                  />
                </label>
                {activePortrait?.portraitAssetId && (
                  <figure className="visual-asset">
                    <img
                      src={activePortrait.portraitAssetId}
                      alt={t(locale, "visualPortraitHeading")}
                    />
                  </figure>
                )}
                <div className="chars-toolbar">
                  <Button variant="secondary" disabled={busy} onClick={() => void onLockPortrait()}>
                    {t(locale, "visualLockPortrait")}
                  </Button>
                  <Button
                    variant="primary"
                    disabled={busy || !locked || !portraitCharId}
                    onClick={() => void onGeneratePortrait()}
                  >
                    {t(locale, "visualGeneratePortrait")}
                  </Button>
                </div>
              </>
            )}
          </section>

          <section className="visual-section">
            <h3>{t(locale, "visualScenesHeading")}</h3>
            {!bible?.illustrations.length ? (
              <p className="chars-empty">{t(locale, "visualScenesEmpty")}</p>
            ) : (
              <ul className="chars-list visual-scene-list">
                {bible.illustrations.map((scene) => (
                  <li key={scene.id}>
                    <div className="visual-scene-card">
                      {scene.assetId && (
                        <figure className="visual-asset visual-asset-scene">
                          <img src={scene.assetId} alt="" />
                        </figure>
                      )}
                      <pre className="visual-scene-prompt">{scene.promptSummary}</pre>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="visual-section">
            <h3>{t(locale, "visualPacksHeading")}</h3>
            <p className="chars-spoiler-hint">{t(locale, "visualPacksHint")}</p>
            <div className="chars-toolbar">
              <Button
                variant="primary"
                disabled={busy || !locked || packAssetCount === 0}
                onClick={() => void onExportAssetPack()}
              >
                {t(locale, "visualPackExportZip")}
              </Button>
              <Button
                variant="secondary"
                disabled={busy || !locked || packAssetCount === 0}
                onClick={() => void onExportIllustratedHtml()}
              >
                {t(locale, "visualPackExportHtml")}
              </Button>
            </div>
            {bible?.exports && bible.exports.length > 0 && (
              <ul className="visual-pack-history" aria-label={t(locale, "visualPackHistory")}>
                {bible.exports.map((ex) => (
                  <li key={`${ex.kind}-${ex.exportedAt}-${ex.filename}`}>
                    <span className="visual-pack-history-kind">
                      {ex.kind === "asset_pack"
                        ? t(locale, "visualPackKindZip")
                        : t(locale, "visualPackKindHtml")}
                    </span>
                    <span className="visual-pack-history-file">{ex.filename}</span>
                    <span className="visual-pack-history-meta">
                      {ex.assetCount} · {new Date(ex.exportedAt).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
