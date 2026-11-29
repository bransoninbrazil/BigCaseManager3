#!/usr/bin/env node
// 边界检查（BCM2 方案 §4.3）。只打印 OK / FAILED + 条数，详细条目每条一行。
// 规则：
//  B1 跨模块只能 import 对方 contract（src/modules/<名>/contract.ts），不许深引用 impl/ fixtures/ testing 以外
//     （<名>/testing.ts 只许测试文件引用）。
//  B2 层次：只能往下依赖（layers.json）；L3 页面/L4 应用只能用白名单模块；L0 不许碰 store。
//  B3 不许循环依赖（文件级，运行时 import；import type 不计）。
//  B4 页面层不许出现 vault.adapter / FilePort。
//  B5 一级目录、数据根路径、存储偏移只许在 owner 处定义（owner 可为数组，含叶子 constants.ts；测试、fixtures、vendor 除外）。
//  B8 叶子 constants.ts 不许 import 任何东西。
//  B6 不许 !important；不许按版本号起文件名（如 data-503.ts、x500.tsx）。
//  B7 impl 单文件 ≤ 400 行。
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "layers.json"), "utf8"));
const problems = [];
const bad = (rule, file, msg) => problems.push(`${rule} ${path.relative(ROOT, file)}: ${msg}`);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const all = [...walk(path.join(ROOT, "src")), ...walk(path.join(ROOT, "tests"))];
const code = all.filter((f) => /\.(ts|tsx|mjs|js)$/.test(f));
const isVendor = (f) => f.includes(`${path.sep}vendor${path.sep}`);
const isTest = (f) => /\.test\.tsx?$/.test(f) || f.startsWith(path.join(ROOT, "tests"));
const isFixture = (f) => /fixtures\.ts$/.test(f) || f.includes(`${path.sep}testing`);

function resolveImport(from, spec) {
  if (!spec.startsWith(".")) return null;
  const base = path.resolve(path.dirname(from), spec);
  for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return `${base}.ts`; // 不存在的也记下，由 tsc 报
}

function importsOf(file) {
  const text = fs.readFileSync(file, "utf8");
  const out = [];
  const re = /(?:import|export)\s+(type\s+)?(?:[^"'`;]*?\sfrom\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
  let m;
  while ((m = re.exec(text))) out.push({ spec: m[2] ?? m[3], typeOnly: !!m[1] });
  return out;
}

function where(file) {
  const rel = path.relative(ROOT, file).split(path.sep).join("/");
  let m = /^src\/modules\/([^/]+)\/(.*)$/.exec(rel);
  if (m) return { kind: "module", name: m[1], rest: m[2], layer: cfg.modules[m[1]] };
  for (const [dir, layer] of Object.entries(cfg.dirs)) {
    if (rel === dir || rel.startsWith(`${dir}/`)) return { kind: "dir", name: dir, layer };
  }
  if (rel.startsWith("src/vendor/")) return { kind: "vendor", name: "vendor", layer: 1 };
  if (rel.startsWith("tests/")) return { kind: "tests", name: "tests", layer: 9 };
  return { kind: "other", name: rel, layer: 9 };
}

const graph = new Map();
for (const file of code) {
  const src = where(file);
  if (src.kind === "module" && src.layer === undefined) bad("B2", file, `模块 ${src.name} 未登记到 layers.json`);
  const edges = [];
  for (const { spec, typeOnly } of importsOf(file)) {
    const target = resolveImport(file, spec);
    if (!target) continue;
    if (!typeOnly) edges.push(target); // 类型引用编译后消失，不算运行时环；B1/B2 仍检查
    const dst = where(target);
    if (dst.kind === "module") {
      const crossing = !(src.kind === "module" && src.name === dst.name);
      if (crossing) {
        const okContract = dst.rest === "contract.ts";
        const okTesting = dst.rest === "testing.ts" && (isTest(file) || isFixture(file));
        if (!okContract && !okTesting) bad("B1", file, `深引用 ${spec}（只能 import ${dst.name}/contract）`);
        if (src.kind === "module" && dst.layer !== undefined && src.layer !== undefined && dst.layer > src.layer) {
          bad("B2", file, `L${src.layer} 不能依赖上层 L${dst.layer} 模块 ${dst.name}`);
        }
        if (src.kind === "dir") {
          const allow = src.layer === 4 ? cfg.appAllowedModules : src.layer === 3 ? cfg.uiAllowedModules : cfg.l0AllowedModules;
          if (!isTest(file) && !allow.includes(dst.name)) bad("B2", file, `${src.name} 不许 import 模块 ${dst.name}`);
        }
      }
    }
    if (dst.kind === "dir" && src.kind === "module") bad("B2", file, `数据层不许 import ${dst.name}`);
    if (dst.kind === "dir" && src.kind === "dir" && dst.layer > src.layer) bad("B2", file, `${src.name} 不能依赖上层 ${dst.name}`);
  }
  graph.set(file, edges);
  if (src.kind === "dir" && src.layer >= 3 && !isTest(file)) {
    const t = fs.readFileSync(file, "utf8");
    if (/vault\.adapter/.test(t) && src.layer === 3) bad("B4", file, "页面层出现 vault.adapter");
    if (/\bFilePort\b/.test(t) && src.layer === 3) bad("B4", file, "页面层出现 FilePort");
  }
}

// B3 环
const state = new Map();
const stack = [];
function dfs(n) {
  state.set(n, 1);
  stack.push(n);
  for (const m of graph.get(n) ?? []) {
    if (!graph.has(m)) continue;
    if (state.get(m) === 1) {
      const cyc = stack.slice(stack.indexOf(m)).map((f) => path.relative(ROOT, f));
      problems.push(`B3 循环依赖: ${cyc.join(" → ")} → ${path.relative(ROOT, m)}`);
    } else if (!state.has(m)) dfs(m);
  }
  stack.pop();
  state.set(n, 2);
}
for (const n of graph.keys()) if (!state.has(n)) dfs(n);

// B5 单一定义
for (const [key, rule] of Object.entries(cfg.singleDefinition)) {
  const re = new RegExp(rule.pattern);
  for (const file of code) {
    const rel = path.relative(ROOT, file).split(path.sep).join("/");
    if (isVendor(file) || isTest(file) || isFixture(file) || rel.startsWith("scripts/")) continue;
    const owners = Array.isArray(rule.owner) ? rule.owner : [rule.owner];
    if (owners.some((o) => rel.startsWith(o))) continue;
    const lines = fs.readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      if (re.test(line)) bad("B5", file, `第 ${i + 1} 行出现 ${key} 常量，只许在 ${[rule.owner].flat().join(" / ")} 定义`);
    });
  }
}

// B8 叶子 constants.ts
for (const file of code) {
  if (/\/modules\/[^/]+\/constants\.ts$/.test(file.split(path.sep).join("/")) && importsOf(file).length > 0) bad("B8", file, "constants.ts 必须是叶子，不许 import");
}

// B6 / B7
for (const file of all) {
  if (isVendor(file)) continue;
  const base = path.basename(file);
  if (/(^|[-_.])v?\d{3}(\.test)?\.(ts|tsx|css)$/.test(base) || /[-_]v\d+\.(ts|tsx|css)$/.test(base)) bad("B6", file, "文件名带版本号");
  if (/\.(css|tsx|ts)$/.test(base) && /!important/.test(fs.readFileSync(file, "utf8"))) bad("B6", file, "出现 !important");
  if (/\/impl\//.test(file.split(path.sep).join("/")) && /\.(ts|tsx)$/.test(base)) {
    const n = fs.readFileSync(file, "utf8").split("\n").length;
    if (n > 400) bad("B7", file, `${n} 行，超过 400`);
  }
}

if (problems.length) {
  for (const p of problems) console.log(p);
  console.log(`check-boundaries FAILED ${problems.length}`);
  process.exit(1);
}
console.log(`check-boundaries OK ${code.length} files`);
