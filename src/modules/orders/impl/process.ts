/** 一轮排单：完整行按来源+设备序号处理；表写入与回执放进同一批，失败则全停不写回执。 */
import type { Batch } from "../../repo/contract";
import { ROOTS } from "../../repo/contract";
import type { FilePort } from "../../safe-write/contract";
import type { TimezonePort } from "../../timezone/contract";
import type { Snapshot } from "../../repo/contract";
import { Draft } from "../../item-ops/contract";
import { cursorKey, type PluginStatusDoc } from "../../device-lease/contract";
import { completeLines, isSource, parseOrderLine } from "./parse";
import { planOrder, type OrderCtx } from "./apply-op";
import type { OrderLine, OrderReceipt, OrdersRound } from "../contract";
import { GAP_WAIT_MS, ORDER_SOURCES } from "../constants";

export interface ProcessDeps {
  files: FilePort;
  root: string;
  clock: TimezonePort;
  deviceId: string;
  ids: { createId: () => string };
  snapshot: Snapshot;
  status: PluginStatusDoc;
  knownIds: Set<string>;
  gapMemory: Record<string, { missing: number; sinceMs: number }>;
}

async function listOrderFiles(files: FilePort, root: string): Promise<{ path: string; dirSource: string; mobileDevice?: string }[]> {
  const base = `${root.replace(/\/$/, "")}/orders`;
  let sources: string[] = [];
  try { sources = [...await files.list(base)]; } catch { return []; }
  const out: { path: string; dirSource: string; mobileDevice?: string }[] = [];
  for (const srcPath of sources) {
    const baseName = srcPath.split("/").pop() ?? srcPath;
    if (baseName.endsWith(".jsonl")) continue;
    if (!isSource(baseName)) continue;
    let children: string[] = [];
    try { children = [...await files.list(srcPath)]; } catch { continue; }
    for (const p of children) {
      if (!p.endsWith(".jsonl")) continue;
      const file = p.split("/").pop() ?? p;
      let mobileDevice: string | undefined;
      if (baseName === "mobile") {
        const m = /^(.+)-\d{4}-\d{2}-\d{2}\.jsonl$/.exec(file);
        mobileDevice = m?.[1];
      }
      out.push({ path: p, dirSource: baseName, mobileDevice });
    }
  }
  const official = ROOTS.readonly.replace(/\/$/, "");
  const current = root.replace(/\/$/, "");
  if (current !== official) {
    const mobileDir = `${official}/orders/mobile`;
    let children: string[] = [];
    try { children = [...await files.list(mobileDir)]; } catch { children = []; }
    const seen = new Set(out.map((x) => x.path));
    for (const p of children) {
      if (!p.endsWith(".jsonl") || seen.has(p)) continue;
      const file = p.split("/").pop() ?? p;
      const m = /^(.+)-\d{4}-\d{2}-\d{2}\.jsonl$/.exec(file);
      out.push({ path: p, dirSource: "mobile", mobileDevice: m?.[1] });
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

export async function collectOrders(files: FilePort, root: string): Promise<OrderLine[]> {
  const filesListed = await listOrderFiles(files, root);
  const lines: OrderLine[] = [];
  for (const f of filesListed) {
    let text: string;
    try { text = await files.read(f.path); } catch { continue; }
    const { complete } = completeLines(text);
    for (const raw of complete) {
      if (raw.trim() === "") continue;
      const parsed = parseOrderLine(raw, f.path, f.dirSource, f.mobileDevice);
      if ("invalid" in parsed) {
        lines.push({
          schema: "bigcase-order/v1", order_id: "", source: f.dirSource, source_seq: 0,
          created_at: "", author: "", op: "invalid_line", raw, path: f.path, dirSource: f.dirSource, mobileDevice: f.mobileDevice,
        });
        continue;
      }
      lines.push(parsed);
    }
  }
  return lines;
}

function keyOf(line: Pick<OrderLine, "dirSource" | "mobileDevice">): string {
  return cursorKey(line.dirSource, line.mobileDevice);
}

function sortLines(lines: OrderLine[]): OrderLine[] {
  const order = new Map(ORDER_SOURCES.map((s, i) => [s, i]));
  return [...lines].sort((a, b) => {
    const ka = keyOf(a), kb = keyOf(b);
    if (ka === kb) return a.source_seq - b.source_seq;
    const ta = Date.parse(a.created_at), tb = Date.parse(b.created_at);
    if (!Number.isNaN(ta) && !Number.isNaN(tb) && ta !== tb) return ta - tb;
    return (order.get(a.dirSource as typeof ORDER_SOURCES[number]) ?? 99) - (order.get(b.dirSource as typeof ORDER_SOURCES[number]) ?? 99);
  });
}

function receipt(line: OrderLine, status: OrderReceipt["status"], deps: ProcessDeps, extra: Partial<OrderReceipt> = {}): OrderReceipt {
  return {
    schema: "bigcase-order-receipt/v1",
    order_id: line.order_id || "(invalid)",
    source: line.source || line.dirSource,
    source_seq: line.source_seq,
    status,
    table: line.table,
    record_id: extra.record_id ?? line.record_id ?? null,
    assigned_no: extra.assigned_no ?? null,
    seq_before: extra.seq_before ?? null,
    seq_after: extra.seq_after ?? null,
    applied_at: deps.clock.storageIso(deps.clock.now()),
    device: deps.deviceId,
    message: extra.message,
  };
}

export function processCollected(lines: OrderLine[], deps: ProcessDeps): { round: OrdersRound; batch: Batch | null } {
  const now = deps.clock.now();
  const nowMs = now.getTime();
  const draft = new Draft(deps.snapshot, { clock: deps.clock, ids: deps.ids, now });
  draft.origin = "order";
  const ctx: OrderCtx = {
    draft, locked: deps.snapshot,
    appliedIds: {}, cancelled: new Set(), already: new Set(deps.knownIds),
  };
  const receipts: OrderReceipt[] = [];
  const gap: OrdersRound["gap"] = [];
  const cursor = { ...deps.status.orders_cursor };
  const gaps = { ...deps.status.gaps };
  const blocked = new Set<string>();
  let applied = 0, failed = 0, misfiled = 0, stopped = false, message: string | undefined;
  const stoppedSources = new Set<string>();

  const grouped = new Map<string, OrderLine[]>();
  for (const line of sortLines(lines)) {
    const k = keyOf(line);
    const list = grouped.get(k) ?? [];
    list.push(line);
    grouped.set(k, list);
  }

  const allSorted = sortLines(lines);
  for (const line of allSorted) {
    const k = keyOf(line);
    if (stoppedSources.has(k)) continue;
    if (line.op === "invalid_line") {
      receipts.push(receipt(line, "invalid", deps, { message: "行无法解析" }));
      failed += 1;
      continue;
    }
    if (ctx.already.has(line.order_id) || receipts.some((r) => r.order_id === line.order_id && r.status !== "gap")) {
      receipts.push(receipt(line, "duplicate", deps, { message: "重复指令" }));
      continue;
    }
    if (ctx.cancelled.has(line.order_id)) {
      receipts.push(receipt(line, "cancelled", deps, { message: "已撤销" }));
      continue;
    }
    if (line.depends_on?.some((id) => blocked.has(id) || receipts.some((r) => r.order_id === id && (r.status === "conflict" || r.status === "invalid" || r.status === "blocked")))) {
      receipts.push(receipt(line, "blocked", deps, { message: "依赖未成功" }));
      blocked.add(line.order_id);
      continue;
    }
    const last = cursor[k] ?? 0;
    if (line.source_seq > last + 1) {
      const mem = deps.gapMemory[k];
      const sinceIso = gaps[k]?.since;
      const sinceMs = mem?.sinceMs ?? (sinceIso ? Date.parse(sinceIso) : nowMs);
      if (!gaps[k]) gaps[k] = { missing: last + 1, since: deps.clock.storageIso(new Date(sinceMs)) };
      deps.gapMemory[k] = { missing: last + 1, sinceMs };
      if (nowMs - sinceMs >= GAP_WAIT_MS) {
        receipts.push(receipt({ ...line, source_seq: last + 1, order_id: line.order_id }, "gap", deps, { message: "缺号超时" }));
        gap.push({ source: k, seq: last + 1 });
        stoppedSources.add(k);
        message = message ?? "有来源缺号，已暂停该来源";
      } else {
        stoppedSources.add(k);
      }
      continue;
    }
    if (line.source_seq <= last) {
      receipts.push(receipt(line, "duplicate", deps, { message: "序号已处理" }));
      continue;
    }
    const planned = planOrder(line, ctx);
    if (planned.kind === "receipt") {
      receipts.push(receipt(line, planned.status, deps, { message: planned.message }));
      if (planned.status === "misfiled") misfiled += 1;
      else if (planned.status === "conflict") { failed += 1; blocked.add(line.order_id); }
      else if (planned.status === "invalid") failed += 1;
      if (planned.status !== "misfiled") cursor[k] = line.source_seq;
      if (gaps[k]) { delete gaps[k]; delete deps.gapMemory[k]; }
      continue;
    }
    if (!planned.outcome.ok) {
      receipts.push(receipt(line, "invalid", deps, { message: planned.outcome.error.code }));
      failed += 1;
      cursor[k] = line.source_seq;
      continue;
    }
    if (planned.recordId) ctx.appliedIds[line.order_id] = planned.recordId;
    ctx.already.add(line.order_id);
    const seqBefore = deps.snapshot.seq.pending ?? null;
    receipts.push(receipt(line, "applied", deps, {
      record_id: planned.recordId ?? null,
      assigned_no: planned.assignedNo ?? null,
      seq_before: seqBefore,
      seq_after: seqBefore === null ? 1 : seqBefore + 1,
    }));
    applied += 1;
    cursor[k] = line.source_seq;
    if (gaps[k]) { delete gaps[k]; delete deps.gapMemory[k]; }
  }

  const last = draft.batch({
    type: "order_apply",
    before: {},
    after: { order_ids: receipts.filter((r) => r.status === "applied").map((r) => r.order_id), table: "pending" },
    origin: "order",
  });
  const day = deps.clock.storageDay(now);
  const appends = [...(last.appends ?? []), { target: "orders_receipts" as const, day, rows: receipts as unknown as Record<string, unknown>[] }];
  const prev = deps.status;
  const nextStatus: PluginStatusDoc = { ...prev, orders_cursor: cursor, gaps, last_error: message ?? null };
  const existing = deps.snapshot.files.pluginStatus?.text != null;
  const expectSeq = existing ? (typeof prev.seq === "number" && prev.seq >= 1 ? prev.seq : 1) : null;
  const seq = (expectSeq ?? 0) + 1;
  const statusEntry = { key: "pluginStatus" as const, expectSeq, text: JSON.stringify({ ...nextStatus, seq }, null, 2) };
  const entries = [...last.entries.filter((e: { key: string }) => e.key !== "pluginStatus"), statusEntry];
  if (receipts.length === 0 && last.entries.length === 0) {
    const onlyStatus = Object.keys(gaps).join() !== Object.keys(deps.status.gaps).join();
    if (!onlyStatus) {
      return { round: { receipts, applied, failed, gap, misfiled, stopped, message, cursor, gaps, appliedIds: ctx.appliedIds }, batch: null };
    }
  }
  const batch: Batch = { ...last, entries, appends };
  return { round: { receipts, applied, failed, gap, misfiled, stopped, message, cursor, gaps, appliedIds: ctx.appliedIds }, batch };
}

export async function processOrders(deps: ProcessDeps): Promise<{ round: OrdersRound; batch: Batch | null }> {
  const lines = await collectOrders(deps.files, deps.root);
  return processCollected(lines, deps);
}

/** 供 commit 失败时丢弃已计划的回执。 */
export function emptyFailedRound(message: string, status: PluginStatusDoc): { round: OrdersRound; batch: null } {
  return {
    round: { receipts: [], applied: 0, failed: 1, gap: [], misfiled: 0, stopped: true, message, cursor: status.orders_cursor, gaps: status.gaps, appliedIds: {} },
    batch: null,
  };
}

