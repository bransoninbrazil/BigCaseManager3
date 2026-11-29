import type {
  Store,
  StoreEvent,
  SourceState,
  SourceKind,
  Result,
  ApplyResult,
  SandboxResult,
  FlowSpec,
  FlowResult,
  FlowGroup,
  Op,
  TrashResult,
  TrashRow,
  TrashSpec,
  OptionsResult,
  Options,
  QuerySpec,
  QueryResult,
  ItemRow,
  CaseRow,
  DoneSpec,
  DoneResult,
  StagesSpec,
  StagesResult,
  CatalogSpec,
  CatalogResult,
} from "../../modules/store/contract";
import type { TimezonePort } from "../../modules/timezone/contract";
import { ZONE_COUNTRY } from "../../modules/timezone/contract";
import { createElement, useEffect } from "react";
import type { ReactElement } from "react";
import { ServicesContext } from "./services";
import type { ErrorTextCode, ViewServices } from "./services";
import { createFlowSpecStore, FlowSpecProvider } from "../flow/flow-state";
import type { FlowSpecStore, PrefsStorage } from "../flow/flow-state";

export interface FakeStoreOptions {
  source?: SourceState;
  reload?: () => Promise<Result<{ revision: number }>>;
  setSource?: (kind: SourceKind) => Promise<Result<{ revision: number }>>;
  createSandbox?: (options?: { rebuild?: boolean }) => Promise<SandboxResult>;
  queryFlow?: (spec: FlowSpec) => FlowResult;
  queryTrash?: (spec: TrashSpec) => TrashResult;
  queryDone?: (spec: DoneSpec) => DoneResult;
  queryStages?: (spec: StagesSpec) => StagesResult;
  queryCatalog?: (spec: CatalogSpec) => CatalogResult;
  applyOp?: (op: Op) => Promise<ApplyResult>;
}

function defaultSource(): SourceState {
  return { kind: "official-ro", root: "", writable: false, sandboxExists: false };
}

export function emptyOptions(p: Partial<Options> = {}): Options {
  return {
    primaries: [],
    secondaries: [],
    cases: [],
    abbrs: [],
    people: [],
    primaryColors: {},
    priorityColorKey: "",
    ...p,
  };
}

export function itemRow(p: Partial<ItemRow> & { recordId: string }): ItemRow {
  return {
    kind: "未完事项",
    name: p.work ?? p.short ?? p.recordId,
    primary: "",
    secondary: "",
    caseId: null,
    status: "未开始",
    owners: [],
    helpers: [],
    due: null,
    target: null,
    rhythm: null,
    createdAt: null,
    number: "",
    note: "",
    urgent: false,
    archived: false,
    caseName: null,
    short: "",
    work: "",
    revision: 1,
    colorKey: "",
    ...p,
  };
}

export function caseRow(p: Partial<CaseRow> & { caseId: string; name: string }): CaseRow {
  return {
    primary: "",
    secondary: "",
    number: "",
    status: "未开始",
    archived: false,
    owners: [],
    revision: 1,
    colorKey: "",
    ...p,
  };
}

export function flowGroup(p: {
  key?: string;
  primary: string;
  secondary: string;
  colorKey: string;
  case: CaseRow | null;
  rows: readonly ItemRow[];
}): FlowGroup {
  return {
    key: p.key ?? p.case?.caseId ?? "",
    primary: p.primary,
    secondary: p.secondary,
    colorKey: p.colorKey,
    case: p.case,
    rows: p.rows,
  };
}

export function trashRow(p: Partial<TrashRow> & { trashId: string; title: string; deletedAt: string }): TrashRow {
  return { kind: "item", ...p };
}

function emptyFlow(): FlowResult {
  return {
    view: "flow",
    rows: [],
    groups: [],
    counts: {
      visible: 0,
      status: { open: 0, done: 0, all: 0 },
      who: { mine: 0, others: 0, all: 0 },
      botsHidden: 0,
    },
    options: emptyOptions(),
    revision: 0,
  };
}

function emptyTrash(): TrashResult {
  return {
    view: "trash",
    rows: [],
    counts: { all: 0, visible: 0, byKind: { case: 0, item: 0, routine: 0, "routine-act": 0, daily: 0, "daily-group": 0, person: 0 } },
    options: emptyOptions(),
    revision: 0,
  };
}

function emptyDone(): DoneResult {
  return {
    view: "done",
    days: [],
    rows: [],
    counts: { visible: 0, botsHidden: 0 },
    options: emptyOptions(),
    revision: 0,
  };
}

function emptyOptionsResult(): OptionsResult {
  return { view: "options", rows: [], counts: { visible: 0 }, options: emptyOptions(), revision: 0 };
}

export interface FakeStoreBag {
  store: Store;
  emit(e?: Partial<StoreEvent>): void;
}

export function createFakeStoreBag(overrides: FakeStoreOptions = {}): FakeStoreBag {
  let src: SourceState = overrides.source ?? defaultSource();
  const listeners = new Set<(e: StoreEvent) => void>();
  const emit = (e?: Partial<StoreEvent>): void => {
    const ev = { reason: "apply", ...e } as StoreEvent;
    for (const l of listeners) l(ev);
  };
  const store: Store = {
    query: ((spec: QuerySpec): QueryResult => {
      if (spec.view === "flow") {
        if (overrides.queryFlow) return overrides.queryFlow(spec);
        return emptyFlow();
      }
      if (spec.view === "trash") {
        if (overrides.queryTrash) return overrides.queryTrash(spec);
        return emptyTrash();
      }
      if (spec.view === "done") {
        if (overrides.queryDone) return overrides.queryDone(spec);
        return emptyDone();
      }
      if (spec.view === "stages") {
        if (overrides.queryStages) return overrides.queryStages(spec);
        return { view: "stages", chainKey: "", rows: [], options: emptyOptions(), revision: 0 };
      }
      if (spec.view === "catalog") {
        if (overrides.queryCatalog) return overrides.queryCatalog(spec);
        return { view: "catalog", rows: [], options: emptyOptions(), revision: 0 };
      }
      return emptyOptionsResult();
    }) as Store["query"],
    async apply(op: Op): Promise<ApplyResult> {
      if (overrides.applyOp) {
        const res = await overrides.applyOp(op);
        if (res.ok) emit({ reason: "apply" });
        return res;
      }
      emit({ reason: "apply" });
      return { ok: true, revision: 0, changed: [] };
    },
    subscribe(listener: (e: StoreEvent) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    source(): SourceState {
      return src;
    },
    async setSource(kind: SourceKind): Promise<Result<{ revision: number }>> {
      if (overrides.setSource) return overrides.setSource(kind);
      src = { ...src, kind };
      return { ok: true, value: { revision: 0 } };
    },
    async createSandbox(options?: { rebuild?: boolean }): Promise<SandboxResult> {
      if (overrides.createSandbox) return overrides.createSandbox(options);
      return { ok: true, root: "sandbox", copied: 0 };
    },
    async reload(): Promise<Result<{ revision: number }>> {
      if (overrides.reload) return overrides.reload();
      return { ok: true, value: { revision: 0 } };
    },
    exportExcel: async () => ({ ok: false, error: { code: "unsupported_op" as const } }),
    excelTemplate: async () => ({ ok: false, error: { code: "unsupported_op" as const } }),
    previewImport: async () => ({ ok: false, error: { code: "unsupported_op" as const } }),
    leaseState: () => ({ writer: false, deviceId: null, expiresAt: null, vaultName: "示例库" }),
    claimWriter: async () => ({ ok: false, error: { code: "unsupported_op" as const } }),
    inspectData: () => ({ issues: [], migration: "complete" as const, unrecognized: [], repairCount: 0, canRepair: false, canUpgrade: false }),
    repairData: async () => ({ ok: false, error: { code: "unsupported_op" as const } }),
    upgradeData: async () => ({ ok: false, error: { code: "unsupported_op" as const } }),
    startBackground: () => {},
    stopBackground: () => {},
    tickBackground: async () => ({ ok: false, error: { code: "unsupported_op" as const } }),
    lastBackgroundResult: () => null,
    pendingWrites: async () => ({ count: 0, items: [] }),
    recentWrites: () => [],
    undoWrite: async () => ({ ok: false, error: { code: "unsupported_op" as const } }),
    discardPluginQueue: async () => ({ ok: false, error: { code: "unsupported_op" as const } }),
  };
  return { store, emit };
}

export function createFakeStore(overrides: FakeStoreOptions = {}): Store {
  return createFakeStoreBag(overrides).store;
}

export interface FakeClockOptions {
  tz?: string;
  zoneLabel?: (tz: string) => string;
}

export function createFakeClock(overrides: FakeClockOptions = {}): TimezonePort {
  const tz = overrides.tz ?? "Asia/Shanghai";
  const base: TimezonePort = {
    now: () => new Date("2026-01-05T00:00:00Z"),
    deviceTimeZone: () => tz,
    storageIso: (at: Date) => at.toISOString(),
    storageDay: (at: Date) => at.toISOString().slice(0, 10),
    fromLocal: () => ({ ok: true, iso: "2026-01-05T00:00:00Z" }),
    formatLocal: () => "2026-01-05",
    zoneLabel: overrides.zoneLabel ?? ((t) => ZONE_COUNTRY[t] ?? t),
  };
  return base;
}

export interface RealClockCall {
  date: string;
  time: string | null;
  tz: string;
}

export interface RealClock extends TimezonePort {
  calls: RealClockCall[];
}

function partsOf(iso: string, tz: string): Record<string, string> {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const out: Record<string, string> = {};
  for (const p of fmt.formatToParts(new Date(iso))) {
    if (p.type !== "literal") out[p.type] = p.value;
  }
  return out;
}

function offsetMs(iso: string, tz: string): number {
  const p = partsOf(iso, tz);
  const asUtc = Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour),
    Number(p.minute),
    Number(p.second),
  );
  return asUtc - new Date(iso).getTime();
}

/** 真实换算的假时钟：formatLocal/fromLocal 走 Intl，记录每次 fromLocal。 */
export function createRealClock(overrides: FakeClockOptions = {}): RealClock {
  const tz = overrides.tz ?? "Asia/Shanghai";
  const calls: RealClockCall[] = [];
  const clock: RealClock = {
    calls,
    now: () => new Date("2026-01-05T00:00:00Z"),
    deviceTimeZone: () => tz,
    storageIso: (at: Date) => at.toISOString(),
    storageDay: (at: Date) => at.toISOString().slice(0, 10),
    fromLocal: (date, time, zone) => {
      calls.push({ date, time, tz: zone });
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
      if (!m) return { ok: false, error: "invalid_date" };
      const tm = time ? /^(\d{2}):(\d{2})$/.exec(time) : null;
      if (time && !tm) return { ok: false, error: "invalid_time" };
      const y = Number(m[1]);
      const mo = Number(m[2]);
      const d = Number(m[3]);
      const h = tm ? Number(tm[1]) : 0;
      const mi = tm ? Number(tm[2]) : 0;
      const guess = Date.UTC(y, mo - 1, d, h, mi, 0);
      const off1 = offsetMs(new Date(guess).toISOString(), zone);
      let ts = guess - off1;
      const off2 = offsetMs(new Date(ts).toISOString(), zone);
      if (off2 !== off1) ts = guess - off2;
      return { ok: true, iso: new Date(ts).toISOString() };
    },
    formatLocal: (iso, zone, format) => {
      const p = partsOf(iso, zone);
      const date = `${p.year}-${p.month}-${p.day}`;
      const time = `${p.hour}:${p.minute}`;
      if (format === "date") return date;
      if (format === "time") return time;
      return `${date} ${time}`;
    },
    zoneLabel: overrides.zoneLabel ?? ((t) => ZONE_COUNTRY[t] ?? t),
  };
  return clock;
}

export interface RenderOptions {
  errorText?: (e: { code: ErrorTextCode }) => string;
  layer?: HTMLElement | null;
  flowSpec?: FlowSpecStore;
  prefs?: PrefsStorage;
  /** 测试捕获跳转；不给 = 空函数。 */
  go?: ViewServices["go"];
}

interface LayerHostProps {
  layer: HTMLElement;
  children: ReactElement;
}

function LayerHost({ layer, children }: LayerHostProps): ReactElement {
  useEffect(() => {
    return () => {
      layer.remove();
    };
  }, [layer]);
  return children;
}

export function renderWithServices(
  store: Store,
  clock: TimezonePort,
  element: ReactElement,
  options: RenderOptions = {},
): ReactElement {
  let layer: HTMLElement | null;
  let owned = false;
  if (options.layer === undefined) {
    layer = document.createElement("div");
    layer.className = "bcm2-layer";
    document.body.appendChild(layer);
    owned = true;
  } else {
    layer = options.layer;
  }
  const services: ViewServices = {
    store,
    clock,
    tz: clock.deviceTimeZone(),
    errorText: options.errorText ?? ((e) => e.code),
    go: options.go ?? (() => {}),
    layer,
  };
  const specStore = options.flowSpec ?? createFlowSpecStore(undefined, options.prefs);
  const tree = createElement(
    ServicesContext.Provider,
    { value: services },
    createElement(FlowSpecProvider, { store: specStore, children: element }),
  );
  if (owned && layer) return createElement(LayerHost, { layer, children: tree });
  return tree;
}

export type { ApplyResult };
