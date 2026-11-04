import { isTauri } from "@tauri-apps/api/core";

/** Whether the app window (Tauri) or document (web) is in OS/browser fullscreen. */
export async function getAppFullscreen(): Promise<boolean> {
  if (isTauri()) {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    return getCurrentWindow().isFullscreen();
  }
  return Boolean(document.fullscreenElement);
}

/**
 * Enter or leave real fullscreen.
 * Tauri: `Window.setFullscreen`. Web preview: Fullscreen API on `<html>`.
 */
export async function setAppFullscreen(fullscreen: boolean): Promise<void> {
  if (isTauri()) {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().setFullscreen(fullscreen);
    return;
  }
  if (fullscreen) {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    }
    return;
  }
  if (document.fullscreenElement) {
    await document.exitFullscreen();
  }
}

/**
 * Subscribe to fullscreen changes. Tauri has no dedicated fullscreen event, so we
 * re-check on resize / scale; web uses `fullscreenchange`.
 */
export function subscribeAppFullscreen(onChange: (fullscreen: boolean) => void): () => void {
  let cancelled = false;
  const unsubs: Array<() => void> = [];

  const sync = async () => {
    if (cancelled) return;
    try {
      onChange(await getAppFullscreen());
    } catch {
      // Best-effort — ignore transient invoke failures.
    }
  };

  if (isTauri()) {
    void (async () => {
      try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        const win = getCurrentWindow();
        const u1 = await win.onResized(() => {
          void sync();
        });
        const u2 = await win.onScaleChanged(() => {
          void sync();
        });
        if (cancelled) {
          u1();
          u2();
          return;
        }
        unsubs.push(u1, u2);
        void sync();
      } catch {
        // Not in a window context.
      }
    })();
  } else {
    const handler = () => {
      void sync();
    };
    document.addEventListener("fullscreenchange", handler);
    unsubs.push(() => document.removeEventListener("fullscreenchange", handler));
    void sync();
  }

  return () => {
    cancelled = true;
    for (const u of unsubs) u();
  };
}
