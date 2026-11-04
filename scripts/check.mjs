/** One repeatable local gate. Compile core before tests so dist cannot be stale. */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const cwd = fileURLToPath(new URL("../", import.meta.url));
const steps = [
  ["Core TypeScript", ["node_modules/typescript/bin/tsc", "-p", "packages/core/tsconfig.json"]],
  ["Desktop TypeScript", ["node_modules/typescript/bin/tsc", "-b", "apps/desktop/tsconfig.json"]],
  ["Reader and RPG regression tests", ["--test", "apps/desktop/tests/icePagination.test.mjs", "apps/desktop/tests/readerKeyboard.test.mjs", "apps/desktop/tests/speedReading.test.mjs", "apps/desktop/tests/serializedWriter.test.mjs", "packages/core/tests/play.test.mjs", "packages/core/tests/playChecks.test.mjs", "packages/core/tests/playMechanics.test.mjs"]],
  ["AI and persistence regression tests", ["scripts/test-play-ai.mjs"]],
];
for (const [label, args] of steps) {
  console.log(`\n${label}`);
  const result = spawnSync(process.execPath, args, { cwd, stdio: "inherit", shell: false });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log("\nAll local checks passed. Live AI and native UI still require smoke testing.");
