import { build } from "esbuild";
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";

const dist = "dist";
mkdirSync(dist, { recursive: true });

// All three bundled Meta packages share the same MIT notice.
const resolve = createRequire(import.meta.url);
const reactDom = resolve.resolve("react-dom/package.json");
const notices = [
  resolve.resolve("react/package.json"),
  reactDom,
  createRequire(reactDom).resolve("scheduler/package.json"),
].map(path => readFileSync(join(dirname(path), "LICENSE"), "utf8").trimEnd());
const footer = "/* Bundled licenses for React, React DOM, and Scheduler\n"
  + [...new Set(notices)].join("\n\n") + "\n*/";

const result = await build({
  entryPoints: ["src/app/main.ts"],
  outfile: join(dist, "main.js"),
  format: "cjs",
  bundle: true,
  splitting: false,
  platform: "browser",
  target: "es2022",
  external: ["obsidian"],
  jsx: "automatic",
  jsxImportSource: "react",
  define: { "process.env.NODE_ENV": '"production"' },
  minify: true,
  metafile: true,
  footer: { js: footer },
});
for (const name of Object.keys(result.metafile.inputs)) {
  if (!name.startsWith("src/") && !name.startsWith("node_modules/")) {
    throw new Error(`Unexpected input outside the source and dependency folders: ${name}`);
  }
  if (name.startsWith("src/") && /\/(?:fixtures?|__tests__|tests)\/|(?:\.test\.|test-utils\.|\/testing\.)/.test(name)) {
    throw new Error(`Unexpected test fixture in runtime build: ${name}`);
  }
}
await build({
  entryPoints: ["src/styles/index.css"],
  outfile: join(dist, "styles.css"),
  bundle: true,
  minify: true,
});
copyFileSync("manifest.json", join(dist, "manifest.json"));
execFileSync(process.execPath, ["scripts/check-mobile.mjs"], { stdio: "inherit" });
