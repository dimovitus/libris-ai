import { useEffect, useRef, useState } from "react";
import type { Book } from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import { BookCover, Button, IconButton } from "@libris/ui";
import { isTauri } from "@tauri-apps/api/core";
import { IconClose } from "./shellIcons";
import { coverUrl, downloadCover, findCovers, normalizeCover, type CoverCandidate } from "../lib/bookCovers";

type Selection = { kind: "remote"; cover: CoverCandidate } | { kind: "local"; data: string } | { kind: "remove" };

export function BookCoverDialog({ book, db, locale, onClose, onSaved }: {
  book: Book; db: LibrisDatabase; locale: "ru" | "en"; onClose: () => void; onSaved: () => void | Promise<void>;
}) {
  const ru = locale === "ru";
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const [query, setQuery] = useState(book.title);
  const [results, setResults] = useState<CoverCandidate[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const [stage, setStage] = useState("");
  useEffect(() => { dialog.current?.showModal(); return () => abort.current?.abort(); }, []);

  async function save() {
    if (!selection || busy) return;
    setBusy(true); setError("");
    let phase: "download" | "save" | "refresh" = "download";
    try {
      setStage(ru ? "Подготовка изображения…" : "Preparing image…");
      const data = selection.kind === "remote" ? await downloadCover(selection.cover.id)
        : selection.kind === "local" ? selection.data : null;
      phase = "save";
      setStage(ru ? "Сохранение обложки…" : "Saving cover…");
      await db.updateBookCover(book.id, data);
      const stored = await db.getBook(book.id);
      if (!stored || (stored.coverDataUrl ?? null) !== data) throw new Error("Cover was not persisted");
      phase = "refresh";
      await onSaved();
      onClose();
    } catch (cause) {
      console.error(`Book cover ${phase} failed`, cause);
      setError(phase === "download"
        ? (ru ? "Не удалось загрузить изображение. Повторите попытку или выберите файл с компьютера." : "Could not download image. Retry or choose a local file.")
        : phase === "refresh"
          ? (ru ? "Обложка сохранена, но библиотеку не удалось обновить. Закройте окно и откройте библиотеку снова." : "Cover saved, but library refresh failed. Close this dialog and reopen the library.")
          : (ru ? "Не удалось записать обложку в библиотеку. Повторите сохранение." : "Could not save the cover to your library. Please retry."));
    } finally { setBusy(false); setStage(""); }
  }

  async function search() {
    if (!query.trim() || searching || busy) return;
    abort.current?.abort();
    const controller = new AbortController(); abort.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 20000);
    setSearching(true); setSearched(false); setError(""); setResults([]);
    try { setResults(await findCovers(query.trim(), controller.signal)); setSearched(true); }
    catch { if (!controller.signal.aborted || dialog.current?.open) setError(ru ? "Поиск недоступен. Повторите попытку или загрузите файл." : "Search unavailable. Retry or upload a file."); }
    finally { clearTimeout(timer); setSearching(false); }
  }

  async function chooseFile(file: File) {
    setBusy(true); setStage(ru ? "Подготовка изображения…" : "Preparing image…"); setError("");
    try { setSelection({ kind: "local", data: await normalizeCover(file) }); }
    catch { setError(ru ? "Не удалось прочитать изображение. Выберите JPG, PNG или WebP до 8 МБ." : "Could not read image. Choose JPG, PNG or WebP up to 8 MB."); }
    finally { setBusy(false); setStage(""); }
  }

  async function openSource(url: string) {
    try {
      if (isTauri()) await (await import("@tauri-apps/plugin-opener")).openUrl(url);
      else window.open(url, "_blank", "noopener,noreferrer");
    } catch { setError(ru ? "Не удалось открыть сайт." : "Could not open website."); }
  }

  const preview = selection?.kind === "remote" ? coverUrl(selection.cover.id)
    : selection?.kind === "local" ? selection.data : selection?.kind === "remove" ? undefined : book.coverDataUrl;

  return <dialog ref={dialog} className="cover-dialog" aria-labelledby="cover-dialog-title" onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}>
    <header className="cover-dialog-header">
      <div><p className="cover-eyebrow">{ru ? "ВАША БИБЛИОТЕКА" : "YOUR LIBRARY"}</p><h2 id="cover-dialog-title">{ru ? "Обложка книги" : "Book cover"}</h2></div>
      <IconButton disabled={busy} onClick={onClose} aria-label={ru ? "Закрыть" : "Close"}><IconClose /></IconButton>
    </header>
    <div className="cover-dialog-content">
      <aside className="cover-preview">
        <BookCover title={book.title} coverDataUrl={preview} />
        <p className="cover-preview-caption">{selection ? (ru ? "Предпросмотр" : "Preview") : (ru ? "Текущая обложка" : "Current cover")}</p>
        <h3>{book.title}</h3>
        <Button variant="secondary" disabled={busy} onClick={() => input.current?.click()}>{ru ? "Выбрать файл" : "Choose file"}</Button>
        <small>JPG · PNG · WebP · {ru ? "до 8 МБ" : "up to 8 MB"}</small>
        <input ref={input} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => {
          const file = e.target.files?.[0]; e.target.value = ""; if (file) void chooseFile(file);
        }} />
        {book.coverDataUrl && <Button variant="ghost" disabled={busy} onClick={() => setSelection({ kind: "remove" })}>{ru ? "Убрать обложку" : "Remove cover"}</Button>}
      </aside>
      <section className="cover-discovery" aria-label={ru ? "Поиск обложки" : "Find a cover"}>
        <form onSubmit={(e) => { e.preventDefault(); void search(); }}>
          <label htmlFor="cover-query">{ru ? "Название, автор или ISBN" : "Title, author or ISBN"}</label>
          <div className="cover-search-row"><input id="cover-query" value={query} onChange={(e) => setQuery(e.target.value)} />
            <Button disabled={busy || searching || !query.trim()} type="submit">{searching ? (ru ? "Поиск…" : "Searching…") : (ru ? "Найти" : "Search")}</Button></div>
        </form>
        <p className="cover-helper">{ru ? "Поиск в Open Library. Отправляется только запрос, не текст книги." : "Search Open Library. Only your query is sent, not the book text."}</p>
        {error && <p className="cover-error" role="alert">{error}</p>}
        <div className="cover-search-status" role="status">{searching ? (ru ? "Ищем подходящие издания…" : "Finding editions…") : stage}</div>
        {!searched && !searching && <div className="cover-empty">{ru ? "Найдите издание и выберите обложку — или загрузите своё изображение." : "Find an edition and choose its cover, or upload your own image."}</div>}
        {searched && !results.length && <div className="cover-empty">{ru ? "Обложки не найдены. Попробуйте другое название или автора." : "No covers found. Try a different title or author."}</div>}
        <div className="cover-results">{results.map((item) => <button className="cover-candidate" disabled={busy} aria-pressed={selection?.kind === "remote" && selection.cover.id === item.id} key={item.id} onClick={() => { setSelection({ kind: "remote", cover: item }); setError(""); }}>
          <img src={coverUrl(item.id)} alt="" loading="lazy" referrerPolicy="no-referrer" /><span>{item.title}</span>
        </button>)}</div>
        <details className="cover-other"><summary>{ru ? "Другие каталоги" : "Other catalogs"}</summary>
          <div className="cover-sources">{[["Литрес", "https://www.litres.ru/"], ["Лабиринт", "https://www.labirint.ru/"], ["Google Books", "https://books.google.com/"]].map(([name, url]) => <Button variant="secondary" key={name} onClick={() => void openSource(url)}>{name} ↗</Button>)}</div>
          <p className="cover-helper">{ru ? "Откроются в браузере. Сохраните изображение и нажмите «Выбрать файл»." : "Opens in your browser. Save the image, then use Choose file."}</p>
        </details>
      </section>
    </div>
    <footer className="cover-dialog-footer"><span>{selection ? (ru ? "Изменения ещё не сохранены" : "Unsaved changes") : (ru ? "Выберите новую обложку" : "Choose a new cover")}</span><Button variant="ghost" disabled={busy} onClick={onClose}>{ru ? "Отмена" : "Cancel"}</Button><Button disabled={!selection || busy} onClick={() => void save()}>{busy ? (ru ? "Подождите…" : "Please wait…") : (ru ? "Сохранить" : "Save")}</Button></footer>
  </dialog>;
}
