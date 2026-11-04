# Libris AI classic identity

Editable sources: `banner.svg` (1200 × 480) and `icon.svg` (1024 × 1024).
The open book, bookmark, deep green and gold match the classic parchment interface.

From the repository root:

```powershell
node scripts/export-classic-brand.mjs
node apps/desktop/node_modules/@tauri-apps/cli/tauri.js icon apps/desktop/public/brand/classic/icon.svg -o apps/desktop/src-tauri/icons --ios-color '#15362b'
```

The first command refreshes PNG previews, web icons and store banners. The second generates native platform assets, including `src-tauri/icons/icon.ico` for Windows. Rebuild the native application to embed updated icons into its executable and installer.
