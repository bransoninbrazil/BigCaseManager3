import type { OrderLine } from "../contract";
import { ORDER_SOURCES, type OrderSource } from "../constants";

export function isSource(s: string): s is OrderSource {
  return (ORDER_SOURCES as readonly string[]).includes(s);
}

export function completeLines(text: string): { complete: string[]; rest: string } {
  const parts = text.split("\n");
  const rest = parts.pop() ?? "";
  return { complete: parts, rest };
}

export function parseOrderLine(raw: string, path: string, dirSource: string, mobileDevice?: string): OrderLine | { invalid: string } {
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return { invalid: "不是 JSON" }; }
  if (typeof v !== "object" || v === null || Array.isArray(v)) return { invalid: "不是对象" };
  const rec = v as Record<string, unknown>;
  if (rec["schema"] !== "bigcase-order/v1") return { invalid: "schema 不符" };
  if (typeof rec["order_id"] !== "string" || rec["order_id"] === "") return { invalid: "缺 order_id" };
  if (typeof rec["source"] !== "string") return { invalid: "缺 source" };
  if (typeof rec["source_seq"] !== "number" || !Number.isInteger(rec["source_seq"]) || rec["source_seq"] < 1) return { invalid: "source_seq 无效" };
  if (typeof rec["created_at"] !== "string") return { invalid: "缺 created_at" };
  if (typeof rec["author"] !== "string") return { invalid: "缺 author" };
  if (typeof rec["op"] !== "string") return { invalid: "缺 op" };
  const ref = rec["record_ref"];
  let record_ref: { order_id: string } | undefined;
  if (ref !== undefined) {
    if (typeof ref !== "object" || ref === null || typeof (ref as { order_id?: unknown }).order_id !== "string") {
      return { invalid: "record_ref 无效" };
    }
    record_ref = { order_id: (ref as { order_id: string }).order_id };
  }
  return {
    schema: "bigcase-order/v1",
    order_id: rec["order_id"],
    source: rec["source"],
    source_seq: rec["source_seq"],
    created_at: rec["created_at"],
    author: rec["author"],
    authorized_by: typeof rec["authorized_by"] === "string" ? rec["authorized_by"] : undefined,
    op: rec["op"],
    table: typeof rec["table"] === "string" ? rec["table"] : undefined,
    record_id: typeof rec["record_id"] === "string" ? rec["record_id"] : undefined,
    record_ref,
    set: typeof rec["set"] === "object" && rec["set"] !== null && !Array.isArray(rec["set"]) ? rec["set"] as Record<string, unknown> : undefined,
    expect: typeof rec["expect"] === "object" && rec["expect"] !== null && !Array.isArray(rec["expect"]) ? rec["expect"] as Record<string, unknown> : undefined,
    depends_on: Array.isArray(rec["depends_on"]) ? rec["depends_on"].filter((x): x is string => typeof x === "string") : undefined,
    reason: typeof rec["reason"] === "string" ? rec["reason"] : undefined,
    note: typeof rec["note"] === "string" ? rec["note"] : undefined,
    raw, path, dirSource, mobileDevice,
  };
}
