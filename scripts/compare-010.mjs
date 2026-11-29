#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const [mode, file, output] = process.argv.slice(2);
const captureDir = "tests/compat/v504";
if (mode === "--capture" && file && output) {
  const { build } = await import("esbuild");
  const { outputFiles } = await build({
    entryPoints: [resolve(root, captureDir, "compare-010-old.ts")],
    bundle: true, platform: "node", format: "esm", write: false,
    footer: { js: "//# sourceURL=bcm-v504-reference-capture.mjs" },
  });
  process.env.TZ = "America/Sao_Paulo";
  const { captureRelease } = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
  const reference = await captureRelease(resolve(file));
  writeFileSync(resolve(output), JSON.stringify(reference, null, 2) + "\n");
} else if ((!mode || (mode === "--report" && file)) && !output) {
  const vitest = resolve(root, "node_modules/vitest/vitest.mjs");
  const run = spawnSync(process.execPath, [vitest, "run", captureDir + "/compare.test.ts"], {
    cwd: root, stdio: "inherit", env: { ...process.env, ...(file && { BCM_COMPARE_REPORT: resolve(file) }) },
  });
  process.exitCode = run.status ?? 1;
} else {
  throw new Error("Usage: node scripts/compare-010.mjs [--report <path> | --capture <v5.0.4-main.js> <output.json>]");
}
