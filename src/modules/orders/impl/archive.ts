/** 30 天归档：只移排单和回执，先复制核对再去掉原件；actions 不动。失败则保留原件。 */
import type { FilePort } from "../../safe-write/contract";
import type { TimezonePort } from "../../timezone/contract";
import { ARCHIVE_DAYS } from "../constants";

async function listRecursiveJsonl(files: FilePort, dir: string): Promise<string[]> {
  let names: string[] = [];
  try { names = [...await files.list(dir)]; } catch { return []; }
  const out: string[] = [];
  for (const n of names) {
    if (n.endsWith(".jsonl")) out.push(n);
    else {
      const sub = await listRecursiveJsonl(files, n);
      out.push(...sub);
    }
  }
  return out;
}

function dateFromName(path: string): string | null {
  const m = /(\d{4}-\d{2}-\d{2})/.exec(path.split("/").pop() ?? path);
  return m?.[1] ?? null;
}

function dayAdd(day: string, delta: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + delta);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export async function archiveOld(files: FilePort, root: string, clock: TimezonePort): Promise<{ moved: number }> {
  const today = clock.storageDay(clock.now());
  const cutoff = dayAdd(today, -ARCHIVE_DAYS);
  const base = root.replace(/\/$/, "");
  const targets = [`${base}/orders`, `${base}/orders-receipts`];
  let moved = 0;
  for (const dir of targets) {
    const paths = await listRecursiveJsonl(files, dir);
    for (const src of paths) {
      const day = dateFromName(src);
      if (day === null || day >= cutoff || day >= today) continue;
      const rel = src.startsWith(`${base}/`) ? src.slice(base.length + 1) : src;
      const dest = `${base}/archive/${rel}`;
      const destDir = dest.slice(0, dest.lastIndexOf("/"));
      try { await files.mkdir(destDir); } catch { /* mkdir 可重复 */ }
      let text: string;
      try { text = await files.read(src); } catch { continue; }
      await files.write(dest, text);
      let back: string;
      try { back = await files.read(dest); } catch { continue; }
      if (back !== text) continue;
      if (!files.remove) continue;
      await files.remove(src);
      moved += 1;
    }
  }
  return { moved };
}
