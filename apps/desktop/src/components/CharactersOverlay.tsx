import { useCallback, useEffect, useId, useMemo, useState } from "react";
import type { Book, Chapter, Character, SpoilerMode } from "@libris/core";
import { createCharacterId } from "@libris/core";
import type { BookSearchHit, LibrisDatabase } from "@libris/db";
import { Button } from "@libris/ui";
import { SpoilerControl } from "./ai-panel/SpoilerControl";
import {
  characterMentionQuery,
  characterSpoilerBound,
  fetchCharacterDossier,
  mergeCharacterProposals,
  proposeCharactersFromBook,
} from "../lib/characters";
import { loadSpoilerMode, saveSpoilerMode } from "../lib/spoilerPrefs";
import { t, tf, type AppLocale } from "../lib/locale";

interface CharactersOverlayProps {
  locale: AppLocale;
  open: boolean;
  db: LibrisDatabase;
  book: Book;
  chapters: Chapter[];
  chapterIndex: number;
  onClose: () => void;
  onJumpToHit: (hit: BookSearchHit) => void;
}

type View =
  | { kind: "list" }
  | { kind: "edit"; draft: Character; isNew: boolean }
  | { kind: "dossier"; character: Character };

export function CharactersOverlay({
  locale,
  open,
  db,
  book,
  chapters,
  chapterIndex,
  onClose,
  onJumpToHit,
}: CharactersOverlayProps) {
  const titleId = useId();
  const [spoilerMode, setSpoilerMode] = useState<SpoilerMode>(() => loadSpoilerMode());
  const [characters, setCharacters] = useState<Character[]>([]);
  const [view, setView] = useState<View>({ kind: "list" });
  const [busy, setBusy] = useState(false);
  const [busyText, setBusyText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [dossierText, setDossierText] = useState<string | null>(null);
  const [mentions, setMentions] = useState<BookSearchHit[]>([]);
  const [mentionsBusy, setMentionsBusy] = useState(false);

  const maxFirstSeen = useMemo(
    () => characterSpoilerBound(spoilerMode, chapterIndex, chapters.length),
    [spoilerMode, chapterIndex, chapters.length],
  );

  const reload = useCallback(async () => {
    const rows = await db.listCharacters(book.id, {
      maxFirstSeenChapter: maxFirstSeen,
    });
    setCharacters(rows);
  }, [db, book.id, maxFirstSeen]);

  useEffect(() => {
    if (!open) return;
    setView({ kind: "list" });
    setError(null);
    setDossierText(null);
    setMentions([]);
    void reload().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [open, reload]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (view.kind !== "list") {
          setView({ kind: "list" });
          setDossierText(null);
          setMentions([]);
          return;
        }
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, view.kind]);

  const onSpoilerChange = (mode: SpoilerMode) => {
    setSpoilerMode(mode);
    saveSpoilerMode(mode);
  };

  const extract = async () => {
    setBusy(true);
    setBusyText(t(locale, "charsExtracting"));
    setError(null);
    try {
      const proposals = await proposeCharactersFromBook(
        db,
        book,
        chapters,
        spoilerMode,
        chapterIndex,
        locale,
      );
      await mergeCharacterProposals(db, book.id, proposals);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setBusyText("");
    }
  };

  const openDossier = async (character: Character) => {
    setView({ kind: "dossier", character });
    setDossierText(character.summary?.trim() || null);
    setMentions([]);
    setError(null);
    setMentionsBusy(true);
    try {
      const maxChapter =
        spoilerMode === "book" ? undefined : characterSpoilerBound(spoilerMode, chapterIndex, chapters.length);
      const q = characterMentionQuery(character);
      const hits = await db.searchBook(book.id, q, {
        maxChapterIndex: maxChapter,
        limit: 24,
      });
      setMentions(hits);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setMentionsBusy(false);
    }
  };

  const refreshDossier = async (character: Character) => {
    setBusy(true);
    setBusyText(t(locale, "charsDossierBusy"));
    setError(null);
    try {
      const text = await fetchCharacterDossier(
        db,
        book,
        chapters,
        character,
        spoilerMode,
        chapterIndex,
        locale,
      );
      const updated: Character = {
        ...character,
        summary: text,
        updatedAt: Date.now(),
      };
      await db.upsertCharacter(updated);
      setDossierText(text);
      setView({ kind: "dossier", character: updated });
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setBusyText("");
    }
  };

  const confirmCharacter = async (character: Character) => {
    const updated = { ...character, confirmed: true, updatedAt: Date.now() };
    await db.upsertCharacter(updated);
    await reload();
    if (view.kind === "dossier") setView({ kind: "dossier", character: updated });
  };

  const saveDraft = async (draft: Character) => {
    const name = draft.name.trim();
    if (!name) {
      setError(t(locale, "charsNameRequired"));
      return;
    }
    const row: Character = {
      ...draft,
      name,
      aliases: draft.aliases.map((a) => a.trim()).filter(Boolean),
      updatedAt: Date.now(),
    };
    await db.upsertCharacter(row);
    await reload();
    setView({ kind: "list" });
  };

  const removeCharacter = async (id: string) => {
    await db.deleteCharacter(id);
    await reload();
    setView({ kind: "list" });
    setDossierText(null);
    setMentions([]);
  };

  if (!open) return null;

  const spoilerLabel =
    maxFirstSeen == null
      ? t(locale, "searchSpoilerFull")
      : tf(locale, "searchSpoilerBound", { n: maxFirstSeen + 1 });

  return (
    <div className="chars-overlay" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <button
        type="button"
        className="chars-overlay-backdrop"
        aria-label={t(locale, "close")}
        onClick={onClose}
      />
      <div className="chars-panel">
        <header className="chars-panel-head">
          <div>
            <h2 id={titleId}>{t(locale, "characters")}</h2>
            <p className="chars-spoiler-hint">{spoilerLabel}</p>
          </div>
          <button type="button" className="chars-close" onClick={onClose} aria-label={t(locale, "close")}>
            ×
          </button>
        </header>

        <div className="chars-spoiler-row">
          <SpoilerControl locale={locale} value={spoilerMode} onChange={onSpoilerChange} />
        </div>

        {error && (
          <p className="chars-error" role="alert">
            {error}
          </p>
        )}
        {busy && <p className="chars-busy">{busyText || t(locale, "busyThink")}</p>}

        {view.kind === "list" && (
          <div className="chars-body">
            <div className="chars-toolbar">
              <Button variant="ghost" disabled={busy} onClick={() => void extract()}>
                {t(locale, "charsExtract")}
              </Button>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  setView({
                    kind: "edit",
                    isNew: true,
                    draft: {
                      id: createCharacterId(),
                      bookId: book.id,
                      name: "",
                      aliases: [],
                      firstSeenChapter: chapterIndex,
                      confirmed: true,
                      createdAt: Date.now(),
                      updatedAt: Date.now(),
                    },
                  })
                }
              >
                {t(locale, "charsAdd")}
              </Button>
            </div>

            {characters.length === 0 ? (
              <p className="chars-empty">{t(locale, "charsEmpty")}</p>
            ) : (
              <ul className="chars-list">
                {characters.map((c) => (
                  <li key={c.id}>
                    <button type="button" className="chars-row" onClick={() => void openDossier(c)}>
                      <span className="chars-row-name">
                        {c.name}
                        {!c.confirmed && (
                          <span className="chars-badge">{t(locale, "charsProposed")}</span>
                        )}
                      </span>
                      <span className="chars-row-meta">
                        {tf(locale, "charsFirstSeen", { n: c.firstSeenChapter + 1 })}
                        {c.aliases.length > 0 ? ` · ${c.aliases.slice(0, 2).join(", ")}` : ""}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {view.kind === "edit" && (
          <CharacterEditForm
            locale={locale}
            draft={view.draft}
            chapterCount={Math.max(1, chapters.length)}
            onCancel={() => setView({ kind: "list" })}
            onChange={(draft) => setView({ kind: "edit", draft, isNew: view.isNew })}
            onSave={() => void saveDraft(view.draft)}
            onDelete={
              view.isNew ? undefined : () => void removeCharacter(view.draft.id)
            }
          />
        )}

        {view.kind === "dossier" && (
          <div className="chars-body chars-dossier">
            <button type="button" className="chars-back" onClick={() => setView({ kind: "list" })}>
              ← {t(locale, "charsBack")}
            </button>
            <h3 className="chars-dossier-name">{view.character.name}</h3>
            {view.character.aliases.length > 0 && (
              <p className="chars-dossier-aliases">
                {t(locale, "charsAliases")}: {view.character.aliases.join(", ")}
              </p>
            )}
            <p className="chars-row-meta">
              {tf(locale, "charsFirstSeen", { n: view.character.firstSeenChapter + 1 })}
            </p>

            <div className="chars-toolbar">
              {!view.character.confirmed && (
                <Button onClick={() => void confirmCharacter(view.character)}>
                  {t(locale, "charsConfirm")}
                </Button>
              )}
              <Button variant="ghost" disabled={busy} onClick={() => void refreshDossier(view.character)}>
                {t(locale, "charsRefreshDossier")}
              </Button>
              <Button
                variant="ghost"
                onClick={() =>
                  setView({ kind: "edit", draft: view.character, isNew: false })
                }
              >
                {t(locale, "charsEdit")}
              </Button>
            </div>

            <section className="chars-dossier-section" aria-label={t(locale, "charsKnowSoFar")}>
              <h4>{t(locale, "charsKnowSoFar")}</h4>
              {dossierText ? (
                <div className="chars-dossier-text">{dossierText}</div>
              ) : (
                <p className="chars-empty">{t(locale, "charsDossierEmpty")}</p>
              )}
            </section>

            <section className="chars-dossier-section" aria-label={t(locale, "charsMentions")}>
              <h4>{t(locale, "charsMentions")}</h4>
              {mentionsBusy && <p className="chars-busy">{t(locale, "searching")}</p>}
              {!mentionsBusy && mentions.length === 0 && (
                <p className="chars-empty">{t(locale, "charsMentionsEmpty")}</p>
              )}
              {mentions.length > 0 && (
                <ul className="chars-mentions">
                  {mentions.map((hit) => (
                    <li key={`${hit.paragraphId ?? hit.chapterId}-${hit.snippet}`}>
                      <button
                        type="button"
                        className="chars-mention"
                        onClick={() => {
                          onJumpToHit(hit);
                          onClose();
                        }}
                      >
                        <span className="chars-mention-ch">
                          {hit.chapterTitle || `Ch. ${hit.chapterIndex + 1}`}
                        </span>
                        <span className="chars-mention-snip">{hit.snippet}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

function CharacterEditForm({
  locale,
  draft,
  chapterCount,
  onChange,
  onCancel,
  onSave,
  onDelete,
}: {
  locale: AppLocale;
  draft: Character;
  chapterCount: number;
  onChange: (c: Character) => void;
  onCancel: () => void;
  onSave: () => void;
  onDelete?: () => void;
}) {
  return (
    <div className="chars-body chars-edit">
      <button type="button" className="chars-back" onClick={onCancel}>
        ← {t(locale, "charsBack")}
      </button>
      <label className="chars-field">
        <span>{t(locale, "charsName")}</span>
        <input
          value={draft.name}
          onChange={(e) => onChange({ ...draft, name: e.target.value })}
          autoFocus
        />
      </label>
      <label className="chars-field">
        <span>{t(locale, "charsAliases")}</span>
        <input
          value={draft.aliases.join(", ")}
          placeholder={t(locale, "charsAliasesHint")}
          onChange={(e) =>
            onChange({
              ...draft,
              aliases: e.target.value
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            })
          }
        />
      </label>
      <label className="chars-field">
        <span>{t(locale, "charsFirstSeenLabel")}</span>
        <input
          type="number"
          min={1}
          max={chapterCount}
          value={draft.firstSeenChapter + 1}
          onChange={(e) => {
            const n = Number(e.target.value);
            const idx = Number.isFinite(n) ? Math.max(0, Math.min(chapterCount - 1, Math.floor(n) - 1)) : 0;
            onChange({ ...draft, firstSeenChapter: idx });
          }}
        />
      </label>
      <label className="chars-check">
        <input
          type="checkbox"
          checked={draft.confirmed}
          onChange={(e) => onChange({ ...draft, confirmed: e.target.checked })}
        />
        <span>{t(locale, "charsConfirmed")}</span>
      </label>
      <div className="chars-toolbar">
        <Button onClick={onSave}>{t(locale, "charsSave")}</Button>
        {onDelete && (
          <Button variant="ghost" onClick={onDelete}>
            {t(locale, "charsDelete")}
          </Button>
        )}
      </div>
    </div>
  );
}
