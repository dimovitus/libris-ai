import { useState } from "react";
import { t, type AppLocale } from "../../lib/locale";
import { IconCheck, IconNote, IconSpark } from "../shellIcons";

function inlineFormat(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    return <span key={i}>{part}</span>;
  });
}

function renderBody(text: string) {
  const blocks = text.replace(/\r\n/g, "\n").split(/\n{2,}/);
  return blocks.map((block, bi) => {
    const lines = block.split("\n");
    const listLike = lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l) || !l.trim());
    if (listLike && lines.some((l) => l.trim())) {
      return (
        <ul key={bi} className="aip-msg-list">
          {lines
            .filter((l) => l.trim())
            .map((l, li) => (
              <li key={li}>{inlineFormat(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ""))}</li>
            ))}
        </ul>
      );
    }
    return (
      <p key={bi} className="aip-msg-p">
        {lines.map((line, li) => (
          <span key={li}>
            {li > 0 && <br />}
            {inlineFormat(line)}
          </span>
        ))}
      </p>
    );
  });
}

interface AiMessageProps {
  locale: AppLocale;
  content: string;
  noteSaved?: boolean;
  noteSaving?: boolean;
  savedNotePreview?: string;
  onCopy: () => void;
  onRegenerate?: () => void;
  onFollowUp?: () => void;
  onSaveNote?: () => void;
}

export function AiMessage({
  locale,
  content,
  noteSaved,
  noteSaving,
  savedNotePreview,
  onCopy,
  onRegenerate,
  onFollowUp,
  onSaveNote,
}: AiMessageProps) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const showPreview = Boolean(noteSaved && previewOpen && savedNotePreview);

  return (
    <article className="aip-msg aip-msg--ai">
      <header className="aip-msg-head">
        <span className="aip-mark" aria-hidden>
          <IconSpark size={11} />
        </span>
        <span>Libris AI</span>
      </header>
      <div className="aip-msg-body">{renderBody(content)}</div>
      <div className="aip-msg-actions">
        {onRegenerate && (
          <button type="button" onClick={onRegenerate} title={t(locale, "regenerate")}>
            {t(locale, "regenerate")}
          </button>
        )}
        <button type="button" onClick={onCopy} title={t(locale, "copy")}>
          {t(locale, "copy")}
        </button>
        {onFollowUp && (
          <button type="button" onClick={onFollowUp} title={t(locale, "followUp")}>
            {t(locale, "followUp")}
          </button>
        )}
      </div>
      {onSaveNote && (
        <div className="aip-note-row">
          <button
            type="button"
            className={`aip-save-note${noteSaved ? " is-saved" : ""}${noteSaving ? " is-saving" : ""}`}
            disabled={noteSaved || noteSaving}
            onClick={onSaveNote}
            aria-pressed={noteSaved}
            title={noteSaved ? t(locale, "noteSaved") : t(locale, "saveNote")}
          >
            <span className="aip-save-note-icon" aria-hidden>
              {noteSaved ? <IconCheck size={13} /> : <IconNote size={13} />}
            </span>
            <span>{noteSaved ? t(locale, "noteSaved") : noteSaving ? "…" : t(locale, "saveNote")}</span>
          </button>
          {noteSaved && savedNotePreview && (
            <button
              type="button"
              className="aip-view-note"
              onClick={() => setPreviewOpen((v) => !v)}
              aria-expanded={previewOpen}
            >
              {previewOpen ? t(locale, "hideNote") : t(locale, "viewNote")}
            </button>
          )}
        </div>
      )}
      {showPreview && savedNotePreview && (
        <div className="aip-note-preview" role="status">
          <p className="aip-note-preview-hint">{t(locale, "noteSavedHint")}</p>
          <pre className="aip-note-preview-body">{savedNotePreview}</pre>
        </div>
      )}
    </article>
  );
}

interface UserMessageProps {
  locale: AppLocale;
  content: string;
}

export function UserMessage({ locale, content }: UserMessageProps) {
  return (
    <div className="aip-msg aip-msg--user">
      <span className="aip-msg-you">{t(locale, "you")}</span>
      <p>{content}</p>
    </div>
  );
}
