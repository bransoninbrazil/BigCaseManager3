/** L2 排单：只读 orders/，回执经 Batch.appends 写 orders-receipts/；落表发号走 item-ops。 */
export { ORDER_SOURCES, GAP_WAIT_MS, ARCHIVE_DAYS, OPS, type OrderSource } from "./constants";

export type ReceiptStatus = "applied" | "duplicate" | "conflict" | "invalid" | "blocked" | "gap" | "too_late" | "cancelled" | "misfiled";

export interface OrderLine {
  schema: "bigcase-order/v1";
  order_id: string;
  source: string;
  source_seq: number;
  created_at: string;
  author: string;
  authorized_by?: string;
  op: string;
  table?: string;
  record_id?: string;
  record_ref?: { order_id: string };
  set?: Record<string, unknown>;
  expect?: Record<string, unknown>;
  depends_on?: readonly string[];
  reason?: string;
  note?: string;
  raw: string;
  path: string;
  dirSource: string;
  mobileDevice?: string;
}

export interface OrderReceipt {
  schema: "bigcase-order-receipt/v1";
  order_id: string;
  source: string;
  source_seq: number;
  status: ReceiptStatus;
  table?: string;
  record_id?: string | null;
  assigned_no?: string | null;
  seq_before?: number | null;
  seq_after?: number | null;
  applied_at: string;
  device: string;
  message?: string;
}

export interface OrdersRound {
  receipts: OrderReceipt[];
  applied: number;
  failed: number;
  gap: { source: string; seq: number }[];
  misfiled: number;
  stopped: boolean;
  message?: string;
  statusText?: string;
  cursor: Record<string, number>;
  gaps: Record<string, { missing: number; since: string }>;
  appliedIds: Record<string, string>;
}

export { parseOrderLine, completeLines, isSource } from "./impl/parse";
export { processOrders, emptyFailedRound } from "./impl/process";
export { archiveOld } from "./impl/archive";
export { flushQueue, discardPluginFile, listQueue, type QueueItem } from "./impl/queue";
export { planOrder } from "./impl/apply-op";
