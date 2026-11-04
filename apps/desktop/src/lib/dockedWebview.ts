/**
 * Dock a remote URL as a child Webview inside the main Libris window
 * (no separate OS window). Requires Tauri `unstable` multiwebview.
 */

import { isTauri } from "@tauri-apps/api/core";

export const LIBRIS_DOCK_SEARCH_LABEL = "libris-web-dock-search";
export const LIBRIS_DOCK_TRANSLATE_LABEL = "libris-web-dock-translate";

export type DockRect = { x: number; y: number; width: number; height: number };

export type DockedWebviewHandle = {
  dispose: () => void;
  /** Re-read getRect() and move/resize the child webview (call after drag). */
  sync: () => void;
};

function roundRect(r: DockRect): DockRect {
  return {
    x: Math.max(0, Math.round(r.x)),
    y: Math.max(0, Math.round(r.y)),
    width: Math.max(1, Math.round(r.width)),
    height: Math.max(1, Math.round(r.height)),
  };
}

/** Close a docked child webview by label. */
export async function closeDockedWebview(label: string): Promise<void> {
  if (!isTauri()) return;
  try {
    const { Webview } = await import("@tauri-apps/api/webview");
    const existing = await Webview.getByLabel(label);
    if (existing) await existing.close();
  } catch {
    /* ignore */
  }
}

export async function closeAllDockedWebviews(): Promise<void> {
  await Promise.all([
    closeDockedWebview(LIBRIS_DOCK_SEARCH_LABEL),
    closeDockedWebview(LIBRIS_DOCK_TRANSLATE_LABEL),
  ]);
}

/**
 * Mount (or remount) a child webview over `getRect()` inside the main window.
 * Observes `observeEl` size changes; call `sync()` after moves (drag).
 */
export async function mountDockedWebview(opts: {
  label: string;
  url: string;
  getRect: () => DockRect;
  observeEl?: HTMLElement | null;
}): Promise<DockedWebviewHandle> {
  if (!isTauri() || !opts.url) {
    return { dispose: () => {}, sync: () => {} };
  }

  const { Webview } = await import("@tauri-apps/api/webview");
  const { getCurrentWindow, LogicalPosition, LogicalSize } = await import(
    "@tauri-apps/api/window"
  );

  const existing = await Webview.getByLabel(opts.label);
  if (existing) {
    try {
      await existing.close();
    } catch {
      /* recreate */
    }
  }

  const rect = roundRect(opts.getRect());
  const win = getCurrentWindow();
  const webview = new Webview(win, opts.label, {
    url: opts.url,
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    focus: true,
  });

  let alive = true;
  let syncing = false;
  let pending = false;

  const sync = () => {
    if (!alive) return;
    if (syncing) {
      pending = true;
      return;
    }
    syncing = true;
    void (async () => {
      try {
        do {
          pending = false;
          if (!alive) return;
          const next = roundRect(opts.getRect());
          await webview.setPosition(new LogicalPosition(next.x, next.y));
          await webview.setSize(new LogicalSize(next.width, next.height));
        } while (pending && alive);
      } catch {
        /* webview may already be closed */
      } finally {
        syncing = false;
      }
    })();
  };

  const onResize = () => sync();
  window.addEventListener("resize", onResize);

  let observer: ResizeObserver | null = null;
  if (opts.observeEl && typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(() => sync());
    observer.observe(opts.observeEl);
  }

  requestAnimationFrame(() => sync());
  window.setTimeout(() => sync(), 50);

  void webview.once("tauri://destroyed", () => {
    alive = false;
  });

  return {
    sync,
    dispose: () => {
      alive = false;
      window.removeEventListener("resize", onResize);
      observer?.disconnect();
      void webview.close().catch(() => {});
    },
  };
}
