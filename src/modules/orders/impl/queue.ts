/** 刷 queue/<表>/<n>.json。冲突或失败停下该文件并保留。只把插件自己的待写挪到 done/discarded-*。 */
import type { FilePort } from "../../safe-write/contract";

export interface QueueItem {
  origin: "gbot" | "plugin" | "unknown";
  table: string;
  file: string;
  text: string;
}

function queueOwner(text: string): QueueItem["origin"] {
  try {
    const { source, origin } = JSON.parse(text);
    if (source === "gbot" || origin === "gbot") return "gbot";
    if ((source ?? origin) === "plugin" && (origin ?? source) === "plugin") return "plugin";
  } catch { /* Unrecognized entries must remain pending. */ }
  return "unknown";
}

async function listTables(files: FilePort, root: string): Promise<string[]> {
  const dir = `${root.replace(/\/$/, "")}/queue`;
  try { return [...await files.list(dir)]; } catch { return []; }
}

export async function listQueue(files: FilePort, root: string): Promise<QueueItem[]> {
  const tables = await listTables(files, root);
  const items: QueueItem[] = [];
  for (const tablePath of tables) {
    const table = tablePath.split("/").pop() ?? tablePath;
    if (table === "done") continue;
    let names: string[] = [];
    try { names = [...await files.list(tablePath)]; } catch { continue; }
    const filesOnly = names.filter((n) => {
      const base = n.split("/").pop() ?? n;
      return /^\d+\.json$/.test(base);
    }).sort((a, b) => {
      const na = Number((a.split("/").pop() ?? "").replace(/\.json$/, ""));
      const nb = Number((b.split("/").pop() ?? "").replace(/\.json$/, ""));
      return na - nb;
    });
    for (const p of filesOnly) {
      let text: string;
      try { text = await files.read(p); } catch { continue; }
      items.push({ origin: queueOwner(text), table, file: p, text });
    }
  }
  return items;
}

export async function flushQueue(
  files: FilePort,
  root: string,
  apply: (item: QueueItem, donePath: string) => Promise<{ ok: true } | { ok: false; message: string }>,
): Promise<{ flushed: number; blocked?: string; message?: string }> {
  const items = await listQueue(files, root);
  let flushed = 0;
  for (const item of items) {
    const base = item.file.split("/").pop();
    const donePath = `${root.replace(/\/$/, "")}/queue/${item.table}/done/${base}`;
    const res = await apply(item, donePath);
    if (!res.ok) return { flushed, blocked: item.file, message: res.message };
    try {
      if (await files.read(donePath) !== item.text || await files.read(item.file) !== item.text || !files.remove) {
        return { flushed, blocked: item.file, message: "队列归档核对失败，已保留原件" };
      }
      await files.remove(item.file);
    } catch {
      return { flushed, blocked: item.file, message: "队列归档未完成，下次继续核对" };
    }
    flushed += 1;
  }
  return { flushed };
}

export async function discardPluginFile(files: FilePort, table: string, file: string): Promise<{ ok: true; moved: string } | { ok: false; message: string }> {
  let text: string;
  try { text = await files.read(file); } catch { return { ok: false, message: "找不到队列文件" }; }
  if (queueOwner(text) !== "plugin") return { ok: false, message: "只能撤销插件自己的待写入记录" };
  const dir = file.slice(0, file.lastIndexOf("/"));
  const destDir = `${dir}/done`;
  try { await files.mkdir(destDir); } catch { /* ok */ }
  const base = file.split("/").pop() ?? "item.json";
  const dest = `${destDir}/discarded-${base}`;
  await files.write(dest, text);
  const back = await files.read(dest);
  if (back !== text) return { ok: false, message: "核对失败，已保留原件" };
  if (files.remove) await files.remove(file);
  return { ok: true, moved: dest };
}
