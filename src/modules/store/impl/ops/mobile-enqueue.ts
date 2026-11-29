/** 手机 apply：新建/完成/打卡/改期写成正式源 orders/mobile/<deviceId>-YYYY-MM-DD.jsonl。 */
import type { ApplyResult, ItemInput, Op } from "../../contract";
import { ROOTS } from "../../../repo/contract";
import { emit, eventSeq, type StoreRuntime } from "../source";

function defaultId(rt: StoreRuntime): string {
  return `mob_${(rt.deps.createId ?? (() => Math.random().toString(36).slice(2, 12)))()}`;
}

function asSet(input: Partial<ItemInput> | undefined): Record<string, unknown> | undefined {
  if (!input) return undefined;
  const set: Record<string, unknown> = {};
  if (input.work !== undefined) set["具体工作"] = input.work;
  if (input.short !== undefined) set["简称"] = input.short;
  if (input.primary !== undefined) set["一级标签"] = input.primary;
  if (input.secondary !== undefined) set["二级标签"] = input.secondary;
  if (input.caseId !== undefined) set["父事项"] = input.caseId;
  if (input.due !== undefined) set["计划完成时间"] = input.due;
  if (input.target !== undefined) set["事项目标完成时间"] = input.target;
  if (input.status !== undefined) set["状态"] = input.status;
  if (input.owners !== undefined) set["负责人"] = input.owners;
  if (input.helpers !== undefined) set["协助人"] = input.helpers;
  if (input.kind !== undefined) set["任务属性"] = input.kind;
  if (input.note !== undefined) set["备注"] = input.note;
  if (input.rhythm !== undefined) set["跟进节奏"] = input.rhythm;
  if (input.urgent !== undefined) set["紧急"] = input.urgent;
  return Object.keys(set).length > 0 ? set : undefined;
}

function mapOp(op: Op): { op: string; table?: string; record_id?: string; set?: Record<string, unknown> } | null {
  switch (op.kind) {
    case "item.create":
      return { op: "create", table: "未完事项管理清单", set: asSet(op.input) };
    case "item.update":
      return { op: "update", table: "未完事项管理清单", record_id: op.ref.recordId, set: asSet(op.patch) };
    case "item.complete":
      return { op: "set_status", table: "未完事项管理清单", record_id: op.ref.recordId, set: { 状态: "完成" } };
    case "item.completeStage": {
      const set: Record<string, unknown> = { 状态: "完成" };
      if (op.next?.due !== undefined) set["计划完成时间"] = op.next.due;
      if (op.next?.rhythm !== undefined) set["跟进节奏"] = op.next.rhythm;
      if (op.next?.work !== undefined) set["具体工作"] = op.next.work;
      return { op: "set_status", table: "未完事项管理清单", record_id: op.ref.recordId, set };
    }
    case "item.setWhole":
      return { op: "set_status", table: "未完事项管理清单", record_id: op.ref.recordId, set: { 状态: op.status } };
    case "item.reschedule":
      return { op: "update", table: "未完事项管理清单", record_id: op.ref.recordId, set: { 改期: op.to } };
    case "item.postpone":
      return { op: "update", table: "未完事项管理清单", record_id: op.ref.recordId, set: { 计划完成时间: op.due } };
    case "day.check":
      return { op: "log", table: op.ref.table === "routine" ? "例行管理事项" : "下属日常工作清单-工程", record_id: op.ref.recordId, set: { 打卡: true, actId: op.ref.actId } };
    default:
      return null;
  }
}

async function nextSeq(rt: StoreRuntime, path: string): Promise<number> {
  let text = "";
  try { text = await rt.files.read(path); } catch { return 1; }
  let max = 0;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const rec = JSON.parse(line) as { source_seq?: number };
      if (typeof rec.source_seq === "number" && rec.source_seq > max) max = rec.source_seq;
    } catch { /* 跳过坏行 */ }
  }
  return max + 1;
}

export async function enqueueMobileOp(rt: StoreRuntime, op: Op): Promise<ApplyResult> {
  const mapped = mapOp(op);
  if (mapped === null) return { ok: false, error: { code: "unsupported_op" } };
  const day = rt.deps.clock.storageDay(rt.deps.clock.now());
  const deviceId = rt.deps.deviceId || "device";
  const dir = `${ROOTS.readonly.replace(/\/$/, "")}/orders/mobile`;
  const path = `${dir}/${deviceId}-${day}.jsonl`;
  try { await rt.files.mkdir(dir); } catch { /* ok */ }
  const seq = await nextSeq(rt, path);
  const created = rt.deps.clock.storageIso(rt.deps.clock.now());
  const lineObj: Record<string, unknown> = {
    schema: "bigcase-order/v1",
    order_id: defaultId(rt),
    source: "mobile",
    source_seq: seq,
    created_at: created,
    author: deviceId,
    op: mapped.op,
  };
  if (mapped.table) lineObj.table = mapped.table;
  if (mapped.record_id) lineObj.record_id = mapped.record_id;
  if (mapped.set) lineObj.set = mapped.set;
  const line = JSON.stringify(lineObj);
  let prev = "";
  try { prev = await rt.files.read(path); } catch { prev = ""; }
  if (prev && !prev.endsWith("\n")) prev += "\n";
  const next = `${prev}${line}\n`;
  try {
    await rt.files.write(path, next);
    const back = await rt.files.read(path);
    if (back !== next) return { ok: false, error: { code: "io_failed" } };
  } catch {
    return { ok: false, error: { code: "io_failed" } };
  }
  emit(rt, { revision: rt.revision, seq: eventSeq(rt), changed: ["orders"], reason: "apply" });
  return { ok: true, revision: rt.revision, changed: ["orders"], queued: true };
}
