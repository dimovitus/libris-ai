/** App chrome / shell skin. Independent from light/dark theme and reader ICE layout. */
export type UiChrome = "classic" | "modern";

const KEY = "libris.uiChrome";

export function loadUiChrome(): UiChrome {
  const saved = localStorage.getItem(KEY);
  if (saved === "modern" || saved === "classic") return saved;
  return "classic";
}

export function saveUiChrome(chrome: UiChrome): void {
  localStorage.setItem(KEY, chrome);
}

export function applyUiChrome(chrome: UiChrome): void {
  document.documentElement.setAttribute("data-ui-chrome", chrome);
}

/** Live document chrome — overlays should follow this even without a prop. */
export function isClassicUiChrome(): boolean {
  if (typeof document === "undefined") return loadUiChrome() === "classic";
  return document.documentElement.getAttribute("data-ui-chrome") !== "modern";
}
