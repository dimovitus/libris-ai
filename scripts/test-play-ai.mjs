import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

// Reuse the desktop's existing Vite/esbuild toolchain; no new dependency.
const desktopRequire = createRequire(new URL("../apps/desktop/package.json", import.meta.url));
const viteRequire = createRequire(desktopRequire.resolve("vite/package.json"));
const { build } = viteRequire("esbuild");
const outfile = fileURLToPath(new URL("../packages/ai/dist/play.test.mjs", import.meta.url));
await mkdir(new URL("../packages/ai/dist/", import.meta.url), { recursive: true });
const sessionOutfile = outfile.replace("play.test.mjs", "playSessions.test.mjs");
const securityOutfile = outfile.replace("play.test.mjs", "settingsSecurity.test.mjs");
for (const [test, target] of [["play.test.ts", outfile], ["playSessions.test.ts", sessionOutfile], ["settingsSecurity.test.ts", securityOutfile]]) {
  await build({
    entryPoints: [fileURLToPath(new URL(`../packages/ai/tests/${test}`, import.meta.url))],
    outfile: target, bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "warning",
  });
}
const result = spawnSync(process.execPath, ["--test", outfile, sessionOutfile, securityOutfile], { stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
