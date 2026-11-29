/** 兼容 GLeader：一天一个 JSONL 文件，一个 op 一行（包括批量删/恢复）。 */
export interface JournalLine {
  seq: number; action_id: string; ts: string;
  base_snapshot: { name: string; generated_at: string };
  table: "pending" | "daily_work" | "routine" | "people"; record_id?: string;
  type: string; before: Readonly<Record<string, unknown>>; after: Readonly<Record<string, unknown>>;
  source: "plugin"; origin?: "ui" | "order"; order_id?: string; order_source?: string; [key: string]: unknown;
}
export interface Journal {
  /** 纯函数；storage day 来自 timezone；返回恰好一行，以 LF 结尾。 */
  encode(line: JournalLine): { day: string; line: string };
  /** 通过 Repo 的同事务 intent 实现，不能另开 FilePort。回读确认；action_id 去重。 */
  append(line: JournalLine): Promise<{ ok: true; seq: number } | { ok: false; code: "io_failed" | "seq_conflict" | "safe_write_unavailable" }>;
}
import type { TimezonePort } from "../timezone/contract";
/** 纯函数：按存储时区（+08:00）分日，返回 actions/<day>.jsonl 的一行（LF 结尾）。 */
export type EncodeJournalLine = (line: Omit<JournalLine, "seq" | "ts">, at: Date, seq: number, clock: TimezonePort) => { day: string; path: string; line: string };
export { encodeJournalLine } from "./impl/encode";
