import type { CycleRule } from "../recurrence/contract";
/** L2 领域底座。保留未知磁盘键；不新增链 ID。日期仅存储 ISO 原值。 */
export type Status = "未开始" | "进行中" | "延期" | "完成" | "取消";
export type OpenStatus = Exclude<Status, "完成" | "取消">;
export type SourceKind = "official-rw" | "official-ro" | "sandbox";
/** 兼容旧版设置。3.1.1 将全部历史来源值统一迁移到正式数据·可写。 */
export type SourceKindInput = SourceKind | "readonly";
export function mapSourceKind(raw: string | null | undefined): SourceKind {
  void raw;
  return "official-rw";
}
export function isWritableSourceKind(kind: SourceKind): boolean {
  return kind === "official-rw" || kind === "sandbox";
}
export interface Item {
  recordId: string; kind: "未完事项" | "临时追加"; name: string;
  primary: string; secondary: string; caseId: string | null;
  status: Status; owners: readonly string[]; helpers: readonly string[];
  due: string | null; target: string | null; rhythm: string | null;
  /** 0.0.6：磁盘列「跟进频率」只读提示；解析后给出，写入不得改该列。 */
  rhythmHint?: string | null;
  createdAt: string | null; number: string; note: string; urgent: boolean; archived: boolean;
  /** 0.0.2（a-002-18）：磁盘列「完成时间」原值。实现后改必填。 */
  doneAt?: string | null;
}
export interface Case {
  caseId: string; name: string; primary: string; secondary: string;
  number: string; status: Status; archived: boolean;
  /** 负责人（磁盘列 负责人，同 Item.owners）；行内新建大事项时取该事项负责人。 */
  owners: readonly string[];
  /** 0.0.4：磁盘列「计划完成时间」。实现后缺省为 null，可改为必填。 */
  due?: string | null;
}
export interface Person {
  id: string; name: string; aliases: readonly string[]; bot: boolean; inactive: boolean;
  /** 0.0.7：有飞书 id 才为 true；不把 id 本身交给界面。 */
  hasFeishuId?: boolean;
  /** 0.0.7：有飞书 id 时为飞书名，否则等于 name。 */
  displayName?: string;
  pending?: boolean;
}
export interface CatalogNode { primary: string; code: string; secondaries: readonly string[] }
export type DailyStatus = "未启动" | "紧急进行中" | "正常开展中" | "延期" | "已完成" | "取消";
export interface RoutineAct {
  id: string; text: string; kind: string; time: string | null; startDay: string; action: string;
  owners: readonly string[]; helpers: readonly string[];
  ownerIds: readonly string[]; helperIds: readonly string[];
  tz: string; rule: CycleRule;
}
export interface RoutineGroup {
  recordId: string; name: string; note: string | null;
  primary: string; secondary: string;
  owners: readonly string[]; helpers: readonly string[];
  acts: readonly RoutineAct[];
}
export interface Daily {
  recordId: string; name: string;
  itemNumber: string | null; caseTitle: string | null;
  caseId: string | null; itemId: string | null;
  primary: string; secondary: string;
  owners: readonly string[]; helpers: readonly string[];
  due: string | null; feedbackAt: string | null; progress: string | null; percent: number | null;
  status: DailyStatus | null; statusRaw: unknown;
}
export interface TrashEntry {
  trashId: string; kind: "case" | "item" | "routine" | "routine-act" | "daily" | "daily-group" | "person";
  deletedAt: string; records?: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  caseId?: string | null; itemIds?: readonly string[];
  [key: string]: unknown;
}
export type ParseResult<T> = { ok: true; value: T } | { ok: false; code: "parse_failed"; path: string };
export interface SchemaPort {
  parseTable(text: string, path: string): ParseResult<import("../repo/contract").TableFile>;
  parseTrash(text: string): ParseResult<{ schema: "bigcase-trash/v1"; seq: number; entries: readonly TrashEntry[] }>;
  parseItem(raw: Readonly<Record<string, unknown>>): ParseResult<Item | Case>;
}
export { parseTable, parseTrash, parseItem } from "./impl/parse";
export { parseRoutine } from "./impl/parse-routine";
export { parseDaily } from "./impl/parse-daily";
export { serializeRoutineActs } from "./impl/serialize-routine";
export { parseExcelLocal } from "./impl/parse-excel-local";
export type { ExcelLocalDoc } from "./impl/parse-excel-local";
