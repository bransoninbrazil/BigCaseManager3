import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const errors = [];
const fail = (m) => errors.push(m);

function readJson(p) {
  if (!existsSync(p)) {
    fail(`缺少文件：${relative(root, p)}`);
    return null;
  }
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch (e) {
    fail(`JSON 解析失败：${relative(root, p)} ${String(e)}`);
    return null;
  }
}

const srcManifest = readJson(join(root, "manifest.json"));
const distManifest = readJson(join(root, "dist/manifest.json"));
const pkg = readJson(join(root, "package.json"));

if (srcManifest && srcManifest.isDesktopOnly !== false) fail("源 manifest isDesktopOnly 必须为 false");
if (distManifest && distManifest.isDesktopOnly !== false) fail("dist manifest isDesktopOnly 必须为 false");
if (srcManifest && distManifest) {
  if (srcManifest.id !== distManifest.id) fail("manifest id 不一致");
  if (srcManifest.version !== distManifest.version) fail("manifest version 不一致");
}
if (pkg && srcManifest && pkg.version !== srcManifest.version) fail("package.json version 与 manifest version 不一致");

const mainPath = join(root, "dist/main.js");
if (!existsSync(mainPath)) {
  fail("缺少 dist/main.js");
} else {
  const code = readFileSync(mainPath, "utf8");
  const reqRe = /require\(\s*["']([^"']+)["']\s*\)/g;
  let m;
  while ((m = reqRe.exec(code)) !== null) {
    if (m[1] !== "obsidian") fail(`dist/main.js 出现非 obsidian 的 require：${m[1]}`);
  }
  for (const bad of ["__dirname", "__filename", "Buffer.", "require.resolve"]) {
    if (code.includes(bad)) fail(`dist/main.js 含禁用符号：${bad}`);
  }
  const allowed = /typeof process\s*==\s*["']object["']\s*&&\s*typeof process\.emit\s*==\s*["']function["']/;
  const procRe = /process\./g;
  while ((m = procRe.exec(code)) !== null) {
    const start = Math.max(0, m.index - 120);
    const ctx = code.slice(start, m.index + 40);
    if (!allowed.test(ctx)) fail(`dist/main.js 出现未白名单的 process. 用法`);
  }
  if (code.includes("development")) fail("dist/main.js 含 development 字样");
  if (!code.includes("bcm2-xl-table")) fail("Excel view is missing from main.js");
}

// Limit public release assets to Obsidian's standard installer files.
const allowedFiles = ["manifest.json", "main.js", "styles.css"];
for (const f of allowedFiles) {
  if (!existsSync(join(root, "dist", f))) fail(`出包缺少 dist/${f}`);
  else if (statSync(join(root, "dist", f)).size === 0) fail(`dist/${f} 为空`);
}
for (const f of readdirSync(join(root, "dist"))) {
  if (!allowedFiles.includes(f)) fail(`Unexpected release asset: ${f}`);
}

const nodeBuiltins = new Set([
  "fs", "path", "os", "crypto", "child_process", "http", "https", "net", "tls", "stream", "util", "url", "zlib", "events", "buffer", "process", "worker_threads", "vm", "module", "readline", "assert", "dns", "cluster", "dgram", "v8", "perf_hooks", "timers", "tty", "querystring", "string_decoder", "punycode", "constants", "domain", "repl", "sys", "trace_events", "wasi",
]);

function walk(dir, out) {
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, name.name);
    if (name.isDirectory()) walk(p, out);
    else out.push(p);
  }
}

const srcDir = join(root, "src");
const files = [];
if (existsSync(srcDir)) walk(srcDir, files);
const importRe = /(?:import|export)\s[^;]*?from\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
for (const f of files) {
  const rel = relative(root, f).split("\\").join("/");
  if (rel.includes("/vendor/")) continue;
  if (/\.test\.tsx?$/.test(rel)) continue;
  if (rel.startsWith("tests/")) continue;
  if (!/\.(ts|tsx)$/.test(rel)) continue;
  const text = readFileSync(f, "utf8");
  let m;
  while ((m = importRe.exec(text)) !== null) {
    const spec = m[1] ?? m[2];
    if (!spec) continue;
    const bare = spec.startsWith("node:") ? spec.slice(5) : spec;
    if (bare === "electron" || nodeBuiltins.has(bare)) fail(`${rel} 引入 Node 内置/electron：${spec}`);
  }
  // 唯一豁免：read-vault-path.ts 以 typeof 特征检测 getBasePath，手机无此方法时照常加载
  if (text.includes("getBasePath") && rel !== "src/app/read-vault-path.ts") fail(`${rel} 含字面量 getBasePath`);
  if (text.includes("FileSystemAdapter")) fail(`${rel} 含字面量 FileSystemAdapter`);
}

if (errors.length > 0) {
  for (const e of errors) console.error(`check:mobile 失败：${e}`);
  process.exit(1);
}
console.log("check:mobile 通过");
