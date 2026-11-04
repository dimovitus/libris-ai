/**
 * Wave 6H — Microsoft Store packaging thin slice (Track X).
 * Partner Center listing / code signing / IAP are still open.
 */

export const STORE_PRODUCT_NAME = "Libris AI";
export const STORE_PUBLISHER = "Libris";
export const STORE_BUNDLE_ID = "ai.libris.desktop";
/** Partner Center silent-install arg for Tauri NSIS setup.exe */
export const STORE_NSIS_SILENT_ARG = "/S";
/** Partner Center silent-install arg for MSI */
export const STORE_MSI_SILENT_ARG = "/quiet";
/** Config merge file for Store-targeted Windows bundles */
export const STORE_TAURI_CONFIG = "src-tauri/tauri.microsoftstore.conf.json";

export type StorePackagingChecklistItem = {
  id: "publisher" | "offlineWebView2" | "silentInstall" | "bundleId";
  done: boolean;
};

/** In-app readiness for Store packaging (not Partner Center submission). */
export function storePackagingChecklist(): StorePackagingChecklistItem[] {
  return [
    { id: "publisher", done: true },
    { id: "offlineWebView2", done: true },
    { id: "silentInstall", done: true },
    { id: "bundleId", done: true },
  ];
}
