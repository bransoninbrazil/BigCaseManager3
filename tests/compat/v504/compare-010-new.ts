/** 新插件只读采集：Store.query + exportExcel，禁止 apply / tickBackground / claimWriter。 */
import type { Store, FlowResult, DoneResult, TodayResult, CalendarResult, RoutineResult, DailyPageResult, ExcelResult, CatalogResult, TrashResult } from "../../../src/modules/store/contract";
import type { FilePort } from "../../../src/modules/safe-write/contract";
import { hashTree } from "../../../src/modules/safe-write/testing";
import { readXlsx } from "../../../src/modules/xlsx-io/contract";
import { FILES } from "../../../src/modules/repo/contract";
import { collectTables } from "./compare-010-tables";
import type { CompareSnap, Who, StatusTab, TodayCell, CalCell, CatalogCell } from "./compare-010-types";
import { TODAY, MONTH, flowKey, viewKey, uniq, dayKey } from "./compare-010-types";

const WHOS: readonly Who[] = ["mine", "others", "all"];
const STATUSES: readonly StatusTab[] = ["open", "done", "all"];

function primariesOf(store: Store): (string | null)[] {
  const opts = store.query({ view: "options" }).options;
  return [null, ...opts.primaries];
}

function catalogId(id: string): string {
  if (id.startsWith("s:") && id.includes("/") === false) {
    const rest = id.slice(2);
    const i = rest.indexOf(":");
    return i < 0 ? id : `s:${rest.slice(0, i)}/${rest.slice(i + 1)}`;
  }
  if (id.startsWith("p:") || id.startsWith("s:") || id.startsWith("c:") || id.startsWith("a:")) return id;
  return `c:${id}`;
}

export async function collectNew(store: Store, files: FilePort, root: string, hashesBefore: Record<string, string>): Promise<CompareSnap> {
  const prefix = root.endsWith("/") ? root : `${root}/`;
  const tables = await collectTables(files, {
    pending: prefix + FILES.pending.relative, daily: prefix + FILES.daily.relative,
    routine: prefix + FILES.routine.relative, trash: prefix + FILES.trash.relative,
  });
  const primaries = primariesOf(store);
  const flow: CompareSnap["flow"] = {};
  for (const who of WHOS) {
    for (const primary of primaries) {
      for (const priority of primary === null || primary === "工作" ? [false, true] : [false]) {
        for (const status of STATUSES) {
          const r = store.query({ view: "flow", who, primary, priority, status }) as FlowResult;
          flow[flowKey(who, primary, priority, status)] = {
            ids: uniq(r.rows.map((x) => x.recordId)),
            visible: r.counts.visible,
            botsHidden: r.counts.botsHidden,
          };
        }
      }
    }
  }
  const done: CompareSnap["done"] = {};
  for (const who of WHOS) {
    for (const primary of [null as string | null]) {
      for (const priority of [false, true]) {
        const r = store.query({ view: "done", who, primary, priority }) as DoneResult;
        const byDay: Record<string, string[]> = {};
        for (const d of r.days) byDay[dayKey(d.day)] = uniq(d.rows.map((x) => x.recordId));
        done[viewKey(who, primary, priority)] = { ids: uniq(r.rows.map((x) => x.recordId)), byDay };
      }
    }
  }
  const todayView: CompareSnap["todayView"] = {};
  for (const who of WHOS) {
    for (const primary of [null as string | null]) {
      for (const priority of [false, true]) {
        const r = store.query({ view: "today", who, primary, priority }) as TodayResult;
        const buckets: TodayCell["buckets"] = { overdue: [], today: [], tomorrow: [], dayAfter: [] };
        for (const c of r.cards) {
          buckets[c.bucket] = uniq(c.groups.flatMap((g) => g.rows.map((x) => x.recordId)));
        }
        todayView[viewKey(who, primary, priority)] = {
          buckets,
          fixed: uniq(r.fixed.map((x) => x.rowId)),
          done: uniq(r.done.flatMap((d) => d.rows.flatMap((x) => "rowId" in x ? [x.rowId] : []))),
          counts: {
            visible: r.counts.visible,
            undated: r.counts.undated,
            fixed: r.counts.fixed,
            done: r.counts.done,
            botsHidden: r.counts.botsHidden,
          },
        };
      }
    }
  }
  const calendar: CompareSnap["calendar"] = {};
  for (const who of WHOS) {
    const r = store.query({ view: "calendar", who, mode: "month", anchor: MONTH }) as CalendarResult;
    const cells: Record<string, CalCell> = {};
    let inMonthDays = 0;
    for (const c of r.cells) {
      if (c.inMonth) inMonthDays += 1;
      if (!c.inMonth) continue;
      cells[c.day] = {
        itemIds: uniq(c.items.filter((x) => x.kind !== "daily").map((x) => x.recordId)),
        routineCount: c.routineCount,
        routineDot: c.routineDot,
      };
    }
    calendar[who] = { inMonthDays, cells };
  }
  const routineQ = store.query({ view: "routine", primary: null }) as RoutineResult;
  const daily: CompareSnap["daily"] = {};
  for (const status of STATUSES) {
    const r = store.query({ view: "daily", primary: null, status }) as DailyPageResult;
    daily[status] = {
      ids: uniq(r.groups.flatMap((g) => g.rows.map((x) => x.recordId))),
      visible: r.counts.visible,
      open: r.counts.open,
      done: r.counts.done,
    };
  }
  const trashAll = store.query({ view: "trash", kind: "all" }) as TrashResult;
  const trashKinds: Record<string, string[]> = { all: uniq(trashAll.rows.map((x) => x.trashId)) };
  for (const kind of Object.keys(trashAll.counts.byKind)) {
    const r = store.query({ view: "trash", kind: kind as TrashResult["rows"][number]["kind"] }) as TrashResult;
    trashKinds[kind] = uniq(r.rows.map((x) => x.trashId));
  }
  const catalog: Record<string, CatalogCell> = {};
  const cat = store.query({ view: "catalog" }) as CatalogResult;
  for (const e of cat.rows) {
    if (e.unassigned === true) continue;
    catalog[catalogId(e.id)] = { open: e.counts.open, done: e.counts.done, cancelled: e.counts.cancelled };
  }

  const numById = new Map(tables.pending.map((x) => [x.id, x.number]));
  const excel: CompareSnap["excel"] = {};
  for (const who of WHOS) {
    for (const status of STATUSES) {
      const r = store.query({ view: "excel", primary: null, priority: false, who, status, search: "", sort: null, filters: {} }) as ExcelResult;
      const ids = uniq(r.rows.map((x) => x.recordId));
      excel[`${who}/${status}`] = { ids, numbers: uniq(ids.map((id) => numById.get(id) ?? "").filter((n) => n !== "")) };
    }
  }

  let download: CompareSnap["download"] = { colCount: 0, ids: [], numbers: [] };
  const exported = await store.exportExcel();
  if (exported.ok) {
    const grid = await readXlsx(exported.value.bytes);
    const bodies = grid.slice(1);
    const idIdx = grid[0]?.indexOf("记录ID") ?? 14;
    const numIdx = grid[0]?.indexOf("事项编号") ?? 13;
    download = {
      colCount: grid[0]?.length ?? 0,
      ids: uniq(bodies.map((r) => String(r[idIdx] ?? ""))),
      numbers: uniq(bodies.map((r) => String(r[numIdx] ?? "")).filter((n) => n !== "")),
    };
  }

  const hashesAfter = await hashTree(files, root);
  return {
    side: "new",
    today: TODAY,
    role: "readonly",
    tables,
    flow,
    done,
    todayView,
    calendar,
    routine: {
      groupIds: uniq(routineQ.groups.map((g) => g.recordId)),
      actIds: uniq(routineQ.groups.flatMap((g) => g.acts.map((a) => a.rowId))),
      groups: routineQ.counts.groups,
      acts: routineQ.counts.acts,
    },
    daily,
    trashKinds,
    catalog,
    excel,
    download,
    hashesBefore,
    hashesAfter,
    writes: [],
  };
}
