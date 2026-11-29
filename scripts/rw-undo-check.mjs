#!/usr/bin/env node
/** 0.1.0：把脱敏夹具复制到空的 /tmp 目录，跑 official-rw 写入→撤销，核官方根哈希一致。不进安装包。不删除已有目录。 */
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dest = process.env.BCM2_RW_UNDO_ROOT ?? "/tmp/bcm2-rw-undo-check";
if (existsSync(dest)) {
  const names = readdirSync(dest);
  if (names.length > 0) {
    console.error(`BCM2_RW_UNDO_ROOT 已存在且非空：${dest}。请换一个空目录；本脚本不会删除已有目录。`);
    process.exit(1);
  }
} else {
  mkdirSync(dest, { recursive: true });
}
const r = spawnSync("npx", ["vitest", "run", "src/modules/store/a010-official-rw.test.ts", "src/modules/store/a010-rw-undo-script.test.ts"], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, BCM2_RW_UNDO_ROOT: dest },
});
process.exit(r.status ?? 1);
