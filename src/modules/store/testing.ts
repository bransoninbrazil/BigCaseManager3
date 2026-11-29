/** 界面测试用：内存 BC/ + 真实 store 实现（不是 mock），固定 2026-01-05、假名。 */
import type { Store, SourceKindInput } from "./contract";
import { mapSourceKind } from "./contract";
import type { FilePort, SafeWriteV2, RecoverBatches } from "../safe-write/contract";
import { memoryFiles, memorySafeWriteV2 } from "../safe-write/testing";
import { recoverBatches } from "../safe-write/contract";
import { readSeqOf } from "../repo/contract";
import { createTimezone } from "../timezone/contract";
import { createStore } from "./contract";
import type { XlsxIo } from "../xlsx-io/contract";
import type { OpsApi } from "./impl/ops-api";

export async function loadXlsxFromModule(): Promise<XlsxIo> {
  const m = await import("../xlsx-io/contract");
  return {
    MAX_XLSX_BYTES: m.MAX_XLSX_BYTES,
    COLS_17: m.COLS_17,
    XLSX_SHEET_ITEMS: m.XLSX_SHEET_ITEMS,
    TEMPLATE_FILENAME: m.TEMPLATE_FILENAME,
    writeXlsx: m.writeXlsx,
    readXlsx: m.readXlsx,
    builtInTemplate: m.builtInTemplate,
    formatExportInstant: m.formatExportInstant,
    parseImportInstant: m.parseImportInstant,
    mapColumns: m.mapColumns,
    cell: m.cell,
  };
}

export async function loadOpsFromModule(): Promise<OpsApi> {
  const m = await import("./impl/ops/bundle");
  return m.getOpsApi();
}
export interface MemoryStoreOptions { source?: SourceKindInput; vaultName?: string; deviceId?: string; nowIso?: string; nowRef?: { iso: string }; displayTimeZone?: string; mine?: readonly string[]; isMobile?: boolean;
  /** v2 追加：包一层内存 v2（做故障注入）；recover 缺省用 safe-write 的 recoverBatches。 */
  wrapSafeWrite?: (inner: SafeWriteV2) => SafeWriteV2; recover?: RecoverBatches }
export async function createMemoryStore(files: Record<string, string>, options?: MemoryStoreOptions): Promise<{ store: Store; files: FilePort }> {
  const filesPort = memoryFiles(files);
  const nowRef = options?.nowRef ?? { iso: options?.nowIso ?? "2026-01-05T15:00:00.000Z" };
  const clock = createTimezone({ now: () => new Date(nowRef.iso), deviceTimeZone: options?.displayTimeZone ?? "UTC" });
  let sw: SafeWriteV2 = memorySafeWriteV2(filesPort, { readSeq: readSeqOf });
  if (options?.wrapSafeWrite) sw = options.wrapSafeWrite(sw);
  const store = await createStore({
    files: filesPort,
    vaultName: options?.vaultName ?? "",
    deviceId: options?.deviceId ?? "",
    clock,
    mine: options?.mine ?? [],
    initialSource: mapSourceKind(options?.source),
    safeWrite: sw,
    recover: options?.recover ?? recoverBatches,
    loadXlsx: loadXlsxFromModule,
    loadOps: loadOpsFromModule,
    isMobile: options?.isMobile,
  });
  return { store, files: filesPort };
}

/** Start a desktop store using the same plugin activation and writer lease as a user. */
export async function createWriterStore(files: Record<string, string>, options?: MemoryStoreOptions) {
  const result = await createMemoryStore({
    ".obsidian/community-plugins.json": JSON.stringify(["bigcase-manager-three"]),
    ...files,
  }, { deviceId: "test-writer", ...options, source: "official-rw" });
  const claim = await result.store.claimWriter();
  if (!claim.ok) throw new Error(`Test writer lease failed: ${claim.error.code}`);
  return result;
}
