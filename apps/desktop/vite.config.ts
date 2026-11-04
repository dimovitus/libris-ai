import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import process from "node:process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const host = process.env.TAURI_DEV_HOST;

// Pin Node/WASM build — package "browser" export is CJS-only and breaks Vite ESM.
const sqlJsEntry = require.resolve("sql.js/dist/sql-wasm.js");

export default defineConfig(() => ({
  plugins: [react()],
  clearScreen: false,
  resolve: {
    alias: [
      {
        find: "@libris/core",
        replacement: path.resolve(__dirname, "../../packages/core/src"),
      },
      {
        find: "@libris/epub",
        replacement: path.resolve(__dirname, "../../packages/epub/src"),
      },
      {
        find: "@libris/pdf",
        replacement: path.resolve(__dirname, "../../packages/pdf/src"),
      },
      {
        find: "@libris/book-parser",
        replacement: path.resolve(__dirname, "../../packages/book-parser/src"),
      },
      {
        find: "@libris/db",
        replacement: path.resolve(__dirname, "../../packages/db/src"),
      },
      {
        find: "@libris/ai",
        replacement: path.resolve(__dirname, "../../packages/ai/src"),
      },
      {
        find: "@libris/creator",
        replacement: path.resolve(__dirname, "../../packages/creator/src"),
      },
      {
        find: "@libris/ui",
        replacement: path.resolve(__dirname, "../../packages/ui/src"),
      },
      {
        find: "@libris/reader",
        replacement: path.resolve(__dirname, "../../packages/reader/src"),
      },
      // Exact match only — do not break sql.js/dist/*.wasm subpath imports.
      { find: /^sql\.js$/, replacement: sqlJsEntry },
    ],
  },
  optimizeDeps: {
    include: ["sql.js"],
  },
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
}));
