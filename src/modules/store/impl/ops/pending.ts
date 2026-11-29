/** 列出插件队列与手机待写入（摘要不含路径）。 */
import { ROOTS } from "../../../repo/contract";
import { listQueue, type QueueItem } from "../../../orders/contract";
import { parseOrderLine } from "../../../orders/contract";
import type { FilePort } from "../../../safe-write/contract";
import type { PendingWrite, PendingWriteSource, PendingWrites, PendingWritesFilter } from "../../contract";
import type { StoreRuntime } from "../source";
import { rootOf } from "../source";

function baseName(path: string): string {
  return path.split("/").pop() ?? path;
}

function summarizePlugin(item: QueueItem): string {
  try {
    const rec = JSON.parse(item.text) as Record<string, unknown>;
    if (typeof rec.note === "string" && rec.note.trim() !== "") return rec.note.trim();
    const set = rec.set && typeof rec.set === "object" && rec.set !== null && !Array.isArray(rec.set)
      ? rec.set as Record<string, unknown> : null;
    const title = set && typeof set["具体工作"] === "string" ? String(set["具体工作"]).trim()
      : set && typeof set["简称"] === "string" ? String(set["简称"]).trim()
      : set && typeof set["标题"] === "string" ? String(set["标题"]).trim() : "";
    const op = typeof rec.op === "string" ? rec.op : "";
    if (title && op) return `${item.origin === "gbot" ? "GBot " : ""}待写入：${title}`;
    if (title) return `${item.origin === "gbot" ? "GBot " : ""}待写入：${title}`;
    if (op) return `${item.origin === "gbot" ? "GBot " : ""}待写入：${op}`;
  } catch { /* 无法解析就用兜底 */ }
  return item.origin === "gbot" ? "GBot 的一条待写入" : "一条待写入的修改";
}

function pluginType(item: QueueItem): string {
  try {
    const rec = JSON.parse(item.text) as { op?: string };
    if (typeof rec.op === "string" && rec.op !== "") return rec.op;
  } catch { /* ignore */ }
  return "queue";
}

function pluginTarget(item: QueueItem): string | null {
  try {
    const rec = JSON.parse(item.text) as { record_id?: string; set?: Record<string, unknown> };
    if (typeof rec.record_id === "string" && rec.record_id !== "") return rec.record_id;
    const title = rec.set && typeof rec.set["标题"] === "string" ? String(rec.set["标题"]).trim() : "";
    return title || null;
  } catch { return null; }
}

function pluginTime(item: QueueItem): string | null {
  try {
    const rec = JSON.parse(item.text) as { created_at?: string; at?: string };
    if (typeof rec.created_at === "string") return rec.created_at;
    if (typeof rec.at === "string") return rec.at;
  } catch { /* ignore */ }
  return null;
}

function pluginFailed(item: QueueItem): string | undefined {
  try {
    const rec = JSON.parse(item.text) as { failed?: string; error?: string };
    if (typeof rec.failed === "string" && rec.failed !== "") return rec.failed;
    if (typeof rec.error === "string" && rec.error !== "") return rec.error;
  } catch { /* ignore */ }
  return undefined;
}

async function knownReceiptIds(files: FilePort, roots: readonly string[]): Promise<Set<string>> {
  const ids = new Set<string>();
  for (const root of roots) {
    const dir = `${root.replace(/\/$/, "")}/orders-receipts`;
    let names: string[] = [];
    try { names = [...await files.list(dir)]; } catch { continue; }
    for (const p of names) {
      if (!p.endsWith(".jsonl")) continue;
      let text: string;
      try { text = await files.read(p); } catch { continue; }
      for (const line of text.split("\n")) {
        if (!line.trim()) continue;
        try {
          const rec = JSON.parse(line) as { order_id?: string };
          if (typeof rec.order_id === "string") ids.add(rec.order_id);
        } catch { /* 跳过坏行 */ }
      }
    }
  }
  return ids;
}

async function listMobileFiles(files: FilePort, root: string): Promise<string[]> {
  const dir = `${root.replace(/\/$/, "")}/orders/mobile`;
  try {
    return [...await files.list(dir)].filter((p) => (p.split("/").pop() ?? p).endsWith(".jsonl"));
  } catch { return []; }
}

async function collectMobile(rt: StoreRuntime, deviceFilter: string | "*"): Promise<PendingWrite[]> {
  const roots = new Set<string>([rootOf(rt.kind).replace(/\/$/, ""), ROOTS.readonly.replace(/\/$/, "")]);
  const ids = await knownReceiptIds(rt.files, [...roots]);
  const seen = new Set<string>();
  const items: PendingWrite[] = [];
  for (const root of roots) {
    for (const path of await listMobileFiles(rt.files, root)) {
      const name = baseName(path);
      const m = /^(.+)-(\d{4}-\d{2}-\d{2})\.jsonl$/.exec(name);
      const fileDevice = m?.[1];
      if (deviceFilter !== "*" && fileDevice !== deviceFilter) continue;
      let text: string;
      try { text = await rt.files.read(path); } catch { continue; }
      const lines = text.split("\n");
      for (const raw of lines) {
        if (!raw.trim()) continue;
        const parsed = parseOrderLine(raw, path, "mobile", fileDevice);
        if ("invalid" in parsed) continue;
        if (ids.has(parsed.order_id) || seen.has(parsed.order_id)) continue;
        seen.add(parsed.order_id);
        const title = parsed.set && typeof parsed.set["具体工作"] === "string" ? String(parsed.set["具体工作"]).trim()
          : parsed.set && typeof parsed.set["简称"] === "string" ? String(parsed.set["简称"]).trim()
          : parsed.set && typeof parsed.set["标题"] === "string" ? String(parsed.set["标题"]).trim() : "";
        items.push({
          id: `mobile:${parsed.order_id}`,
          source: "mobile",
          type: parsed.op,
          target: (typeof parsed.record_id === "string" && parsed.record_id) || title || null,
          time: parsed.created_at || null,
          summary: title ? `待写入：${title}` : `待写入：${parsed.op}`,
        });
      }
    }
  }
  return items;
}

export function pluginWriteOf(item: QueueItem): PendingWrite {
  const source: PendingWriteSource = item.origin;
  const id = `${source}:${item.table}/${baseName(item.file)}`;
  const failed = pluginFailed(item);
  return {
    id,
    source,
    type: pluginType(item),
    target: pluginTarget(item),
    time: pluginTime(item),
    summary: summarizePlugin(item),
    table: item.table,
    file: item.file,
    ...(failed !== undefined ? { failed } : {}),
  };
}

export async function pendingWritesOp(rt: StoreRuntime, filter?: PendingWritesFilter): Promise<PendingWrites> {
  const source = filter?.source;
  const items: PendingWrite[] = [];
  if (source !== "mobile") {
    const queued = await listQueue(rt.files, rootOf(rt.kind));
    for (const q of queued) {
      const w = pluginWriteOf(q);
      if (source === undefined || w.source === source) items.push(w);
    }
  }
  if (source === undefined || source === "mobile") {
    const device = filter?.allDevices ? "*" : (filter?.deviceId ?? rt.deps.deviceId);
    items.push(...await collectMobile(rt, device));
  }
  return { count: items.length, items };
}

