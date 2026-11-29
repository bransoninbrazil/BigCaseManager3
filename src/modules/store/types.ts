/**
 * Store API data contracts, split from the facade so page and operation types
 * can be maintained independently. Import through contract.ts outside this module.
 */
import type { Item, Case, Person, Status, OpenStatus, SourceKind, SourceKindInput, TrashEntry, DailyStatus } from "../schema/contract";
import type { FileKey } from "../repo/contract";
import type { CycleRule, ZonePref } from "../recurrence/contract";

export type ErrorCode =
  | "read_only_source" | "sandbox_missing" | "sandbox_exists" | "not_writer" | "lease_conflict"
  | "old_plugin_active" | "seq_conflict" | "validation_failed" | "case_required" | "owner_required"
  | "due_required" | "invalid_secondary" | "invalid_primary" | "name_taken" | "not_found"
  | "need_restore_status" | "io_failed" | "parse_failed" | "safe_write_unavailable"
  | "follow_case" | "unsupported_op" | "unchanged"
  /** 0.0.2：目录删除时未完成数 > 0（field = 目录节点 id）。 */
  | "in_use"
  /** 0.0.3：不能拖进已逾期，或 item.reschedule 的 to 非法（field 可空或 "to"）。 */
  | "overdue_drop"
  /** 0.0.3：例行不能靠拖动改分组（field 可空或 "to"）。 */
  | "routine_regroup"
  /** 0.0.6：简称含 - / － / —（field: "short"）。 */
  | "invalid_abbr"
  /** 0.0.6：due / target 格式非法（field 为对应字段）。 */
  | "invalid_time"
  /** 0.0.6：已挂大事项的行显式改一级/二级（field: "primary"）。失败，不写入。 */
  | "case_labels_locked"
  /** 0.0.7：上传字节超过 5MB。 */
  | "xlsx_too_large"
  /** 0.0.7：不是合法 xlsx 或缺少必需表头。 */
  | "xlsx_invalid"
  /** 0.0.7：确认导入时仍有错误行，或 items 与当前校验不一致。 */
  | "import_has_errors"
  /** 0.0.7：people.json 缺失时的人员写入。 */
  | "people_missing"
  /** 0.0.7：非人名被建成人员或定为负责/协助人。 */
  | "not_a_person"
  /** 0.0.8：未注入 loadXlsx，或 xlsx.js 读失败/无效。 */
  | "xlsx_unavailable"
  /** 0.0.8：未注入 loadOps，或 ops.js 读失败/无效。 */
  | "ops_unavailable"
  /** 0.1.0：启动/重载 inspect 有待修或迁移损坏，强制只读。 */
  | "needs_repair"
  /** 0.1.0：撤销快照不存在或不是最近一条。 */
  | "undo_unavailable";
export type StoreError = {
  code: Exclude<ErrorCode, "need_restore_status">; field?: string; detail?: unknown;
} | {
  code: "need_restore_status"; field: "status";
  choices: readonly OpenStatus[]; detail?: unknown;
};
/** 不返回中文文案：B 的 L4 errors/codes-zh.ts 是唯一映射。 */
export type Result<T> = { ok: true; value: T } | { ok: false; error: StoreError };
export interface ItemRow extends Item {
  caseName: string | null; short: string; work: string; revision: number;
  /** 0.0.1 追加：颜色键（规则见 catalog-store/contract.ts），界面内联成 --bcm2-c。 */
  colorKey: string;
  /** 0.0.2（a-002-21）：待补二级——生效二级为空或不在该一级目录二级表里。实现后改必填。 */
  needsSecondary?: boolean;
  /** 0.0.2（a-002-21）：同链未归档总条数（>1 显示环节悬窗入口）。实现后改必填。 */
  stageCount?: number;
}
export interface CaseRow extends Case { revision: number; colorKey: string }
export interface TrashRow extends TrashEntry {
  title: string;
  /** 日常整组等：可展开的成员。单条删除没有此键。 */
  children?: readonly { recordId: string; title: string }[];
}
export interface Options {
  primaries: readonly string[]; secondaries: readonly string[]; cases: readonly CaseRow[];
  abbrs: readonly string[]; people: readonly Person[];
  /** 0.0.1 追加：每个一级 → 颜色键；重点 另见 priorityColorKey。 */
  primaryColors: Readonly<Record<string, string>>;
  priorityColorKey: string;
  /** 0.0.5：people-local.json 的人员分组（只读，选后展开成成员 id）。 */
  peopleGroups?: readonly PersonGroup[];
}
export interface PersonGroup { id: string; name: string; memberIds: readonly string[] }
export interface FlowSpec {
  view: "flow"; primary: string | null; priority: boolean;
  who: "mine" | "others" | "all"; status: "open" | "done" | "all";
  secondary?: string | null;
  /** 3.0.1 quick filter for the person assigned as owner. */
  owner?: string | null;
}
export interface TrashSpec { view: "trash"; kind?: "all" | TrashEntry["kind"] }
export interface OptionsSpec { view: "options"; primary?: string | null; secondary?: string | null; caseId?: string | null }
/** 0.0.2 已完成视图：逐条、不限 7 天、按完成日（设备系统时区）分组。 */
export interface DoneSpec { view: "done"; primary: string | null; priority: boolean; secondary?: string | null; who: "mine" | "others" | "all" }
/** 0.0.2 同链环节（悬窗）。 */
export interface StagesSpec { view: "stages"; recordId: string }
/** 0.0.2 设置页「目录」标签。 */
export interface CatalogSpec { view: "catalog" }
/** 0.0.3 当下清单。view 名与页签 id 一致，用 "today"（照 B 提案）。 */
export type TodayBucket = "overdue" | "today" | "tomorrow" | "dayAfter";
export interface TodaySpec {
  view: "today"; who: "mine" | "others" | "all"; primary: string | null; priority: boolean;
}
export interface TodayGroup {
  /** `${primary}/${secondary}`，组内稳定。 */
  key: string; primary: string; secondary: string; colorKey: string;
  rows: readonly ItemRow[];
}
export interface TodayCard {
  bucket: TodayBucket; groups: readonly TodayGroup[];
  /** === Σ groups.rows.length */
  count: number;
}
/** 底部「例行·日常」。审合已定：打卡今天后进 done，不留在 fixed，故 mark 在 fixed 里恒为 null。 */
export interface TodayFixedRow {
  /** routine → `${recordId}#${actId}`；daily → recordId */
  rowId: string; kind: "routine" | "daily"; recordId: string; actId: string | null;
  /** 例行：组名 › 动作内容；日常：小事项 */
  title: string; primary: string; secondary: string; colorKey: string;
  owners: readonly string[];
  time: string | null; zone: string | null;
  mark: "done" | null;
  revision: number;
}
/** 无完成时间预期的未完事项（产品「全部」区，不是 who 筛选）。不进四张卡。 */
export interface TodayUndated { groups: readonly TodayGroup[]; count: number }
/** 已完成：事项复用 DoneRow；例行/日常打卡行在 DoneRow 不够用时用 TodayFixedRow 加 doneAt/undoable。分组口径同 view:"done"。 */
/** 事项行用 kind:"item"，避开与 ItemRow.kind（未完事项|临时追加）交叉成 never。 */
export type TodayDoneRow = (Omit<DoneRow, "kind"> & { kind: "item" }) | (TodayFixedRow & { doneAt: string | null; undoable: boolean; temp: false });
export interface TodayDoneDay { day: string; rows: readonly TodayDoneRow[] }
export interface TodayResult {
  view: "today";
  /** 设备时区今天 YYYY-MM-DD。 */
  day: string;
  /** 恰好 4 张，顺序 overdue, today, tomorrow, dayAfter（空卡也给）。 */
  cards: readonly TodayCard[];
  undated: TodayUndated;
  fixed: readonly TodayFixedRow[];
  done: readonly TodayDoneDay[];
  counts: {
    /** === Σ cards.count（只计四档事项行）。 */
    visible: number;
    who: { mine: number; others: number; all: number };
    undated: number; fixed: number; done: number; botsHidden: number;
  };
  options: Options; revision: number;
}

/** 0.0.4 日历。view 名与页签 id 一致，用 "calendar"。周起始已定：周日为第一列（ISO 7）。 */
export type CalendarMode = "month" | "week";
export type CalendarScale = "max" | "80";
export interface CalendarSpec {
  view: "calendar";
  who: "mine" | "others" | "all";
  mode: CalendarMode;
  /** month：YYYY-MM 或该月内任意 YYYY-MM-DD；week：该周内任意 YYYY-MM-DD。 */
  anchor: string;
  /** 当天列表选中日 YYYY-MM-DD；缺省为设备今天。 */
  selected?: string;
  /** 当天列表未完成/已完成；缺省 "open"。 */
  /** 缺省 "open"。both：一次返回未完成和已完成，0.0.4 的 open/done 形状不变。 */
  list?: "open" | "done" | "both";
}
export interface CalendarRange {
  start: string; end: string;
  days: readonly string[];
  weekCount: number;
  weekStart: 7;
}
export interface CalendarCellItem {
  recordId: string;
  kind: "未完事项" | "临时追加" | "大事项" | "daily";
  /** 标题，不带「[U-…]」编号。 */
  title: string;
  primary: string; secondary: string; colorKey: string;
  due: string | null;
  time: string | null;
  done: boolean;
  owners: readonly string[];
  /** 按负责人+协助人归入我的/其他人，口径同当下清单。大事项无协助人，只看 owners。 */
  who: "mine" | "others";
  revision: number;
}
export interface CalendarRoutineChip {
  rowId: string; recordId: string; actId: string;
  title: string; time: string | null; zone: string | null;
  startDay: string | null; rule: CycleRule;
  /** 动作时区当地发生日 YYYY-MM-DD；格子 day 是设备时区，二者可能不同。 */
  localDay: string;
  /** 周期中文，与 0.0.5 例行页同一 ruleText()。 */
  ruleText: string;
  owners: readonly string[];
  primary: string; secondary: string; colorKey: string;
}
export interface CalendarCell {
  day: string;
  inMonth: boolean;
  items: readonly CalendarCellItem[];
  routineDot: boolean;
  routineCount: number;
  routines: readonly CalendarRoutineChip[];
}
/** 当天列表下区行；checkable 仅设备今天为 true（非今天不能打卡）。 */
export type CalendarFixedRow = TodayFixedRow & {
  checkable: boolean;
  ruleText: string;
  startDay: string | null;
  /** 例行：动作时区当地发生日；日常：null。 */
  localDay: string | null;
};

export interface CalendarDayList {
  day: string;
  list: "open" | "done" | "both";
  /** 未完事项/临时追加。open/done 为当前档；both 时是未完成侧（与 list:"open" 相同）。 */
  items: readonly ItemRow[];
  /** 有 due 的大事项。both 时是未完成侧。 */
  cases: readonly CaseRow[];
  /** 下区例行/日常。both 时是未完成侧。 */
  fixed: readonly CalendarFixedRow[];
  /** 仅 list:"both" 时出现：已完成侧。open/done 档不带这些键，以免破坏 0.0.4 形状。 */
  doneItems?: readonly ItemRow[];
  doneCases?: readonly CaseRow[];
  doneFixed?: readonly CalendarFixedRow[];
  /** 下区收起时「下一个 HH:mm」；今天只取此刻之后，其他天取当天第一条；没有则 null。 */
  nextTime: string | null;
  /** 上区事项+大事项在 list 过滤前的条数，供「未完成/已完成」按钮。 */
  counts: { open: number; done: number };
}
export interface CalendarResult {
  view: "calendar";
  /** 设备时区今天 YYYY-MM-DD。 */
  today: string;
  mode: CalendarMode;
  anchor: string;
  range: CalendarRange;
  /** 长度 === weekCount * 7，周日开始。 */
  cells: readonly CalendarCell[];
  selected: CalendarDayList;
  counts: {
    /** 可见区内格子事项行（含已完成、不含例行圆点、不含机器人）。 */
    visible: number;
    who: { mine: number; others: number; all: number };
  };
  options: Options; revision: number;
}

/** 0.0.5 例行页。view 名与页签 id 一致。 */
export interface RoutineSpec { view: "routine"; primary: string | null }
export interface RoutineActRow {
  rowId: string; recordId: string; actId: string;
  title: string; text: string;
  rule: CycleRule; ruleText: string;
  time: string | null; zone: string | null; tz: string;
  startDay: string; nextDay: string | null;
  owners: readonly string[]; helpers: readonly string[];
  ownerIds: readonly string[]; helperIds: readonly string[];
  readOnly: boolean;
  primary: string; secondary: string; colorKey: string;
  revision: number;
}
export interface RoutineGroupRow {
  recordId: string; name: string; note: string | null;
  primary: string; secondary: string; colorKey: string;
  actCount: number; acts: readonly RoutineActRow[];
  revision: number;
}
export interface RoutineResult {
  view: "routine";
  groups: readonly RoutineGroupRow[];
  counts: { visible: number; groups: number; acts: number };
  options: Options; revision: number;
}
/** 0.0.5 日常页。与 Daily 表类型名区分，叫 DailyPage*。 */
export interface DailyPageSpec { view: "daily"; primary: string | null; status: "open" | "done" | "all" }
export interface DailyRow {
  recordId: string; name: string;
  itemNumber: string | null; caseTitle: string | null;
  caseId: string | null; itemId: string | null;
  primary: string; secondary: string; colorKey: string;
  owners: readonly string[]; helpers: readonly string[];
  ownerIds: readonly string[]; helperIds: readonly string[];
  due: string | null; feedbackAt: string | null; progress: string | null; percent: number | null;
  status: DailyStatus | null; statusRaw: unknown;
  revision: number;
}
export interface DailyGroupRow {
  key: string; caseId: string | null; caseName: string;
  case: CaseRow | null; colorKey: string;
  rows: readonly DailyRow[];
}
export interface DailyPageResult {
  view: "daily";
  groups: readonly DailyGroupRow[];
  counts: { visible: number; groups: number; open: number; done: number };
  options: Options; revision: number;
}
export interface RoutineActInput {
  rule: CycleRule;
  time: string | null;
  startDay: string;
  action: string;
  owners: readonly string[];
  helpers: readonly string[];
  ownerIds?: readonly string[];
  helperIds?: readonly string[];
  tz: ZonePref;
}
export interface DailyInput {
  caseId: string;
  itemNumber?: string | null;
  name: string;
  owners: readonly string[];
  helpers: readonly string[];
  ownerIds?: readonly string[];
  helperIds?: readonly string[];
  status?: DailyStatus | null;
  due?: string | null;
  feedbackAt?: string | null;
  percent?: number | null;
  progress?: string | null;
  primary: string;
  secondary: string;
}


/** 0.0.6 Excel 表格视图。 */
export type ExcelCol =
  | "kind" | "primary" | "secondary" | "caseName"
  | "short" | "work"
  | "target" | "rhythm" | "due"
  | "status" | "note" | "owners" | "helpers";
export type ExcelWho = "all" | "mine" | "others";
export type ExcelStatusTab = "open" | "done" | "all";
export type ExcelSort = { col: ExcelCol; dir: "asc" | "desc" } | null;
export type ExcelFilters = Partial<Record<ExcelCol, readonly string[]>>;
export interface ExcelSpec {
  view: "excel";
  primary: string | null;
  priority: boolean;
  who: ExcelWho;
  status: ExcelStatusTab;
  search: string;
  sort: ExcelSort;
  filters: ExcelFilters;
}
/** date = 设备时区 YYYY-MM-DD；time = 设备时区 HH:mm；仅日期时 time 为 null。 */
export interface ExcelDate { date: string; time: string | null }
export interface ExcelRow {
  recordId: string;
  kind: "未完事项" | "临时追加";
  primary: string;
  secondary: string;
  caseId: string | null;
  caseName: string;
  short: string;
  work: string;
  abbrOnly: boolean;
  target: ExcelDate | null;
  rhythm: string;
  rhythmHint: string | null;
  due: ExcelDate | null;
  status: string;
  note: string;
  owners: string[];
  helpers: string[];
  ownerIds: string[];
  helperIds: string[];
  colorKey: string;
  cancelled: boolean;
  faded: boolean;
  revision: number;
  cells: Record<ExcelCol, string>;
}
export interface ExcelFacet { value: string; count: number }
export interface ExcelResult {
  view: "excel";
  rows: ExcelRow[];
  counts: { total: number; visible: number; botsHidden: number };
  facets: Record<ExcelCol, ExcelFacet[]>;
  options: Options;
  revision: number;
}


/** 0.0.7 人员页。 */
export interface PeopleRow {
  id: string;
  name: string;
  aliases: string[];
  displayName: string;
  hasFeishuId: boolean;
  bot: boolean;
  inactive: boolean;
  pending: boolean;
  awaitingFeishu: boolean;
  groups: string[];
}
export interface PeopleGroupRow {
  id: string; name: string; memberIds: string[]; active: boolean;
}
export interface PeoplePageResult {
  view: "people";
  missing: boolean;
  missingText?: string;
  rows: PeopleRow[];
  groups: PeopleGroupRow[];
  unrecognized: { name: string; count: number }[];
  counts: { people: number; groups: number; awaiting: number };
  options: Options; revision: number;
}

/** 0.0.7 下载/模板。 */
export interface ExcelFile { filename: string; bytes: Uint8Array }

export type ImportStatus = "new" | "skip" | "error";
export type ImportSkipReason = "exists_id" | "exists_name" | "example";
export interface ImportPerson { raw: string; display: string; resolved: boolean }
export interface ImportPreviewRow {
  row: number;
  status: ImportStatus;
  skipReason?: ImportSkipReason;
  error?: string;
  kind?: Item["kind"];
  primary?: string;
  secondary?: string;
  caseName?: string;
  short?: string;
  work?: string;
  name?: string;
  target?: string | null;
  rhythm?: string | null;
  due?: string | null;
  statusText?: string;
  note?: string;
  owners?: ImportPerson[];
  helpers?: ImportPerson[];
  urgent?: boolean;
  input?: ItemInput;
}
export interface ImportPreview {
  mode: "v17" | "v16";
  empty: boolean;
  emptyReason?: "header_only" | "no_rows";
  summary: { total: number; added: number; skipped: number; errors: number; examples: number };
  exampleHint?: string;
  rows: ImportPreviewRow[];
  canConfirm: boolean;
}

export type PeopleSpec = { view: "people" };
export type QuerySpec = FlowSpec | TrashSpec | OptionsSpec | DoneSpec | StagesSpec | CatalogSpec | TodaySpec | CalendarSpec | RoutineSpec | DailyPageSpec | ExcelSpec | PeopleSpec;
export interface FlowGroup {
  key: string; primary: string; secondary: string; case: CaseRow | null; rows: readonly ItemRow[];
  /** 0.0.1 追加：与组内行同一规则。 */
  colorKey: string;
}
export interface FlowResult {
  view: "flow"; rows: readonly ItemRow[]; groups: readonly FlowGroup[];
  /** visible 恰好等于 rows.length 和 groups.rows 总数；机器人已排除，不再减 botsHidden。 */
  counts: {
    visible: number; status: { open: number; done: number; all: number };
    who: { mine: number; others: number; all: number }; botsHidden: number;
  };
  options: Options; revision: number;
}
export interface TrashResult {
  view: "trash"; rows: readonly TrashRow[];
  counts: { all: number; visible: number; byKind: Readonly<Record<TrashEntry["kind"], number>> };
  options: Options; revision: number;
}
export interface OptionsResult { view: "options"; rows: readonly []; counts: { visible: 0 }; options: Options; revision: number }
export interface DoneRow extends ItemRow {
  doneAt: string | null;
  /** 临时追加 → 界面标「临」。 */
  temp: boolean;
  /** 可走 item.uncomplete（圆点撤销）。 */
  undoable: boolean;
}
/** day：YYYY-MM-DD（设备系统时区）；完成时间缺失 → ""（排最后）。 */
export interface DoneDay { day: string; rows: readonly DoneRow[] }
export interface DoneResult {
  view: "done"; days: readonly DoneDay[]; rows: readonly DoneRow[];
  /** visible === rows.length === Σ days.rows.length。 */
  counts: { visible: number; botsHidden: number };
  options: Options; revision: number;
}
export interface StagesResult {
  view: "stages"; chainKey: string;
  /** createdAt 升序；含完成/取消，不含归档。recordId 不存在 → []。 */
  rows: readonly ItemRow[];
  options: Options; revision: number;
}
/** 按条计（不按链），不含归档/已删除；大事项本身不计。 */
export interface CatalogCounts { open: number; done: number; cancelled: number }
/** 形状借 dev-modules cascade-picker/src/port.ts 的 CatalogNode（只借形状）。 */
export interface CatalogEntry {
  /** "p:<一级>" | "s:<一级>/<二级>" | "s:<一级>/"（未分二级） | "c:<caseId>" | "a:<caseId 或 *>/<简称>" */
  id: string; name: string; parentId: string | null; level: 0 | 1 | 2 | 3;
  kind: "primary" | "secondary" | "case" | "abbr";
  /** 一级 false；未分二级 false；只读数据源全部 false（由 store 覆盖）。 */
  writable: boolean;
  counts: CatalogCounts;
  /** writable && counts.open === 0。未分二级恒为 false。 */
  deletable: boolean;
  code?: string;
  /** 该一级下二级为空的事项（及空二级大事项）归入的只读子行。id 为 `s:<一级>/`，name 为 ""，界面显示「未分二级」（见 UNASSIGNED_SECONDARY_NAME）。排在已登记二级之后。不进目录文件，不可改名/删除，也不出现在 options.secondaries。 */
  unassigned?: true;
}
export interface CatalogResult { view: "catalog"; rows: readonly CatalogEntry[]; options: Options; revision: number }
export type QueryResult = FlowResult | TrashResult | OptionsResult | DoneResult | StagesResult | CatalogResult | TodayResult | CalendarResult | RoutineResult | DailyPageResult | ExcelResult | PeoplePageResult;
/** 时间值仅为带偏移 ISO 原值；输入墙钟交 timezone.fromLocal 后再传。禁止显示串。 */
export interface ItemInput {
  kind: Item["kind"]; short: string; work: string; caseId: string | null;
  primary: string; secondary: string; owners: readonly string[]; helpers: readonly string[];
  due: string | null; target: string | null; rhythm: string | null; status: Status; note: string; urgent: boolean;
}
export interface CaseInput { name: string; primary: string; secondary: string; owners?: readonly string[] }
export interface ItemRef { recordId: string }
export interface CaseRef { caseId: string }
/** 0.0.3 例行/日常只完成/跳过今天（事项走 item.complete / item.uncomplete）。 */
export interface DayRef { table: "routine" | "daily"; recordId: string; actId: string | null }
export interface CommandBase { expectRevision: number }
/** 0.0.2 拖动目标：caseId 非 null 时一级/二级跟大事项走。 */
export interface MoveTarget { caseId: string | null; primary: string; secondary: string }
export type Op = CommandBase & (
  | { kind: "item.create"; input: ItemInput }
  | { kind: "item.update"; ref: ItemRef; patch: Partial<ItemInput> }
  | { kind: "item.complete"; ref: ItemRef }
  | { kind: "item.uncomplete"; ref: ItemRef; restoreTo?: OpenStatus }
  | { kind: "item.delete"; ref: ItemRef }
  | { kind: "case.create"; input: CaseInput }
  | { kind: "case.update"; ref: CaseRef; patch: Partial<CaseInput> }
  /** requireNoOpen（0.0.2 目录页）：该大事项 open>0 → in_use。 */
  | { kind: "case.delete"; ref: CaseRef; requireNoOpen?: true }
  | { kind: "trash.restore"; trashId: string }
  | { kind: "catalog.secondary.create"; primary: string; name: string }
  | { kind: "catalog.abbr.create"; caseId: string | null; name: string }
  // ---- 0.0.2（规格见 /workspace/bcm2/a/data-api-002.md） ----
  | { kind: "item.move"; ref: ItemRef; to: MoveTarget; due?: string | null }
  | { kind: "item.reschedule"; ref: ItemRef; to: "today" | "tomorrow" | "dayAfter"; move?: MoveTarget }
  | { kind: "day.check"; ref: DayRef }
  | { kind: "day.skip"; ref: DayRef }
  | { kind: "day.undo"; ref: DayRef; mark: "done" | "skip" }
  /** seed：缺 case-order.json 时界面传当前显示的大事项顺序起文件（只在第一次写文件时用；有文件则忽略）。 */
  | { kind: "case.reorder"; caseId: string; beforeCaseId: string | null; seed?: readonly string[] }
  | { kind: "item.completeStage"; ref: ItemRef; next?: { due?: string | null; rhythm?: string | null; work?: string } }
  | { kind: "item.postpone"; ref: ItemRef; due: string | null }
  /** 0.0.4：日历拖日常改计划完成日。due 为 YYYY-MM-DD（或带时刻的存盘串）。当下清单不可拖日常。 */
  | { kind: "daily.postpone"; ref: { recordId: string }; due: string | null }
  | { kind: "routine.create"; input: { name: string; primary: string; secondary: string; note?: string | null; acts?: readonly RoutineActInput[] } }
  | { kind: "routine.update"; ref: { recordId: string }; patch: { name?: string; primary?: string; secondary?: string; note?: string | null } }
  | { kind: "routine.delete"; ref: { recordId: string } }
  | { kind: "routine.reorder"; recordId: string; beforeRecordId: string | null }
  | { kind: "routine.actCreate"; ref: { recordId: string }; input: RoutineActInput; beforeActId?: string | null }
  | { kind: "routine.actUpdate"; ref: { recordId: string; actId: string }; patch: Partial<RoutineActInput> }
  | { kind: "routine.actDelete"; ref: { recordId: string; actId: string } }
  | { kind: "routine.actReorder"; ref: { recordId: string; actId: string }; beforeActId: string | null }
  | { kind: "daily.create"; input: DailyInput }
  | { kind: "daily.update"; ref: { recordId: string }; patch: Partial<Omit<DailyInput, "caseId">> & { caseId?: string } }
  | { kind: "daily.delete"; ref: { recordId: string } }
  | { kind: "daily.reorder"; recordId: string; beforeRecordId: string | null }
  | { kind: "daily.move"; ref: { recordId: string }; to: { caseId: string; itemNumber?: string | null; beforeRecordId?: string | null } }
  | { kind: "daily.groupDelete"; caseId: string | null }
  | { kind: "daily.groupReorder"; caseId: string; beforeCaseId: string | null }
  | { kind: "item.archive"; ref: ItemRef }
  | { kind: "item.unarchive"; ref: ItemRef }
  | { kind: "item.setWhole"; ref: ItemRef; status: "完成" | "取消" }
  | { kind: "trash.purge"; trashId: string }
  | { kind: "trash.purgeAll" }
  | { kind: "catalog.secondary.rename"; primary: string; from: string; to: string }
  | { kind: "catalog.secondary.delete"; primary: string; name: string }
  | { kind: "catalog.abbr.rename"; caseId: string | null; from: string; to: string }
  | { kind: "catalog.abbr.delete"; caseId: string | null; name: string }
  | { kind: "excel.import"; items: readonly ItemInput[] }
  | { kind: "people.create"; name: string; aliases?: readonly string[] }
  | { kind: "people.update"; personId: string; name?: string; aliases?: readonly string[]; inactive?: boolean }
  | { kind: "people.delete"; personId: string }
  | { kind: "people.groupCreate"; name: string; memberIds?: readonly string[] }
  | { kind: "people.groupUpdate"; groupId: string; name?: string; memberIds?: readonly string[]; active?: boolean }
  | { kind: "people.groupDelete"; groupId: string }
  | { kind: "people.scanDiff" }
);
/** 0.0.2+ 才扩展 move/purge/skipToday/people.*；不假装首期已实现。 */
export type ApplyResult = {
  ok: true; revision: number; changed: readonly FileKey[];
  created?: { recordId?: string; caseId?: string }; trashId?: string;
  restored?: { items: readonly string[]; cases: readonly string[] };
  notices?: readonly { code: "follow_case" | "row_will_leave" }[];
  /** v2 追加：数据已写但日志没追加上 → [{code:"journal_failed"}]；界面提示「已保存，日志未记上」，不当失败。 */
  warnings?: readonly StoreWarning[];
  /** 0.0.2 completeStage：true = 整件结束（未生成新环节）；新环节 id 在 created.recordId。 */
  stage?: { ended: boolean };
  /** 0.0.2 彻底删除：去掉的条目与归档文件（库相对路径）。 */
  purged?: { trashIds: readonly string[]; file: string };
  /** 0.0.2 setWhole / 目录改名：实际改到的 recordId。 */
  affected?: readonly string[];
  /** 0.0.7 excel.import 新建的 recordId。 */
  imported?: readonly string[];
  /** 0.0.8：手机写入已排入 orders/mobile，尚未落表。 */
  queued?: true;
  /** 0.0.2 item.move：移动前的生效值；撤销 = 用它再发一次 item.move。 */
  previous?: {
    primary: string; secondary: string; caseId: string | null; due: string | null;
    routine?: { recordId: string; name: string; primary: string; secondary: string; note: string | null };
    act?: { recordId: string; actId: string; input: RoutineActInput };
    daily?: DailyInput & { recordId: string };
    order?: { ids?: readonly string[]; actIds?: readonly string[]; items?: Readonly<Record<string, readonly string[]>>; groups?: readonly string[] };
    /** 0.0.6 item.update：更新前的完整可回写输入，供撤销。 */
    item?: ItemInput & { recordId: string };
  };

} | { ok: false; error: StoreError };
export interface StoreWarning { code: "journal_failed" }
export interface SourceState {
  kind: SourceKind; root: string; writable: boolean; reason?: ErrorCode; sandboxExists: boolean;
  /** inspect 待修/损坏时为 true，即使 kind 为 official-rw / sandbox 也不可写。 */
  forceReadonly?: boolean;
}
export interface StoreEvent { revision: number; seq: number; changed: readonly FileKey[]; reason: "load" | "apply" | "source" | "watch" | "schedule" | "background" | "inspect" | "undo"; result?: BackgroundTick }
export type SandboxResult = {
  ok: true; root: string; copied: number; archivedRoot?: string;
} | { ok: false; error: StoreError };
export interface LeaseState {
  writer: boolean;
  deviceId: string | null;
  expiresAt: number | null;
  vaultName: string;
}
export interface CheckIssue { code: string; message: string; path?: string }
export interface CheckReport {
  issues: readonly CheckIssue[];
  migration: "complete" | "pending" | "damaged" | "newer";
  unrecognized: readonly { name: string; count: number }[];
  repairCount: number;
  canRepair: boolean;
  canUpgrade: boolean;
}
export interface BackgroundTick {
  orders: { applied: number; failed: number; gap: { source: string; seq: number }[]; misfiled: number; stopped: boolean; message?: string };
  queue: { flushed: number; blocked?: string; message?: string };
  archived: { moved: number };
  dayChanged: boolean;
}
export type PendingWriteSource = "plugin" | "mobile" | "gbot" | "unknown";
export interface PendingWrite {
  id: string;
  source: PendingWriteSource;
  type: string;
  target: string | null;
  time: string | null;
  /** 给人看的短句，不含路径。 */
  summary: string;
  /** 仅插件/GBot 队列：discardPluginQueue 回传用，界面不显示。 */
  table?: string;
  file?: string;
  failed?: string;
}
export interface PendingWrites { count: number; items: readonly PendingWrite[] }
export interface PendingWritesFilter { source?: PendingWriteSource; deviceId?: string; allDevices?: boolean }
export interface StartBackgroundOptions { /** 默认 true：启动后立刻跑一轮。 */ runFirst?: boolean }
export interface RecentWrite {
  id: string;
  time: string;
  /** 给人看的短句，不含路径或标题。 */
  summary: string;
  keys: readonly FileKey[];
}
