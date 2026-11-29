/**
 * The single public data API for pages. Query is synchronous and reads one
 * in-memory snapshot; mutations are serialized through apply().
 */
import type { SourceKindInput } from "../schema/contract";
import type { FilePort, SafeWriteV2, RecoverBatches } from "../safe-write/contract";
import type { TimezonePort } from "../timezone/contract";
import type { XlsxIo } from "../xlsx-io/contract";
import type { OpsApi } from "./impl/ops-api";
import type {
  ApplyResult,
  BackgroundTick,
  CalendarCell,
  CalendarCellItem,
  CalendarDayList,
  CalendarFixedRow,
  CalendarMode,
  CalendarRange,
  CalendarResult,
  CalendarRoutineChip,
  CalendarScale,
  CalendarSpec,
  CaseInput,
  CaseRef,
  CaseRow,
  CatalogCounts,
  CatalogEntry,
  CatalogResult,
  CatalogSpec,
  CheckIssue,
  CheckReport,
  CommandBase,
  DailyGroupRow,
  DailyInput,
  DailyPageResult,
  DailyPageSpec,
  DailyRow,
  DayRef,
  DoneDay,
  DoneResult,
  DoneRow,
  DoneSpec,
  ErrorCode,
  ExcelCol,
  ExcelDate,
  ExcelFacet,
  ExcelFile,
  ExcelFilters,
  ExcelResult,
  ExcelRow,
  ExcelSort,
  ExcelSpec,
  ExcelStatusTab,
  ExcelWho,
  FlowGroup,
  FlowResult,
  FlowSpec,
  ImportPerson,
  ImportPreview,
  ImportPreviewRow,
  ImportSkipReason,
  ImportStatus,
  ItemInput,
  ItemRef,
  ItemRow,
  LeaseState,
  MoveTarget,
  Op,
  Options,
  OptionsResult,
  OptionsSpec,
  PendingWrite,
  PendingWriteSource,
  PendingWrites,
  PendingWritesFilter,
  PeopleGroupRow,
  PeoplePageResult,
  PeopleRow,
  PeopleSpec,
  PersonGroup,
  QueryResult,
  QuerySpec,
  RecentWrite,
  Result,
  RoutineActInput,
  RoutineActRow,
  RoutineGroupRow,
  RoutineResult,
  RoutineSpec,
  SandboxResult,
  SourceState,
  StagesResult,
  StagesSpec,
  StartBackgroundOptions,
  StoreError,
  StoreEvent,
  StoreWarning,
  TodayBucket,
  TodayCard,
  TodayDoneDay,
  TodayDoneRow,
  TodayFixedRow,
  TodayGroup,
  TodayResult,
  TodaySpec,
  TodayUndated,
  TrashResult,
  TrashRow,
  TrashSpec,
} from "./types";

export type { Item, Case, Person, Status, OpenStatus, SourceKind, SourceKindInput, TrashEntry } from "../schema/contract";
export { INTERNAL_EDITION_ID, parseEnabledPlugins } from "../write-guard/contract";
export { mapSourceKind, isWritableSourceKind } from "../schema/contract";
export type { Journal, JournalLine } from "../journal-lite/contract";
export { UNASSIGNED_SECONDARY_NAME } from "../catalog-store/contract";
export type * from "./types";

export interface Store {
  query(spec: FlowSpec): FlowResult;
  query(spec: TrashSpec): TrashResult;
  query(spec: OptionsSpec): OptionsResult;
  query(spec: DoneSpec): DoneResult;
  query(spec: StagesSpec): StagesResult;
  query(spec: CatalogSpec): CatalogResult;
  query(spec: TodaySpec): TodayResult;
  query(spec: ExcelSpec): ExcelResult;
  query(spec: PeopleSpec): PeoplePageResult;
  query(spec: QuerySpec): QueryResult;
  apply(op: Op): Promise<ApplyResult>;
  exportExcel(): Promise<Result<ExcelFile>>;
  excelTemplate(): Promise<Result<ExcelFile>>;
  previewImport(bytes: Uint8Array): Promise<Result<ImportPreview>>;
  leaseState(): LeaseState;
  claimWriter(): Promise<Result<LeaseState>>;
  inspectData(): CheckReport;
  repairData(expectRevision: number): Promise<ApplyResult>;
  upgradeData(expectRevision: number): Promise<ApplyResult>;
  startBackground(options?: StartBackgroundOptions): void;
  stopBackground(): void;
  tickBackground(): Promise<Result<BackgroundTick>>;
  lastBackgroundResult(): BackgroundTick | null;
  pendingWrites(filter?: PendingWritesFilter): Promise<PendingWrites>;
  /** 最近一次成功写入留下的可撤销快照（正式可写与沙盒）。 */
  recentWrites(): readonly RecentWrite[];
  /** 撤销指定写入（仅最近一条）。正式数据亦可。 */
  undoWrite(id: string): Promise<Result<{ revision: number }>>;
  discardPluginQueue(tableOrId: string, file?: string): Promise<Result<{ moved: string }>>;
  subscribe(listener: (e: StoreEvent) => void): () => void;
  source(): SourceState;
  setSource(kind: SourceKindInput): Promise<Result<{ revision: number }>>;
  /** 默认已存在则 sandbox_exists；显式 rebuild:true 才将旧沙盒移到 _trash，绝不删除。 */
  createSandbox(options?: { rebuild?: boolean }): Promise<SandboxResult>;
  reload(): Promise<Result<{ revision: number }>>;
}
export interface StoreDeps {
  /** 以库根为根的 FilePort（Obsidian vault.adapter 由 L4 包装）。 */
  files: FilePort;
  vaultName: string;
  configDir?: string;
  deviceId: string;
  clock: TimezonePort;
  /** 「我的」名字和别名。 */
  mine: readonly string[];
  createId?: () => string;
  /** 公开版所有来源设置迁移到 official-rw；正式写入仍需本机租约。 */
  initialSource?: SourceKindInput;
  /** v2 追加：缺省 createSafeWriteV2(files, { readSeq: readSeqOf, ...SANDBOX_DIRS })（锁/清单/回收在沙盒根内、data/ 外）；测试注入替身。null 仍表示不可用 → safe_write_unavailable。 */
  safeWrite?: SafeWriteV2 | null;
  /** 启动时仅写入端恢复当前源的批次；新设备获准接管后先恢复再领取租约。恢复失败时仍可读取。 */
  recover?: RecoverBatches;
  /** Lazily initialize spreadsheet and operation modules included in main.js. */
  loadXlsx?: () => Promise<XlsxIo>;
  loadOps?: () => Promise<OpsApi>;
  /** 可选：监听库内路径变化，回调后由数据层 400ms 合并再只读 load。 */
  watchVault?: (paths: readonly string[], onChange: () => void) => () => void;
  /** 0.0.8：手机端。为 true 时，新建/完成/打卡/改期写成 orders/mobile 排单，不落表。 */
  isMobile?: boolean;
}

/** 创建并加载 Store；挂载失败仍返回带 source().reason 的 Store。 */
export { createStore } from "./impl/create-store";
export async function loadXlsx(): Promise<XlsxIo> {
  return import("../xlsx-io/contract");
}

export async function loadOps(): Promise<OpsApi> {
  return (await import("./impl/ops/bundle")).getOpsApi();
}
export type { XlsxIo } from "../xlsx-io/contract";
/** 0.0.2 纯函数（不依赖 store 运行时）：乐观更新（a-002-24）、视图偏好编解码（a-002-25）。 */
export type { MoveIntent } from "./optimistic";
export { optimisticMove, optimisticReorder } from "./optimistic";
export type { ViewPrefs } from "./prefs";
export { DEFAULT_PREFS, decodePrefs, encodePrefs } from "./prefs";
