import { useCallback, useMemo, useState } from "react";
import type {
  Book,
  BookDna,
  BookPlot,
  BookVersion,
  RemixDimension,
  WorldBible,
} from "@libris/core";
import {
  createBookVersionId,
  createPlotActId,
  createPlotBeatId,
  createPlotSceneId,
  createWorldFactionId,
  createWorldPlaceId,
  createWorldRuleId,
  defaultBookPlot,
  defaultWorldBible,
  hasBookPlotContent,
  hasWorldBibleContent,
} from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import { Button } from "@libris/ui";
import {
  STUDIO_ENDINGS,
  STUDIO_GENRES,
  STUDIO_LENGTHS,
  STUDIO_POVS,
  BASIC_TONE_KEYS,
  REMIX_STYLE_PRESETS,
  REMIX_TONE_PRESETS,
  applyLengthPreset,
  applyRemixToDna,
  assembleCreatedBook,
  checkContinuityFull,
  defaultBookDna,
  fixContinuityIssues,
  generateBookPlot,
  generateChapterProse,
  generateOutline,
  generateWorldBible,
  lengthIdFromDna,
  proposeCoAuthorChoices,
  remixBookBranch,
  remixDetailLabel,
  runEditorialPass,
  type ChapterDraft,
  type CoAuthorChoice,
  type ContinuityCheckResult,
  type ContinuityEventSeed,
  type ContinuityFactSeed,
  type ContinuityIssueKind,
  type OutlineChapter,
  type RemixSpec,
  type RemixStylePresetId,
  type RemixTonePresetId,
  type StudioLengthId,
} from "@libris/creator";
import { t, tf, type AppLocale, type UiKey } from "../lib/locale";
import {
  exportCreatedBookEpub,
  exportCreatedBookMarkdown,
  loadBookTextExportHistory,
  type BookTextExportRecord,
} from "../lib/bookExport";
import {
  loadSourceContinuity,
  persistStudioCanon,
  studioAiProvider,
  studioPreferredLanguage,
} from "../lib/studio";

type StudioStep = "idea" | "dna" | "world" | "plot" | "outline" | "write" | "done";

function continuityKindLabel(locale: AppLocale, kind: ContinuityIssueKind): string {
  const key = `studioIssueKind_${kind}` as UiKey;
  return t(locale, key);
}

interface StudioViewProps {
  locale: AppLocale;
  db: LibrisDatabase;
  books: Book[];
  onOpenBook: (bookId: string) => void;
  onLibraryChanged?: () => void;
}

export function StudioView({
  locale,
  db,
  books,
  onOpenBook,
  onLibraryChanged,
}: StudioViewProps) {
  const preferredLanguage = studioPreferredLanguage(locale);

  const [step, setStep] = useState<StudioStep>("idea");
  const [title, setTitle] = useState("");
  const [premise, setPremise] = useState("");
  const [sourceBookId, setSourceBookId] = useState<string>("");
  const [dna, setDna] = useState<BookDna>(() => defaultBookDna());
  const [world, setWorld] = useState<WorldBible>(() => defaultWorldBible());
  const [plot, setPlot] = useState<BookPlot>(() => defaultBookPlot());
  const [outline, setOutline] = useState<OutlineChapter[]>([]);
  const [drafts, setDrafts] = useState<ChapterDraft[]>([]);
  const [writeIndex, setWriteIndex] = useState(0);
  const [choices, setChoices] = useState<CoAuthorChoice[] | null>(null);
  const [chosenBeat, setChosenBeat] = useState<string | null>(null);
  const [continuity, setContinuity] = useState<ContinuityCheckResult | null>(null);
  const [accumFacts, setAccumFacts] = useState<ContinuityFactSeed[]>([]);
  const [accumEvents, setAccumEvents] = useState<ContinuityEventSeed[]>([]);
  const [openThreads, setOpenThreads] = useState<string[]>([]);
  const [passNotes, setPassNotes] = useState<string[]>([]);
  const [passNotesKind, setPassNotesKind] = useState<"fix" | "editorial" | null>(null);
  const [editorialDone, setEditorialDone] = useState(false);
  const [castNames, setCastNames] = useState<string[]>([]);
  const [sourceNotes, setSourceNotes] = useState("");
  const [savedBookId, setSavedBookId] = useState<string | null>(null);
  const [rootBookId, setRootBookId] = useState<string | null>(null);
  const [versions, setVersions] = useState<BookVersion[]>([]);
  const [remixDimension, setRemixDimension] = useState<RemixDimension>("tone");
  const [remixTonePreset, setRemixTonePreset] = useState<RemixTonePresetId>("darker");
  const [remixStylePreset, setRemixStylePreset] =
    useState<RemixStylePresetId>("snappier");
  const [remixPov, setRemixPov] = useState<string>(STUDIO_POVS[1] ?? "First person");
  const [remixEnding, setRemixEnding] = useState<string>(
    STUDIO_ENDINGS[2] ?? "Tragic",
  );
  const [exportHistory, setExportHistory] = useState<BookTextExportRecord[]>([]);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyText, setBusyText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const lengthId = lengthIdFromDna(dna);
  const currentOutline = outline[writeIndex];
  const currentDraft = drafts[writeIndex];

  const stepLabel = useMemo(() => {
    const map: Record<StudioStep, string> = {
      idea: t(locale, "studioStepIdea"),
      dna: t(locale, "studioStepDna"),
      world: t(locale, "studioStepWorld"),
      plot: t(locale, "studioStepPlot"),
      outline: t(locale, "studioStepOutline"),
      write: t(locale, "studioStepWrite"),
      done: t(locale, "studioStepDone"),
    };
    return map[step];
  }, [locale, step]);

  const setTone = (key: string, value: number) => {
    setDna((d) => ({ ...d, tone: { ...d.tone, [key]: value } }));
  };

  const setLength = (id: StudioLengthId) => {
    setDna((d) => applyLengthPreset(d, id));
  };

  const runBusy = async (label: string, fn: () => Promise<void>) => {
    setBusy(true);
    setBusyText(label);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setBusyText("");
    }
  };

  const goDna = () => {
    if (!title.trim()) {
      setError(t(locale, "studioTitleRequired"));
      return;
    }
    setError(null);
    setStep("dna");
  };

  const goWorld = () => {
    setError(null);
    setStep("world");
  };

  const goPlot = () => {
    setError(null);
    setStep("plot");
  };

  const goOutline = () => {
    setError(null);
    setStep("outline");
  };

  const onGenerateWorld = () =>
    void runBusy(t(locale, "studioBusyWorld"), async () => {
      const provider = await studioAiProvider();
      const next = await generateWorldBible(provider, {
        title: title.trim(),
        premise: premise.trim(),
        dna,
        preferredLanguage,
        existing: world,
      });
      setWorld(next);
    });

  const onGeneratePlot = () =>
    void runBusy(t(locale, "studioBusyPlot"), async () => {
      const provider = await studioAiProvider();
      const next = await generateBookPlot(provider, {
        title: title.trim(),
        premise: premise.trim(),
        dna,
        preferredLanguage,
        worldBible: hasWorldBibleContent(world) ? world : undefined,
        existing: plot,
      });
      setPlot(next);
    });

  const onGenerateOutline = () =>
    void runBusy(t(locale, "studioBusyOutline"), async () => {
      const source = books.find((b) => b.id === sourceBookId) ?? null;
      const cont = await loadSourceContinuity(db, source);
      setCastNames(cont.castNames);
      setAccumFacts(cont.facts);
      setAccumEvents(cont.events);
      setSourceNotes(cont.notes);

      const provider = await studioAiProvider();
      const chapters = await generateOutline(provider, {
        title: title.trim(),
        premise: premise.trim(),
        dna,
        preferredLanguage,
        continuityNotes: cont.notes || undefined,
        worldBible: hasWorldBibleContent(world) ? world : undefined,
        bookPlot: hasBookPlotContent(plot) ? plot : undefined,
      });
      setOutline(chapters);
      setDrafts([]);
      setWriteIndex(0);
      setChoices(null);
      setChosenBeat(null);
      setContinuity(null);
      setOpenThreads([]);
      setPassNotes([]);
      setPassNotesKind(null);
      setEditorialDone(false);
    });

  const startWriting = () => {
    if (!outline.length) {
      setError(t(locale, "studioOutlineRequired"));
      return;
    }
    setError(null);
    setWriteIndex(0);
    setDrafts([]);
    setChoices(null);
    setChosenBeat(null);
    setContinuity(null);
    setPassNotes([]);
    setPassNotesKind(null);
    setEditorialDone(false);
    setStep("write");
    void loadCoAuthor(0);
  };

  const priorDigest = useCallback(
    (upTo: number) =>
      drafts
        .slice(0, upTo)
        .map((d) => `## ${d.title}\n${d.prose.slice(0, 800)}`)
        .join("\n\n"),
    [drafts],
  );

  const continuityNotesFor = useCallback(() => {
    const parts = [sourceNotes];
    if (accumFacts.length || accumEvents.length) {
      parts.push(
        accumFacts.map((f) => `- [ch ${f.chapterIndex + 1}] ${f.text}`).join("\n"),
        accumEvents.map((e) => `- [ch ${e.chapterIndex + 1}] ${e.summary}`).join("\n"),
      );
    }
    if (openThreads.length) {
      parts.push("Open threads:\n" + openThreads.map((th) => `- ${th}`).join("\n"));
    }
    return parts.filter(Boolean).join("\n");
  }, [sourceNotes, accumFacts, accumEvents, openThreads]);

  const worldForGen = hasWorldBibleContent(world) ? world : undefined;
  const plotForGen = hasBookPlotContent(plot) ? plot : undefined;

  const continuityInputFor = useCallback(
    (chapterTitle: string, chapterIndex: number, chapterProse: string) => ({
      title: title.trim(),
      chapterTitle,
      chapterIndex,
      chapterProse,
      facts: accumFacts,
      events: accumEvents,
      castNames,
      preferredLanguage,
      premise: premise.trim() || undefined,
      dna,
      worldBible: worldForGen,
      bookPlot: plotForGen,
    }),
    [
      title,
      accumFacts,
      accumEvents,
      castNames,
      preferredLanguage,
      premise,
      dna,
      worldForGen,
      plotForGen,
    ],
  );

  const mergeContinuitySeeds = (check: ContinuityCheckResult) => {
    setAccumFacts((prev) => [...prev, ...check.newFacts]);
    setAccumEvents((prev) => [...prev, ...check.newEvents]);
    if (check.openThreads.length) {
      setOpenThreads((prev) => {
        const next = [...prev];
        for (const th of check.openThreads) {
          if (!next.includes(th)) next.push(th);
        }
        return next.slice(-12);
      });
    }
  };

  const loadCoAuthor = (index: number) =>
    void runBusy(t(locale, "studioBusyCoAuthor"), async () => {
      const chapter = outline[index];
      if (!chapter) return;
      const provider = await studioAiProvider();
      const next = await proposeCoAuthorChoices(provider, {
        title: title.trim(),
        premise: premise.trim(),
        dna,
        chapter,
        chapterIndex: index,
        priorDigest: priorDigest(index),
        continuityNotes: continuityNotesFor() || undefined,
        preferredLanguage,
        worldBible: worldForGen,
        bookPlot: plotForGen,
      });
      setChoices(next);
      setChosenBeat(null);
      setContinuity(null);
      setPassNotes([]);
      setPassNotesKind(null);
      setEditorialDone(false);
    });

  const onChooseBeat = (choice: CoAuthorChoice) => {
    setChosenBeat(choice.text);
  };

  const onGenerateChapter = () =>
    void runBusy(t(locale, "studioBusyChapter"), async () => {
      const chapter = outline[writeIndex];
      if (!chapter || !chosenBeat) return;
      setContinuity(null);
      setPassNotes([]);
      setPassNotesKind(null);
      setEditorialDone(false);
      const provider = await studioAiProvider();
      const prose = await generateChapterProse(provider, {
        title: title.trim(),
        premise: premise.trim(),
        dna,
        chapter,
        chapterIndex: writeIndex,
        coAuthorBeat: chosenBeat,
        priorDigest: priorDigest(writeIndex),
        continuityNotes: continuityNotesFor() || undefined,
        preferredLanguage,
        worldBible: worldForGen,
        bookPlot: plotForGen,
      });
      const draft: ChapterDraft = {
        title: chapter.title,
        summary: chapter.summary,
        coAuthorBeat: chosenBeat,
        prose,
      };
      setDrafts((prev) => {
        const next = [...prev];
        next[writeIndex] = draft;
        return next;
      });

      const check = await checkContinuityFull(
        provider,
        continuityInputFor(chapter.title, writeIndex, prose),
      );
      setContinuity(check);
      mergeContinuitySeeds(check);
      setPassNotes([]);
      setPassNotesKind(null);
      setEditorialDone(false);
    });

  const onRecheckContinuity = () =>
    void runBusy(t(locale, "studioBusyContinuity"), async () => {
      const chapter = outline[writeIndex];
      const draft = drafts[writeIndex];
      if (!chapter || !draft?.prose) return;
      const provider = await studioAiProvider();
      const check = await checkContinuityFull(
        provider,
        continuityInputFor(chapter.title, writeIndex, draft.prose),
      );
      setContinuity(check);
    });

  const onFixContinuity = () =>
    void runBusy(t(locale, "studioBusyFixContinuity"), async () => {
      const chapter = outline[writeIndex];
      const draft = drafts[writeIndex];
      if (!chapter || !draft?.prose || !continuity?.issues.length) return;
      const provider = await studioAiProvider();
      const fixed = await fixContinuityIssues(provider, {
        ...continuityInputFor(chapter.title, writeIndex, draft.prose),
        issues: continuity.issues,
      });
      setDrafts((prev) => {
        const next = [...prev];
        const cur = next[writeIndex];
        if (!cur) return prev;
        next[writeIndex] = { ...cur, prose: fixed.prose };
        return next;
      });
      setPassNotes(fixed.notes);
      setPassNotesKind("fix");
      setEditorialDone(false);
      const check = await checkContinuityFull(
        provider,
        continuityInputFor(chapter.title, writeIndex, fixed.prose),
      );
      setContinuity(check);
    });

  const onEditorialPass = () =>
    void runBusy(t(locale, "studioBusyEditorial"), async () => {
      const chapter = outline[writeIndex];
      const draft = drafts[writeIndex];
      if (!chapter || !draft?.prose) return;
      const provider = await studioAiProvider();
      const edited = await runEditorialPass(provider, {
        title: title.trim(),
        chapterTitle: chapter.title,
        chapterIndex: writeIndex,
        chapterProse: draft.prose,
        dna,
        premise: premise.trim() || undefined,
        preferredLanguage,
        continuityNotes: continuityNotesFor() || undefined,
      });
      setDrafts((prev) => {
        const next = [...prev];
        const cur = next[writeIndex];
        if (!cur) return prev;
        next[writeIndex] = { ...cur, prose: edited.prose };
        return next;
      });
      setPassNotes(edited.notes);
      setPassNotesKind("editorial");
      setEditorialDone(true);
    });

  const onAcceptChapter = () => {
    if (!drafts[writeIndex]) return;
    if (writeIndex >= outline.length - 1) {
      setStep("done");
      return;
    }
    const next = writeIndex + 1;
    setWriteIndex(next);
    setChoices(null);
    setChosenBeat(null);
    setContinuity(null);
    setPassNotes([]);
    setPassNotesKind(null);
    setEditorialDone(false);
    void loadCoAuthor(next);
  };

  const onSave = () =>
    void runBusy(t(locale, "studioBusySave"), async () => {
      if (savedBookId) return;
      if (drafts.length < outline.length || drafts.some((d) => !d?.prose)) {
        throw new Error(t(locale, "studioChaptersIncomplete"));
      }
      const { normalized, dna: savedDna } = assembleCreatedBook({
        title: title.trim(),
        premise: premise.trim(),
        dna,
        chapters: drafts,
        origin: "created",
        language: preferredLanguage,
      });
      await db.saveNormalizedBook(normalized);
      await db.upsertBookDna(normalized.book.id, savedDna);
      if (hasWorldBibleContent(world)) {
        await db.upsertWorldBible({ ...world, bookId: normalized.book.id });
      }
      if (hasBookPlotContent(plot)) {
        await db.upsertBookPlot({ ...plot, bookId: normalized.book.id });
      }
      await persistStudioCanon(
        db,
        normalized.book.id,
        accumFacts.filter((f) => f.chapterIndex < drafts.length),
        accumEvents.filter((e) => e.chapterIndex < drafts.length),
      );
      const original: BookVersion = {
        id: createBookVersionId(),
        bookId: normalized.book.id,
        rootBookId: normalized.book.id,
        parentBookId: null,
        label: t(locale, "studioRemixOriginal"),
        createdAt: Date.now(),
      };
      await db.upsertBookVersion(original);
      setSavedBookId(normalized.book.id);
      setRootBookId(normalized.book.id);
      setVersions([original]);
      setExportHistory(loadBookTextExportHistory(normalized.book.id));
      setExportNote(null);
      // Prefer alternate POV / ending for first remix picks
      const nextPov =
        STUDIO_POVS.find((p) => p !== (dna.pov ?? "")) ?? STUDIO_POVS[0]!;
      const nextEnding =
        STUDIO_ENDINGS.find((e) => e !== (dna.ending ?? "")) ?? STUDIO_ENDINGS[0]!;
      setRemixPov(nextPov);
      setRemixEnding(nextEnding);
      onLibraryChanged?.();
    });

  const onOpenSaved = () => {
    if (savedBookId) onOpenBook(savedBookId);
  };

  const onExportMarkdown = () =>
    void runBusy(t(locale, "studioExportMd"), async () => {
      if (!savedBookId) return;
      setExportNote(null);
      try {
        const result = await exportCreatedBookMarkdown(db, savedBookId);
        setExportHistory(result.history);
        setExportNote(tf(locale, "studioExportDoneMd", { n: result.chapterCount }));
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        throw new Error(
          msg === "export_empty"
            ? t(locale, "studioExportEmpty")
            : t(locale, "studioExportFailed"),
        );
      }
    });

  const onExportEpub = () =>
    void runBusy(t(locale, "studioExportEpub"), async () => {
      if (!savedBookId) return;
      setExportNote(null);
      try {
        const result = await exportCreatedBookEpub(db, savedBookId);
        setExportHistory(result.history);
        setExportNote(tf(locale, "studioExportDoneEpub", { n: result.chapterCount }));
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        throw new Error(
          msg === "export_empty"
            ? t(locale, "studioExportEmpty")
            : t(locale, "studioExportFailed"),
        );
      }
    });

  const buildRemixSpec = (): RemixSpec => {
    switch (remixDimension) {
      case "tone": {
        const preset = REMIX_TONE_PRESETS[remixTonePreset];
        return {
          dimension: "tone",
          toneShift: { ...preset.shift },
          detailLabel: preset.label,
        };
      }
      case "style": {
        const preset = REMIX_STYLE_PRESETS[remixStylePreset];
        return {
          dimension: "style",
          writingShift: { ...preset.shift },
          detailLabel: preset.label,
        };
      }
      case "pov":
        return {
          dimension: "pov",
          pov: remixPov,
          detailLabel: remixPov,
        };
      case "ending":
        return {
          dimension: "ending",
          ending: remixEnding,
          detailLabel: remixEnding,
        };
      default:
        return { dimension: "tone", toneShift: { ...REMIX_TONE_PRESETS.darker.shift } };
    }
  };

  const onRemixBranch = () =>
    void runBusy(t(locale, "studioBusyRemix"), async () => {
      if (!savedBookId || !drafts.length) return;
      const root = rootBookId ?? savedBookId;
      const spec = buildRemixSpec();
      const detail = remixDetailLabel(spec);
      // Avoid duplicate identical branches on the same root
      if (
        versions.some(
          (v) =>
            v.remixDimension === spec.dimension &&
            (v.remixDetail ?? v.label) === detail,
        )
      ) {
        return;
      }
      const provider = await studioAiProvider();
      const remixedChapters = await remixBookBranch(provider, {
        title: title.trim(),
        premise: premise.trim(),
        dna,
        chapters: drafts,
        preferredLanguage,
        spec,
      });
      const shifted = applyRemixToDna(dna, spec);
      const { normalized, dna: savedDna } = assembleCreatedBook({
        title: `${title.trim()} (${detail})`,
        premise: premise.trim(),
        dna: shifted,
        chapters: remixedChapters,
        origin: "remixed",
        language: preferredLanguage,
        remixedFromTitle: title.trim(),
      });
      await db.saveNormalizedBook(normalized);
      await db.upsertBookDna(normalized.book.id, savedDna);
      if (hasWorldBibleContent(world)) {
        await db.upsertWorldBible({ ...world, bookId: normalized.book.id });
      }
      if (hasBookPlotContent(plot)) {
        await db.upsertBookPlot({ ...plot, bookId: normalized.book.id });
      }
      const branch: BookVersion = {
        id: createBookVersionId(),
        bookId: normalized.book.id,
        rootBookId: root,
        parentBookId: savedBookId,
        label: detail,
        remixDimension: spec.dimension,
        remixDetail: detail,
        createdAt: Date.now(),
      };
      await db.upsertBookVersion(branch);
      const next = await db.listBookVersions(root);
      setVersions(next);
      setRootBookId(root);
      onLibraryChanged?.();
      onOpenBook(normalized.book.id);
    });

  const onReset = () => {
    setStep("idea");
    setTitle("");
    setPremise("");
    setSourceBookId("");
    setDna(defaultBookDna());
    setWorld(defaultWorldBible());
    setPlot(defaultBookPlot());
    setOutline([]);
    setDrafts([]);
    setWriteIndex(0);
    setChoices(null);
    setChosenBeat(null);
    setContinuity(null);
    setAccumFacts([]);
    setAccumEvents([]);
    setOpenThreads([]);
    setPassNotes([]);
    setPassNotesKind(null);
    setEditorialDone(false);
    setCastNames([]);
    setSourceNotes("");
    setSavedBookId(null);
    setRootBookId(null);
    setVersions([]);
    setExportHistory([]);
    setExportNote(null);
    setRemixDimension("tone");
    setRemixTonePreset("darker");
    setRemixStylePreset("snappier");
    setRemixPov(STUDIO_POVS[1] ?? "First person");
    setRemixEnding(STUDIO_ENDINGS[2] ?? "Tragic");
    setError(null);
  };

  return (
    <div className="studio">
      <header className="studio-header">
        <div>
          <p className="studio-kicker">{t(locale, "studio")}</p>
          <h1>{t(locale, "studioTitle")}</h1>
          <p className="studio-sub">{t(locale, "studioBlurb")}</p>
        </div>
        <div className="studio-step-pill" aria-live="polite">
          {stepLabel}
        </div>
      </header>

      <nav className="studio-steps" aria-label={t(locale, "studioStepsAria")}>
        {(
          [
            ["idea", t(locale, "studioStepIdea")],
            ["dna", t(locale, "studioStepDna")],
            ["world", t(locale, "studioStepWorld")],
            ["plot", t(locale, "studioStepPlot")],
            ["outline", t(locale, "studioStepOutline")],
            ["write", t(locale, "studioStepWrite")],
            ["done", t(locale, "studioStepDone")],
          ] as const
        ).map(([id, label]) => (
          <span
            key={id}
            className={`studio-step-dot${step === id ? " active" : ""}${
              stepOrder(step) > stepOrder(id) ? " done" : ""
            }`}
          >
            {label}
          </span>
        ))}
      </nav>

      {error && <p className="studio-error">{error}</p>}
      {busy && <p className="studio-busy">{busyText || t(locale, "absorbing")}</p>}

      {step === "idea" && (
        <section className="studio-panel">
          <h2>{t(locale, "studioIdeaHeading")}</h2>
          <p className="studio-hint">{t(locale, "studioIdeaHint")}</p>
          <label className="studio-field">
            <span>{t(locale, "studioBookTitle")}</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t(locale, "studioBookTitlePh")}
              disabled={busy}
            />
          </label>
          <label className="studio-field">
            <span>{t(locale, "studioPremise")}</span>
            <textarea
              value={premise}
              onChange={(e) => setPremise(e.target.value)}
              placeholder={t(locale, "studioPremisePh")}
              rows={4}
              disabled={busy}
            />
          </label>
          <label className="studio-field">
            <span>{t(locale, "studioSourceBook")}</span>
            <select
              value={sourceBookId}
              onChange={(e) => setSourceBookId(e.target.value)}
              disabled={busy}
            >
              <option value="">{t(locale, "studioSourceNone")}</option>
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </select>
            <span className="studio-field-hint">{t(locale, "studioSourceHint")}</span>
          </label>
          <div className="studio-actions">
            <Button type="button" onClick={goDna} disabled={busy}>
              {t(locale, "studioContinue")}
            </Button>
          </div>
        </section>
      )}

      {step === "dna" && (
        <section className="studio-panel">
          <h2>{t(locale, "studioDnaHeading")}</h2>
          <p className="studio-hint">{t(locale, "studioDnaHint")}</p>

          <div className="studio-field">
            <span>{t(locale, "studioGenre")}</span>
            <div className="studio-chips">
              {STUDIO_GENRES.map((g) => {
                const active = dna.genres[0] === g;
                return (
                  <button
                    key={g}
                    type="button"
                    className={`studio-chip${active ? " active" : ""}`}
                    onClick={() => setDna((d) => ({ ...d, genres: [g] }))}
                    disabled={busy}
                  >
                    {g}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="studio-field">
            <span>{t(locale, "studioLength")}</span>
            <div className="studio-chips">
              {(Object.keys(STUDIO_LENGTHS) as StudioLengthId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`studio-chip${lengthId === id ? " active" : ""}`}
                  onClick={() => setLength(id)}
                  disabled={busy}
                >
                  {id === "short_story"
                    ? t(locale, "studioLengthShort")
                    : t(locale, "studioLengthNovella")}
                </button>
              ))}
            </div>
          </div>

          <div className="studio-field">
            <span>{t(locale, "studioEnding")}</span>
            <div className="studio-chips">
              {STUDIO_ENDINGS.map((ending) => (
                <button
                  key={ending}
                  type="button"
                  className={`studio-chip${dna.ending === ending ? " active" : ""}`}
                  onClick={() => setDna((d) => ({ ...d, ending }))}
                  disabled={busy}
                >
                  {ending}
                </button>
              ))}
            </div>
          </div>

          <div className="studio-meters">
            {BASIC_TONE_KEYS.map((key) => (
              <label key={key} className="studio-meter">
                <span className="studio-meter-label">
                  {toneLabel(locale, key)}
                  <em>{Math.round(dna.tone[key] ?? 50)}</em>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={dna.tone[key] ?? 50}
                  onChange={(e) => setTone(key, Number(e.target.value))}
                  disabled={busy}
                />
              </label>
            ))}
          </div>

          <div className="studio-actions">
            <Button type="button" variant="secondary" onClick={() => setStep("idea")} disabled={busy}>
              {t(locale, "studioBack")}
            </Button>
            <Button type="button" onClick={goWorld} disabled={busy}>
              {t(locale, "studioContinue")}
            </Button>
          </div>
        </section>
      )}

      {step === "world" && (
        <section className="studio-panel">
          <h2>{t(locale, "studioWorldHeading")}</h2>
          <p className="studio-hint">{t(locale, "studioWorldHint")}</p>
          <div className="studio-actions">
            <Button type="button" onClick={onGenerateWorld} disabled={busy}>
              {hasWorldBibleContent(world)
                ? t(locale, "studioRegenerateWorld")
                : t(locale, "studioGenerateWorld")}
            </Button>
          </div>

          <label className="studio-field">
            <span>{t(locale, "studioWorldSummary")}</span>
            <textarea
              value={world.summary}
              onChange={(e) => setWorld((w) => ({ ...w, summary: e.target.value }))}
              rows={3}
              disabled={busy}
              placeholder={t(locale, "studioWorldSummaryPh")}
            />
          </label>

          <label className="studio-field">
            <span>{t(locale, "studioWorldSystems")}</span>
            <textarea
              value={world.systems ?? ""}
              onChange={(e) =>
                setWorld((w) => ({ ...w, systems: e.target.value || undefined }))
              }
              rows={2}
              disabled={busy}
              placeholder={t(locale, "studioWorldSystemsPh")}
            />
          </label>

          <label className="studio-field">
            <span>{t(locale, "studioWorldHistory")}</span>
            <textarea
              value={world.history ?? ""}
              onChange={(e) =>
                setWorld((w) => ({ ...w, history: e.target.value || undefined }))
              }
              rows={2}
              disabled={busy}
              placeholder={t(locale, "studioWorldHistoryPh")}
            />
          </label>

          <div className="studio-world-block">
            <div className="studio-world-block-head">
              <h3 className="studio-subhead">{t(locale, "studioWorldPlaces")}</h3>
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  setWorld((w) => ({
                    ...w,
                    places: [
                      ...w.places,
                      { id: createWorldPlaceId(), name: "", summary: "" },
                    ],
                  }))
                }
              >
                {t(locale, "studioWorldAddPlace")}
              </Button>
            </div>
            {world.places.map((place, i) => (
              <div key={place.id} className="studio-world-row">
                <input
                  value={place.name}
                  placeholder={t(locale, "studioWorldPlaceName")}
                  disabled={busy}
                  onChange={(e) => {
                    const name = e.target.value;
                    setWorld((w) => ({
                      ...w,
                      places: w.places.map((p, idx) =>
                        idx === i ? { ...p, name } : p,
                      ),
                    }));
                  }}
                />
                <textarea
                  value={place.summary}
                  rows={2}
                  placeholder={t(locale, "studioWorldPlaceSummary")}
                  disabled={busy}
                  onChange={(e) => {
                    const summary = e.target.value;
                    setWorld((w) => ({
                      ...w,
                      places: w.places.map((p, idx) =>
                        idx === i ? { ...p, summary } : p,
                      ),
                    }));
                  }}
                />
                <button
                  type="button"
                  className="studio-world-remove"
                  disabled={busy}
                  onClick={() =>
                    setWorld((w) => ({
                      ...w,
                      places: w.places.filter((_, idx) => idx !== i),
                    }))
                  }
                >
                  {t(locale, "studioWorldRemove")}
                </button>
              </div>
            ))}
          </div>

          <div className="studio-world-block">
            <div className="studio-world-block-head">
              <h3 className="studio-subhead">{t(locale, "studioWorldFactions")}</h3>
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  setWorld((w) => ({
                    ...w,
                    factions: [
                      ...w.factions,
                      { id: createWorldFactionId(), name: "", summary: "" },
                    ],
                  }))
                }
              >
                {t(locale, "studioWorldAddFaction")}
              </Button>
            </div>
            {world.factions.map((faction, i) => (
              <div key={faction.id} className="studio-world-row">
                <input
                  value={faction.name}
                  placeholder={t(locale, "studioWorldFactionName")}
                  disabled={busy}
                  onChange={(e) => {
                    const name = e.target.value;
                    setWorld((w) => ({
                      ...w,
                      factions: w.factions.map((f, idx) =>
                        idx === i ? { ...f, name } : f,
                      ),
                    }));
                  }}
                />
                <textarea
                  value={faction.summary}
                  rows={2}
                  placeholder={t(locale, "studioWorldFactionSummary")}
                  disabled={busy}
                  onChange={(e) => {
                    const summary = e.target.value;
                    setWorld((w) => ({
                      ...w,
                      factions: w.factions.map((f, idx) =>
                        idx === i ? { ...f, summary } : f,
                      ),
                    }));
                  }}
                />
                <input
                  value={faction.agenda ?? ""}
                  placeholder={t(locale, "studioWorldFactionAgenda")}
                  disabled={busy}
                  onChange={(e) => {
                    const agenda = e.target.value;
                    setWorld((w) => ({
                      ...w,
                      factions: w.factions.map((f, idx) =>
                        idx === i ? { ...f, agenda: agenda || undefined } : f,
                      ),
                    }));
                  }}
                />
                <button
                  type="button"
                  className="studio-world-remove"
                  disabled={busy}
                  onClick={() =>
                    setWorld((w) => ({
                      ...w,
                      factions: w.factions.filter((_, idx) => idx !== i),
                    }))
                  }
                >
                  {t(locale, "studioWorldRemove")}
                </button>
              </div>
            ))}
          </div>

          <div className="studio-world-block">
            <div className="studio-world-block-head">
              <h3 className="studio-subhead">{t(locale, "studioWorldRules")}</h3>
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  setWorld((w) => ({
                    ...w,
                    rules: [
                      ...w.rules,
                      { id: createWorldRuleId(), text: "", locked: true },
                    ],
                  }))
                }
              >
                {t(locale, "studioWorldAddRule")}
              </Button>
            </div>
            <p className="studio-field-hint">{t(locale, "studioWorldRulesHint")}</p>
            {world.rules.map((rule, i) => (
              <div key={rule.id} className="studio-world-row studio-world-rule">
                <textarea
                  value={rule.text}
                  rows={2}
                  placeholder={t(locale, "studioWorldRuleText")}
                  disabled={busy}
                  onChange={(e) => {
                    const text = e.target.value;
                    setWorld((w) => ({
                      ...w,
                      rules: w.rules.map((r, idx) =>
                        idx === i ? { ...r, text, locked: true } : r,
                      ),
                    }));
                  }}
                />
                <label className="studio-world-lock">
                  <input
                    type="checkbox"
                    checked={Boolean(rule.locked)}
                    disabled={busy}
                    onChange={(e) => {
                      const locked = e.target.checked;
                      setWorld((w) => ({
                        ...w,
                        rules: w.rules.map((r, idx) =>
                          idx === i ? { ...r, locked: locked || undefined } : r,
                        ),
                      }));
                    }}
                  />
                  {t(locale, "studioWorldRuleLock")}
                </label>
                <button
                  type="button"
                  className="studio-world-remove"
                  disabled={busy}
                  onClick={() =>
                    setWorld((w) => ({
                      ...w,
                      rules: w.rules.filter((_, idx) => idx !== i),
                    }))
                  }
                >
                  {t(locale, "studioWorldRemove")}
                </button>
              </div>
            ))}
          </div>

          <div className="studio-actions">
            <Button type="button" variant="secondary" onClick={() => setStep("dna")} disabled={busy}>
              {t(locale, "studioBack")}
            </Button>
            <Button type="button" onClick={goPlot} disabled={busy}>
              {t(locale, "studioContinue")}
            </Button>
          </div>
        </section>
      )}

      {step === "plot" && (
        <section className="studio-panel">
          <h2>{t(locale, "studioPlotHeading")}</h2>
          <p className="studio-hint">{t(locale, "studioPlotHint")}</p>
          <div className="studio-actions">
            <Button type="button" onClick={onGeneratePlot} disabled={busy}>
              {hasBookPlotContent(plot)
                ? t(locale, "studioRegeneratePlot")
                : t(locale, "studioGeneratePlot")}
            </Button>
          </div>

          <label className="studio-field">
            <span>{t(locale, "studioPlotSummary")}</span>
            <textarea
              value={plot.summary}
              onChange={(e) => setPlot((p) => ({ ...p, summary: e.target.value }))}
              rows={2}
              placeholder={t(locale, "studioPlotSummaryPh")}
              disabled={busy}
            />
          </label>

          <div className="studio-world-block">
            <div className="studio-world-block-head">
              <h3 className="studio-subhead">{t(locale, "studioPlotActs")}</h3>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                setPlot((p) => ({
                  ...p,
                  acts: [
                    ...p.acts,
                    {
                      id: createPlotActId(),
                      title: "",
                      summary: "",
                      scenes: [],
                    },
                  ],
                }))
              }
            >
              {t(locale, "studioPlotAddAct")}
            </Button>
          </div>

          {plot.acts.map((act, ai) => (
            <div key={act.id} className="studio-plot-act">
              <div className="studio-world-row">
                <input
                  value={act.title}
                  placeholder={t(locale, "studioPlotActTitle")}
                  disabled={busy}
                  onChange={(e) => {
                    const titleVal = e.target.value;
                    setPlot((p) => ({
                      ...p,
                      acts: p.acts.map((a, idx) =>
                        idx === ai ? { ...a, title: titleVal } : a,
                      ),
                    }));
                  }}
                />
                <textarea
                  value={act.summary}
                  rows={2}
                  placeholder={t(locale, "studioPlotActSummary")}
                  disabled={busy}
                  onChange={(e) => {
                    const summary = e.target.value;
                    setPlot((p) => ({
                      ...p,
                      acts: p.acts.map((a, idx) =>
                        idx === ai ? { ...a, summary } : a,
                      ),
                    }));
                  }}
                />
                <div className="studio-plot-act-actions">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      setPlot((p) => ({
                        ...p,
                        acts: p.acts.map((a, idx) =>
                          idx === ai
                            ? {
                                ...a,
                                scenes: [
                                  ...a.scenes,
                                  {
                                    id: createPlotSceneId(),
                                    title: "",
                                    beats: [],
                                  },
                                ],
                              }
                            : a,
                        ),
                      }))
                    }
                  >
                    {t(locale, "studioPlotAddScene")}
                  </Button>
                  <button
                    type="button"
                    className="studio-world-remove"
                    disabled={busy}
                    onClick={() =>
                      setPlot((p) => ({
                        ...p,
                        acts: p.acts.filter((_, idx) => idx !== ai),
                      }))
                    }
                  >
                    {t(locale, "studioPlotRemoveAct")}
                  </button>
                </div>
              </div>

              {act.scenes.map((scene, si) => (
                <div key={scene.id} className="studio-plot-scene">
                  <div className="studio-world-row">
                    <input
                      value={scene.title}
                      placeholder={t(locale, "studioPlotSceneTitle")}
                      disabled={busy}
                      onChange={(e) => {
                        const titleVal = e.target.value;
                        setPlot((p) => ({
                          ...p,
                          acts: p.acts.map((a, aIdx) =>
                            aIdx !== ai
                              ? a
                              : {
                                  ...a,
                                  scenes: a.scenes.map((s, sIdx) =>
                                    sIdx === si ? { ...s, title: titleVal } : s,
                                  ),
                                },
                          ),
                        }));
                      }}
                    />
                    <div className="studio-plot-scene-grid">
                      <input
                        value={scene.goal ?? ""}
                        placeholder={t(locale, "studioPlotSceneGoal")}
                        disabled={busy}
                        onChange={(e) => {
                          const goal = e.target.value || undefined;
                          setPlot((p) => ({
                            ...p,
                            acts: p.acts.map((a, aIdx) =>
                              aIdx !== ai
                                ? a
                                : {
                                    ...a,
                                    scenes: a.scenes.map((s, sIdx) =>
                                      sIdx === si ? { ...s, goal } : s,
                                    ),
                                  },
                            ),
                          }));
                        }}
                      />
                      <input
                        value={scene.conflict ?? ""}
                        placeholder={t(locale, "studioPlotSceneConflict")}
                        disabled={busy}
                        onChange={(e) => {
                          const conflict = e.target.value || undefined;
                          setPlot((p) => ({
                            ...p,
                            acts: p.acts.map((a, aIdx) =>
                              aIdx !== ai
                                ? a
                                : {
                                    ...a,
                                    scenes: a.scenes.map((s, sIdx) =>
                                      sIdx === si ? { ...s, conflict } : s,
                                    ),
                                  },
                            ),
                          }));
                        }}
                      />
                      <input
                        value={scene.turningPoint ?? ""}
                        placeholder={t(locale, "studioPlotSceneTurn")}
                        disabled={busy}
                        onChange={(e) => {
                          const turningPoint = e.target.value || undefined;
                          setPlot((p) => ({
                            ...p,
                            acts: p.acts.map((a, aIdx) =>
                              aIdx !== ai
                                ? a
                                : {
                                    ...a,
                                    scenes: a.scenes.map((s, sIdx) =>
                                      sIdx === si ? { ...s, turningPoint } : s,
                                    ),
                                  },
                            ),
                          }));
                        }}
                      />
                      <input
                        value={scene.outcome ?? ""}
                        placeholder={t(locale, "studioPlotSceneOutcome")}
                        disabled={busy}
                        onChange={(e) => {
                          const outcome = e.target.value || undefined;
                          setPlot((p) => ({
                            ...p,
                            acts: p.acts.map((a, aIdx) =>
                              aIdx !== ai
                                ? a
                                : {
                                    ...a,
                                    scenes: a.scenes.map((s, sIdx) =>
                                      sIdx === si ? { ...s, outcome } : s,
                                    ),
                                  },
                            ),
                          }));
                        }}
                      />
                    </div>
                    <label className="studio-field studio-plot-chapter">
                      <span>{t(locale, "studioPlotChapterIndex")}</span>
                      <input
                        type="number"
                        min={1}
                        max={12}
                        value={
                          typeof scene.chapterIndex === "number"
                            ? scene.chapterIndex + 1
                            : ""
                        }
                        placeholder="—"
                        disabled={busy}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          const chapterIndex =
                            raw === ""
                              ? undefined
                              : Math.max(0, Math.floor(Number(raw)) - 1);
                          setPlot((p) => ({
                            ...p,
                            acts: p.acts.map((a, aIdx) =>
                              aIdx !== ai
                                ? a
                                : {
                                    ...a,
                                    scenes: a.scenes.map((s, sIdx) =>
                                      sIdx === si
                                        ? {
                                            ...s,
                                            chapterIndex: Number.isFinite(chapterIndex)
                                              ? chapterIndex
                                              : undefined,
                                          }
                                        : s,
                                    ),
                                  },
                            ),
                          }));
                        }}
                      />
                    </label>

                    <div className="studio-plot-beats">
                      <div className="studio-world-block-head">
                        <h4 className="studio-plot-beats-label">{t(locale, "studioPlotBeats")}</h4>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={busy}
                          onClick={() =>
                            setPlot((p) => ({
                              ...p,
                              acts: p.acts.map((a, aIdx) =>
                                aIdx !== ai
                                  ? a
                                  : {
                                      ...a,
                                      scenes: a.scenes.map((s, sIdx) =>
                                        sIdx === si
                                          ? {
                                              ...s,
                                              beats: [
                                                ...s.beats,
                                                {
                                                  id: createPlotBeatId(),
                                                  text: "",
                                                  locked: true,
                                                },
                                              ],
                                            }
                                          : s,
                                      ),
                                    },
                              ),
                            }))
                          }
                        >
                          {t(locale, "studioPlotAddBeat")}
                        </Button>
                      </div>
                      {scene.beats.map((beat, bi) => (
                        <div key={beat.id} className="studio-world-row studio-world-rule">
                          <textarea
                            value={beat.text}
                            rows={2}
                            placeholder={t(locale, "studioPlotBeatText")}
                            disabled={busy}
                            onChange={(e) => {
                              const text = e.target.value;
                              setPlot((p) => ({
                                ...p,
                                acts: p.acts.map((a, aIdx) =>
                                  aIdx !== ai
                                    ? a
                                    : {
                                        ...a,
                                        scenes: a.scenes.map((s, sIdx) =>
                                          sIdx !== si
                                            ? s
                                            : {
                                                ...s,
                                                beats: s.beats.map((b, bIdx) =>
                                                  bIdx === bi ? { ...b, text } : b,
                                                ),
                                              },
                                        ),
                                      },
                                ),
                              }));
                            }}
                          />
                          <label className="studio-world-lock">
                            <input
                              type="checkbox"
                              checked={beat.locked === true}
                              disabled={busy}
                              onChange={(e) => {
                                const locked = e.target.checked ? true : undefined;
                                setPlot((p) => ({
                                  ...p,
                                  acts: p.acts.map((a, aIdx) =>
                                    aIdx !== ai
                                      ? a
                                      : {
                                          ...a,
                                          scenes: a.scenes.map((s, sIdx) =>
                                            sIdx !== si
                                              ? s
                                              : {
                                                  ...s,
                                                  beats: s.beats.map((b, bIdx) =>
                                                    bIdx === bi ? { ...b, locked } : b,
                                                  ),
                                                },
                                          ),
                                        },
                                  ),
                                }));
                              }}
                            />
                            {t(locale, "studioPlotBeatLock")}
                          </label>
                          <button
                            type="button"
                            className="studio-world-remove"
                            disabled={busy}
                            onClick={() =>
                              setPlot((p) => ({
                                ...p,
                                acts: p.acts.map((a, aIdx) =>
                                  aIdx !== ai
                                    ? a
                                    : {
                                        ...a,
                                        scenes: a.scenes.map((s, sIdx) =>
                                          sIdx !== si
                                            ? s
                                            : {
                                                ...s,
                                                beats: s.beats.filter((_, bIdx) => bIdx !== bi),
                                              },
                                        ),
                                      },
                                ),
                              }))
                            }
                          >
                            {t(locale, "studioWorldRemove")}
                          </button>
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      className="studio-world-remove"
                      disabled={busy}
                      onClick={() =>
                        setPlot((p) => ({
                          ...p,
                          acts: p.acts.map((a, aIdx) =>
                            aIdx !== ai
                              ? a
                              : {
                                  ...a,
                                  scenes: a.scenes.filter((_, sIdx) => sIdx !== si),
                                },
                          ),
                        }))
                      }
                    >
                      {t(locale, "studioPlotRemoveScene")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ))}
          </div>

          <div className="studio-actions">
            <Button type="button" variant="secondary" onClick={() => setStep("world")} disabled={busy}>
              {t(locale, "studioBack")}
            </Button>
            <Button type="button" onClick={goOutline} disabled={busy}>
              {t(locale, "studioContinue")}
            </Button>
          </div>
        </section>
      )}

      {step === "outline" && (
        <section className="studio-panel">
          <h2>{t(locale, "studioOutlineHeading")}</h2>
          <p className="studio-hint">{t(locale, "studioOutlineHint")}</p>
          <div className="studio-actions">
            <Button type="button" onClick={onGenerateOutline} disabled={busy}>
              {outline.length
                ? t(locale, "studioRegenerateOutline")
                : t(locale, "studioGenerateOutline")}
            </Button>
          </div>
          {outline.length > 0 && (
            <ol className="studio-outline">
              {outline.map((ch, i) => (
                <li key={`${ch.title}-${i}`}>
                  <label className="studio-field">
                    <span>
                      {t(locale, "chapter")} {i + 1}
                    </span>
                    <input
                      value={ch.title}
                      onChange={(e) => {
                        const titleVal = e.target.value;
                        setOutline((prev) =>
                          prev.map((row, idx) =>
                            idx === i ? { ...row, title: titleVal } : row,
                          ),
                        );
                      }}
                      disabled={busy}
                    />
                    <textarea
                      value={ch.summary}
                      rows={2}
                      onChange={(e) => {
                        const summary = e.target.value;
                        setOutline((prev) =>
                          prev.map((row, idx) =>
                            idx === i ? { ...row, summary } : row,
                          ),
                        );
                      }}
                      disabled={busy}
                    />
                  </label>
                </li>
              ))}
            </ol>
          )}
          <div className="studio-actions">
            <Button type="button" variant="secondary" onClick={() => setStep("plot")} disabled={busy}>
              {t(locale, "studioBack")}
            </Button>
            <Button
              type="button"
              onClick={startWriting}
              disabled={busy || !outline.length}
            >
              {t(locale, "studioStartWriting")}
            </Button>
          </div>
        </section>
      )}

      {step === "write" && currentOutline && (
        <section className="studio-panel">
          <h2>
            {t(locale, "studioWriteHeading")}{" "}
            <span className="studio-muted">
              {writeIndex + 1}/{outline.length}
            </span>
          </h2>
          <p className="studio-chapter-title">{currentOutline.title}</p>
          <p className="studio-hint">{currentOutline.summary}</p>

          {!chosenBeat && (
            <>
              <h3 className="studio-subhead">{t(locale, "studioCoAuthor")}</h3>
              <p className="studio-hint">{t(locale, "studioCoAuthorHint")}</p>
              <div className="studio-choices">
                {(choices ?? []).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="studio-choice"
                    onClick={() => onChooseBeat(c)}
                    disabled={busy}
                  >
                    <strong>{c.id}</strong>
                    <span>{c.text}</span>
                  </button>
                ))}
              </div>
              {!choices && !busy && (
                <Button type="button" variant="secondary" onClick={() => void loadCoAuthor(writeIndex)}>
                  {t(locale, "studioLoadChoices")}
                </Button>
              )}
            </>
          )}

          {chosenBeat && !currentDraft && (
            <div className="studio-chosen">
              <p>
                <strong>{t(locale, "studioChosenBeat")}</strong> {chosenBeat}
              </p>
              <Button type="button" onClick={onGenerateChapter} disabled={busy}>
                {t(locale, "studioGenerateChapter")}
              </Button>
            </div>
          )}

          {currentDraft && (
            <>
              <article className="studio-prose">{currentDraft.prose}</article>
              <div className={`studio-continuity${continuity ? (continuity.ok ? " ok" : " warn") : ""}`}>
                <div className="studio-world-block-head">
                  <h3 className="studio-subhead">{t(locale, "studioContinuity")}</h3>
                </div>
                <p className="studio-hint">{t(locale, "studioContinuityHint")}</p>
                {continuity ? (
                  <>
                    <p className="studio-continuity-summary">
                      {continuity.ok
                        ? continuity.issues.some((i) => i.severity === "info")
                          ? t(locale, "studioContinuityInfo")
                          : t(locale, "studioContinuityOk")
                        : tf(locale, "studioContinuityWarn", {
                            n: continuity.issues.filter((i) => i.severity === "warn").length,
                          })}
                      {continuity.mocked
                        ? ` · ${t(locale, "studioContinuityMocked")}`
                        : null}
                    </p>
                    {continuity.issues.length > 0 && (
                      <ul className="studio-continuity-list">
                        {continuity.issues.map((issue) => (
                          <li key={issue.id} className="studio-continuity-item">
                            <span className={`studio-issue-kind ${issue.severity}`}>
                              {continuityKindLabel(locale, issue.kind)}
                            </span>
                            <span className="studio-continuity-detail">
                              {issue.detail}
                              {issue.suggestion ? (
                                <em className="studio-continuity-suggestion">
                                  {" "}
                                  — {issue.suggestion}
                                </em>
                              ) : null}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {continuity.openThreads.length > 0 && (
                      <div className="studio-open-threads">
                        <h4 className="studio-plot-beats-label">
                          {t(locale, "studioOpenThreads")}
                        </h4>
                        <ul>
                          {continuity.openThreads.map((th, i) => (
                            <li key={i}>{th}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="studio-hint studio-muted">
                    {t(locale, "studioBusyContinuity")}
                  </p>
                )}
                {passNotes.length > 0 && (
                  <div className="studio-pass-notes">
                    <h4 className="studio-plot-beats-label">
                      {passNotesKind === "editorial"
                        ? t(locale, "studioEditorialNotes")
                        : t(locale, "studioFixNotes")}
                    </h4>
                    <ul>
                      {passNotes.map((n, i) => (
                        <li key={i}>{n}</li>
                      ))}
                    </ul>
                    {editorialDone ? (
                      <p className="studio-continuity-summary">
                        {t(locale, "studioEditorialDone")}
                      </p>
                    ) : passNotesKind === "fix" ? (
                      <p className="studio-continuity-summary">
                        {t(locale, "studioContinuityFixed")}
                      </p>
                    ) : null}
                  </div>
                )}
                <div className="studio-continuity-actions">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={onRecheckContinuity}
                    disabled={busy}
                  >
                    {t(locale, "studioContinuityRecheck")}
                  </Button>
                  {continuity && continuity.issues.some((i) => i.severity === "warn") && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={onFixContinuity}
                      disabled={busy}
                    >
                      {t(locale, "studioContinuityFix")}
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={onEditorialPass}
                    disabled={busy || !continuity}
                  >
                    {t(locale, "studioEditorialPass")}
                  </Button>
                </div>
              </div>
              <div className="studio-actions">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={onGenerateChapter}
                  disabled={busy}
                >
                  {t(locale, "studioRegenChapter")}
                </Button>
                <Button type="button" onClick={onAcceptChapter} disabled={busy}>
                  {writeIndex >= outline.length - 1
                    ? t(locale, "studioFinish")
                    : t(locale, "studioAcceptNext")}
                </Button>
              </div>
            </>
          )}
        </section>
      )}

      {step === "done" && (
        <section className="studio-panel">
          <h2>{t(locale, "studioDoneHeading")}</h2>
          <p className="studio-hint">{t(locale, "studioDoneHint")}</p>
          <ul className="studio-done-list">
            {drafts.map((d, i) => (
              <li key={i}>
                {d.title} — {Math.round(d.prose.split(/\s+/).length)} {t(locale, "studioWords")}
              </li>
            ))}
          </ul>
          <div className="studio-actions">
            {!savedBookId ? (
              <Button type="button" onClick={onSave} disabled={busy}>
                {t(locale, "studioSave")}
              </Button>
            ) : (
              <Button type="button" onClick={onOpenSaved} disabled={busy}>
                {t(locale, "studioOpenReader")}
              </Button>
            )}
            <Button type="button" variant="ghost" onClick={onReset} disabled={busy}>
              {t(locale, "studioNewProject")}
            </Button>
          </div>
          {savedBookId && (
            <>
              <p className="studio-hint">{t(locale, "studioSaved")}</p>

              <div className="studio-export">
                <h3 className="studio-subhead">{t(locale, "studioExportHeading")}</h3>
                <p className="studio-hint">{t(locale, "studioExportHint")}</p>
                <div className="studio-actions">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={onExportMarkdown}
                    disabled={busy}
                  >
                    {t(locale, "studioExportMd")}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={onExportEpub}
                    disabled={busy}
                  >
                    {t(locale, "studioExportEpub")}
                  </Button>
                </div>
                {exportNote && <p className="studio-hint">{exportNote}</p>}
                {exportHistory.length > 0 && (
                  <div className="studio-export-history">
                    <p className="studio-hint">{t(locale, "studioExportHistory")}</p>
                    <ul className="studio-export-list">
                      {exportHistory.map((ex) => (
                        <li key={`${ex.kind}-${ex.exportedAt}-${ex.filename}`}>
                          {ex.kind === "epub"
                            ? t(locale, "studioExportKindEpub")
                            : t(locale, "studioExportKindMd")}
                          {" · "}
                          {ex.filename}
                          {" · "}
                          {new Date(ex.exportedAt).toLocaleString()}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="studio-remix">
                <h3 className="studio-subhead">{t(locale, "studioRemixHeading")}</h3>
                <p className="studio-hint">{t(locale, "studioRemixHint")}</p>

                <div className="studio-field">
                  <span>{t(locale, "studioRemixAxis")}</span>
                  <div className="studio-chips">
                    {(
                      [
                        ["tone", "studioRemixDimTone"],
                        ["style", "studioRemixDimStyle"],
                        ["pov", "studioRemixDimPov"],
                        ["ending", "studioRemixDimEnding"],
                      ] as const
                    ).map(([dim, key]) => (
                      <button
                        key={dim}
                        type="button"
                        className={`studio-chip${remixDimension === dim ? " active" : ""}`}
                        onClick={() => setRemixDimension(dim)}
                        disabled={busy}
                      >
                        {t(locale, key)}
                      </button>
                    ))}
                  </div>
                </div>

                {remixDimension === "tone" && (
                  <div className="studio-field">
                    <span>{t(locale, "studioRemixTonePick")}</span>
                    <div className="studio-chips">
                      {(Object.keys(REMIX_TONE_PRESETS) as RemixTonePresetId[]).map((id) => (
                        <button
                          key={id}
                          type="button"
                          className={`studio-chip${remixTonePreset === id ? " active" : ""}`}
                          onClick={() => setRemixTonePreset(id)}
                          disabled={busy}
                        >
                          {id === "darker"
                            ? t(locale, "studioRemixToneDarker")
                            : t(locale, "studioRemixToneLighter")}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {remixDimension === "style" && (
                  <div className="studio-field">
                    <span>{t(locale, "studioRemixStylePick")}</span>
                    <div className="studio-chips">
                      {(Object.keys(REMIX_STYLE_PRESETS) as RemixStylePresetId[]).map((id) => (
                        <button
                          key={id}
                          type="button"
                          className={`studio-chip${remixStylePreset === id ? " active" : ""}`}
                          onClick={() => setRemixStylePreset(id)}
                          disabled={busy}
                        >
                          {id === "denser"
                            ? t(locale, "studioRemixStyleDenser")
                            : id === "snappier"
                              ? t(locale, "studioRemixStyleSnappier")
                              : t(locale, "studioRemixStyleDialogue")}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {remixDimension === "pov" && (
                  <div className="studio-field">
                    <span>{t(locale, "studioRemixPovPick")}</span>
                    <div className="studio-chips">
                      {STUDIO_POVS.map((pov) => (
                        <button
                          key={pov}
                          type="button"
                          className={`studio-chip${remixPov === pov ? " active" : ""}`}
                          onClick={() => setRemixPov(pov)}
                          disabled={busy || pov === dna.pov}
                        >
                          {pov}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {remixDimension === "ending" && (
                  <div className="studio-field">
                    <span>{t(locale, "studioRemixEndingPick")}</span>
                    <div className="studio-chips">
                      {STUDIO_ENDINGS.map((ending) => (
                        <button
                          key={ending}
                          type="button"
                          className={`studio-chip${remixEnding === ending ? " active" : ""}`}
                          onClick={() => setRemixEnding(ending)}
                          disabled={busy || ending === dna.ending}
                        >
                          {ending}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="studio-actions">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={onRemixBranch}
                    disabled={busy || !savedBookId}
                    title={!savedBookId ? t(locale, "studioSaveFirst") : undefined}
                  >
                    {t(locale, "studioRemixCreate")}
                  </Button>
                </div>
              </div>

              {versions.length > 0 && (
                <div className="studio-versions">
                  <h3 className="studio-subhead">{t(locale, "studioRemixVersions")}</h3>
                  <ul className="studio-version-list">
                    {versions.map((v) => (
                      <li key={v.id} className="studio-version-row">
                        <span>
                          {v.label}
                          {v.remixDimension ? (
                            <em className="studio-version-meta"> · {v.remixDimension}</em>
                          ) : null}
                        </span>
                        <button
                          type="button"
                          className="studio-link"
                          disabled={busy}
                          onClick={() => onOpenBook(v.bookId)}
                        >
                          {t(locale, "studioRemixOpen")}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}

function stepOrder(step: StudioStep): number {
  return { idea: 0, dna: 1, world: 2, plot: 3, outline: 4, write: 5, done: 6 }[step];
}

function toneLabel(locale: AppLocale, key: string): string {
  const map: Record<string, "studioToneDarkness" | "studioToneHope" | "studioToneTension" | "studioToneHumor" | "studioToneMystery"> = {
    darkness: "studioToneDarkness",
    hope: "studioToneHope",
    tension: "studioToneTension",
    humor: "studioToneHumor",
    mystery: "studioToneMystery",
  };
  const k = map[key];
  return k ? t(locale, k) : key;
}
