/** Isolated visual fixture, never opens the real library or sends AI requests. */
import { createRoot } from "react-dom/client";
import { useState } from "react";
import type { Bookmark, Highlight, Note, ReadingProgress } from "@libris/core";
import type { LibrisDatabase } from "@libris/db";
import { IceReaderView } from "./components/IceReaderView";
import { SpeedReader } from "./components/SpeedReader";
import "@libris/ui/styles.css";
import "./fonts.css";
import "./app.css";
import "./ice-app.css";
import "./literary-concept.css";
import { applyUiChrome } from "./lib/uiChrome";

if (!import.meta.env.DEV) throw new Error("Development preview only");
applyUiChrome("classic");
document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") === "dark" ? "dark" : "light";
const book = { id: "ice-qa-book", title: "The Legend of Sleepy Hollow", authors: ["Washington Irving"], language: "en", format: "txt" as const, importedAt: 0, updatedAt: 0 };
const chapters = [{ id: "ice-ch1", bookId: book.id, index: 0, title: "The Legend of Sleepy Hollow" }, { id: "ice-ch2", bookId: book.id, index: 1, title: "The quiet valley — a long chapter title for checking reader controls at narrow window widths" }];
const passages = [
  "Found among the papers of the late Diedrich Knickerbocker.",
  "A pleasing land of drowsy head it was, Of dreams that wave before the half-shut eye; And of gay castles in the clouds that pass, Forever flushing round a summer sky.",
  "Castle of Indolence.",
  "In the bosom of one of those spacious coves which indent the eastern shore of the Hudson, at that broad expansion of the river denominated by the ancient Dutch navigators the Tappan Zee, and where they always prudently shortened sail and implored the protection of St. Nicholas when they crossed, there lies a small market town or rural port, which by some is called Greensburgh, but which is more generally and properly known by the name of Tarry Town.",
  "Not far from this village, perhaps about two miles, there is a little valley, or rather lap of land, among high hills, which is one of the quietest places in the whole world. A small brook glides through it, with just murmur enough to lull one to repose; and the occasional whistle of a quail or tapping of a woodpecker is almost the only sound that ever breaks in upon the uniform tranquillity.",
];
const paragraphs = Array.from({ length: 48 }, (_, index) => ({ id: `ice-p${index}`, bookId: book.id, chapterId: index < 38 ? "ice-ch1" : "ice-ch2", index, text: passages[index < 5 ? index : 3 + index % 2] }));
const key = "libris.ice.qa.v1";
const read = (): { progress?: ReadingProgress; bookmarks: Bookmark[]; highlights: Highlight[]; notes: Note[] } => JSON.parse(localStorage.getItem(key) ?? '{"bookmarks":[],"highlights":[],"notes":[]}');
const write = (value: ReturnType<typeof read>) => localStorage.setItem(key, JSON.stringify(value));
const db = {
  getChapters: async () => chapters, getProgress: async () => read().progress ?? null,
  getParagraphs: async (id: string) => paragraphs.filter((p) => p.chapterId === id),
  upsertProgress: async (progress: ReadingProgress) => write({ ...read(), progress }),
  listBookmarks: async () => read().bookmarks, addBookmark: async (bookmark: Bookmark) => write({ ...read(), bookmarks: [...read().bookmarks, bookmark] }),
  deleteBookmark: async (id: string) => write({ ...read(), bookmarks: read().bookmarks.filter((entry) => entry.id !== id) }),
  listHighlights: async () => read().highlights, addHighlight: async (mark: Highlight) => write({ ...read(), highlights: [...read().highlights, mark] }),
  listNotes: async () => read().notes, addNote: async (note: Note) => write({ ...read(), notes: [...read().notes, note] }),
} as unknown as LibrisDatabase;
function ReaderPreview() {
  const [speed, setSpeed] = useState(false);
  const [flow, setFlow] = useState<"paginated" | "scroll">("paginated");
  return <div style={{ height: "100vh" }}>{speed ? <SpeedReader db={db} book={book} onClose={() => setSpeed(false)} /> : <IceReaderView db={db} book={book} readerPaper="paper" readerFlow={flow} onReaderFlowChange={setFlow} onReaderPaperChange={() => {}} onBack={() => {}} onStandardMode={() => {}} onSpeedMode={() => setSpeed(true)} />}</div>;
}
createRoot(document.getElementById("root")!).render(<ReaderPreview />);
