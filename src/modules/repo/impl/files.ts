import { SAFE_WRITE_MANIFEST_DIR, SAFE_WRITE_LOCK_DIR, SAFE_WRITE_TRASH_DIR } from "../../safe-write/contract";
export type FileKey = "pending" | "daily" | "routine" | "temporary" | "identity" | "logTable"
  | "categories" | "catalog" | "caseOrder" | "routineOrder" | "dailyOrder" | "trash" | "dayMarks" | "people" | "peopleLocal"
  | "botsSeed" | "pluginStatus" | "tablesMerge" | "actions" | "orders" | "backups" | "excelLocal" | "peopleReceipts"
  | "ordersReceipts" | "queue" | "archive" | "identityJson";
export interface FileDescriptor { relative: string; schema: string | null; sequenced: boolean; writable: boolean }
export type FilesTable = Readonly<Record<FileKey, FileDescriptor>>;
/**
 * 沙盒分层：sandbox = 数据副本根（copyTreeExclusive 目标）；_sw、_sw/locks、_trash 在 sandboxHome 下与 data/ 并列。
 * official-rw 写入正式根 ROOTS.readonly；safe-write / 可撤销快照放在 officialHome，不进正式 bigcase 表目录。
 */
const SANDBOX_HOME = "99-System/bigcase-bcm2-sandbox/";
const OFFICIAL_HOME = "99-System/bigcase-bcm2-official/";
export const ROOTS = Object.freeze({ readonly: "99-System/bigcase/", sandboxHome: SANDBOX_HOME, officialHome: OFFICIAL_HOME, sandbox: `${SANDBOX_HOME}data/` });
/** safe-write 目录选项：锁/清单/回收都在沙盒根内（不在 data/ 内，免得 copyTreeExclusive 把 data/ 判为已存在）。 */
export const SANDBOX_DIRS = Object.freeze({
  manifestDir: `${SANDBOX_HOME}${SAFE_WRITE_MANIFEST_DIR}`,
  lockDir: `${SANDBOX_HOME}${SAFE_WRITE_LOCK_DIR}`,
  trashDir: `${SANDBOX_HOME}${SAFE_WRITE_TRASH_DIR}`,
  undoDir: `${SANDBOX_HOME}_undo/`,
});
/** 正式可写源的 safe-write 与撤销快照目录（与 99-System/bigcase/ 并列）。 */
export const OFFICIAL_DIRS = Object.freeze({
  manifestDir: `${OFFICIAL_HOME}${SAFE_WRITE_MANIFEST_DIR}`,
  lockDir: `${OFFICIAL_HOME}${SAFE_WRITE_LOCK_DIR}`,
  trashDir: `${OFFICIAL_HOME}${SAFE_WRITE_TRASH_DIR}`,
  undoDir: `${OFFICIAL_HOME}_undo/`,
});
/** 重建沙盒时旧 data/ 归档位置：<沙盒根>/_trash/data-<YYYYMMDD-HHmmss>。 */
export const sandboxArchiveOf = (stamp: string): string => `${SANDBOX_DIRS.trashDir}/data-${stamp}`;
/** 只读 load 不生成缺失文件。actions/orders/backups 为目录；模板由 repo 内拼接。 */
export const FILES: FilesTable = Object.freeze({
  pending: { relative: "tables/GBOT多维表格-未完事项管理清单.json", schema: null, sequenced: true, writable: true },
  daily: { relative: "tables/GBOT多维表格-下属日常工作清单-工程.json", schema: null, sequenced: true, writable: true },
  routine: { relative: "tables/GBOT多维表格-例行管理事项.json", schema: null, sequenced: true, writable: true },
  temporary: { relative: "tables/GBOT多维表格-临时追加工作记录.json", schema: null, sequenced: true, writable: false },
  identity: { relative: "tables/GBOT多维表格-下属飞书身份映射-工程.json", schema: null, sequenced: true, writable: false },
  logTable: { relative: "tables/GBOT多维表格-日志记录-工程.json", schema: null, sequenced: true, writable: false },
  categories: { relative: "categories.json", schema: "bigcase-categories/v1", sequenced: true, writable: true },
  catalog: { relative: "catalog.json", schema: "bigcase-catalog/v1", sequenced: true, writable: true },
  caseOrder: { relative: "case-order.json", schema: "bigcase-case-order/v1", sequenced: true, writable: true },
  routineOrder: { relative: "routine-order.json", schema: "bigcase-routine-order/v1", sequenced: true, writable: true },
  dailyOrder: { relative: "daily-order.json", schema: "bigcase-daily-order/v1", sequenced: true, writable: true },
  trash: { relative: "trash.json", schema: "bigcase-trash/v1", sequenced: true, writable: true },
  dayMarks: { relative: "day-marks.json", schema: "bigcase-day-marks/v1", sequenced: true, writable: true },
  people: { relative: "people.json", schema: null, sequenced: false, writable: false },
  peopleLocal: { relative: "people-local.json", schema: "bigcase-people-local/v1", sequenced: false, writable: true },
  botsSeed: { relative: "bots-seed.json", schema: null, sequenced: false, writable: false },
  pluginStatus: { relative: "plugin-status.json", schema: "bigcase-plugin-status/v1", sequenced: false, writable: true },
  tablesMerge: { relative: "tables-merge.json", schema: "bigcase-tables-merge/v2", sequenced: false, writable: true },
  actions: { relative: "actions/", schema: null, sequenced: true, writable: true },
  orders: { relative: "orders/", schema: null, sequenced: false, writable: false },
  backups: { relative: "tables-backup/", schema: null, sequenced: false, writable: false },
  excelLocal: { relative: "excel-local.json", schema: "bigcase-excel-local/v1", sequenced: true, writable: true },
  peopleReceipts: { relative: "people-sync/", schema: null, sequenced: false, writable: false },
  ordersReceipts: { relative: "orders-receipts/", schema: null, sequenced: false, writable: true },
  queue: { relative: "queue/", schema: null, sequenced: false, writable: true },
  archive: { relative: "archive/", schema: null, sequenced: false, writable: true },
  identityJson: { relative: "identity.json", schema: "bigcase-identity/v1", sequenced: true, writable: true },
});
/** 彻底删除归档路径：沙盒根落在沙盒 _trash，其余（含只读根）落在库根 _trash。 */
export const purgedPathOf = (root: string, day: string): string =>
  root === ROOTS.sandbox
    ? `${SANDBOX_DIRS.trashDir}/bigcase-purged-${day}.jsonl`
    : `_trash/bigcase-purged-${day}.jsonl`;
