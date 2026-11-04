/** Isolated development fixture, never opens the user's database. */
import { useState } from "react";
import { createRoot } from "react-dom/client";
import type { LibrisDatabase } from "@libris/db";
import type { Book } from "@libris/core";
import { SpeedReader } from "./components/SpeedReader";
import "@libris/ui/styles.css";
import "./fonts.css";
if (!import.meta.env.DEV) throw new Error("Development only");
const book: Book = { id: "speed-qa-isolated", title: "Проверка точной позиции", authors: [], format: "txt", importedAt: 0, updatedAt: 0 };
const db = {
  getChapters: async () => [{ id: "speed-qa-chapter", bookId: book.id, index: 0, title: "Короткие предложения" }],
  getProgress: async () => JSON.parse(localStorage.getItem("speed-qa-progress") ?? "null"),
  getParagraphs: async () => [{ id: "speed-qa-paragraph", text: "Один. Два три. Четыре пять шесть семь восемь девять десять." }],
  upsertProgress: async (value: unknown) => localStorage.setItem("speed-qa-progress", JSON.stringify(value)),
} as unknown as LibrisDatabase;
function Fixture() {
  const [open, setOpen] = useState(true);
  return open ? <SpeedReader book={book} db={db} onClose={() => setOpen(false)} /> : <button onClick={() => setOpen(true)}>Открыть снова</button>;
}
createRoot(document.getElementById("root")!).render(<Fixture />);
