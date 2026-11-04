import { useEffect, useLayoutEffect, useRef, useState } from "react";

export interface ReaderContextMenuItem {
  id: string;
  label: string;
  disabled?: boolean;
  separatorBefore?: boolean;
  onSelect: () => void;
}

export interface ReaderContextMenuProps {
  /** Viewport coordinates (clientX / clientY). */
  x: number;
  y: number;
  items: ReaderContextMenuItem[];
  ariaLabel: string;
  onClose: () => void;
  keyboardFocus?: boolean;
  className?: string;
}

const PAD = 8;
/** Prefer below / right of cursor so the menu does not cover the selection. */
const GAP = 6;
const OFFSET_X = 4;

/**
 * Fixed-position reader context menu — replaces the native WebView menu.
 * Clamps to the viewport; Esc / outside click / scroll close via parent + local Esc.
 */
export function ReaderContextMenu({
  x,
  y,
  items,
  ariaLabel,
  onClose,
  keyboardFocus = false,
  className,
}: ReaderContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x + OFFSET_X, top: y + GAP });

  useEffect(() => {
    if (!keyboardFocus) return;
    const previous = document.activeElement;
    menuRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, [keyboardFocus]);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) {
      setPos({ left: x + OFFSET_X, top: y + GAP });
      return;
    }
    const { width, height } = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Prefer below-right of the cursor; flip when there is not enough room.
    let left = x + OFFSET_X;
    let top = y + GAP;
    if (left + width + PAD > vw) left = x - width - OFFSET_X;
    if (top + height + PAD > vh) top = y - height - GAP;

    left = Math.min(Math.max(PAD, left), Math.max(PAD, vw - width - PAD));
    top = Math.min(Math.max(PAD, top), Math.max(PAD, vh - height - PAD));
    setPos({ left, top });
  }, [x, y, items.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target instanceof HTMLElement ? e.target : null;
      if (t?.closest(".reader-context-menu")) return;
      onClose();
    };
    const onScroll = () => onClose();
    // Capture so we close before other reader handlers; bubble for Esc after overlays if needed.
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onDown, true);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      className={["reader-context-menu", className].filter(Boolean).join(" ")}
      role="menu"
      aria-label={ariaLabel}
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
        e.preventDefault();
        const buttons = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
        if (!buttons.length) return;
        const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const index = e.key === "Home" ? 0 : e.key === "End" ? buttons.length - 1
          : (current + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
        buttons[index]?.focus();
      }}
      onMouseDown={(e) => e.preventDefault()}
    >
      {items.map((item) => (
        <div key={item.id} className="reader-context-menu-block">
          {item.separatorBefore ? <div className="reader-context-menu-sep" role="separator" /> : null}
          <button
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              if (item.disabled) return;
              item.onSelect();
            }}
          >
            {item.label}
          </button>
        </div>
      ))}
    </div>
  );
}
