# Windows installer

Run `pnpm bundle:windows` from the repository root on Windows with the Rust MSVC toolchain and Visual Studio C++ build tools installed.

The release NSIS installer is written to `apps/desktop/src-tauri/target/release/bundle/nsis/`.

- Installs for the current user and creates a Libris AI Start menu entry.
- Offers Russian, English, and Ukrainian installer languages.
- Downloads Microsoft WebView2 when the runtime is missing; that step requires internet access.
- Uses the Libris AI application icons in `apps/desktop/src-tauri/icons/`.
- Includes an uninstaller. No code-signing certificate is configured.

Configuration: `apps/desktop/src-tauri/tauri.windows.conf.json`.
The standalone `src/cover-qa.tsx` manual test page is excluded from the production TypeScript project.
