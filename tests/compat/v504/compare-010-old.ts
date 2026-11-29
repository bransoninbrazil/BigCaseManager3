/** Offline reference generator. Never imports the current Store or its query functions. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { bcFiles, MINE } from "../../fixtures/bc";
import { collectTables } from "./compare-010-tables";
import type { CompareSnap, Who, StatusTab, TodayCell, CalCell, CatalogCell } from "./compare-010-types";
import { TODAY, DEVICE, V504_RELEASE_SHA256, flowKey, viewKey, uniq, compactActId, dayKey } from "./compare-010-types";

type DatedItem = { record?: { record_id?: string }; act?: { actId?: string } };
type NextColumn = { key: "overdue" | "TD" | "TD+1" | "TD+2"; groups: { sections: { items: DatedItem[] }[] }[] };

function itemId(it: DatedItem | { item?: DatedItem; recordId?: string }): string {
  const row = (it as { item?: DatedItem }).item ?? (it as DatedItem);
  const id = String(row.record?.record_id ?? (it as { recordId?: string }).recordId ?? "");
  const act = row.act?.actId;
  return compactActId(act ? `${id}#${act}` : id);
}
function excelId(row: { recordId?: string; item?: { recordId?: string } }): string {
  return row.recordId ?? row.item?.recordId ?? "";
}
function bucketMap(): Record<NextColumn["key"], keyof TodayCell["buckets"]> {
  return { overdue: "overdue", TD: "today", "TD+1": "tomorrow", "TD+2": "dayAfter" };
}
function catalogId(key: string, kind: string): string {
  if (kind === "primary" || key.startsWith("p:")) return key.startsWith("p:") ? key : `p:${key}`;
  if (kind === "secondary" || key.startsWith("s:")) {
    const rest = key.startsWith("s:") ? key.slice(2) : key;
    const i = rest.indexOf(":");
    return i < 0 ? `s:${rest}` : `s:${rest.slice(0, i)}/${rest.slice(i + 1)}`;
  }
  if (kind === "abbr" || key.startsWith("a:")) {
    const rest = key.startsWith("a:") ? key.slice(2) : key;
    const i = rest.indexOf(":");
    return i < 0 ? `a:${rest}` : `a:${rest.slice(0, i)}/${rest.slice(i + 1)}`;
  }
  return key.startsWith("c:") ? key : `c:${key}`;
}

/** Run the archived release against the synthetic files only. */
export async function captureRelease(releasePath: string) {
  const bytes = readFileSync(releasePath);
  const releaseSha256 = createHash("sha256").update(bytes).digest("hex");
  if (releaseSha256 !== V504_RELEASE_SHA256) throw new Error("Unexpected v5.0.4 main.js SHA-256");

  // The release exposes its UI through CommonJS. Read the bundled query functions
  // in that same scope without instantiating an Obsidian plugin or opening a vault.
  const api = runInNewContext(bytes.toString() + `
;({
    readAllActions, load320, chainRows500, excelRows500, excelCounts500, exportRows329,
    calendarEntries, catalogList503, todayView400, doneGroups400, loadDayMarks400,
    routinesOn400, loadPickOptions331, readTables, buildSnapshotFromTables,
    categoryFilter: catFilter500.toString(), extraPrimary: PRIMARIES2[4],
    tablePaths: () => ({
      pending: TABLES_DIR + "/" + TABLE_FILE.pending + ".json",
      daily: TABLES_DIR + "/" + TABLE_FILE.daily_work + ".json",
      routine: TABLES_DIR + "/" + TABLE_FILE.routine + ".json",
      trash: TRASH_PATH3,
    })
  })`, {
    module: { exports: {} }, Date, Error, Intl, TextEncoder, TextDecoder,
    require(name: string) {
      if (name === "node:path" || name === "node:fs") return {};
      if (name === "obsidian") return { Plugin: class {}, ItemView: class {}, PluginSettingTab: class {} };
      throw new Error(`Unexpected module in release capture: ${name}`);
    },
  });
  const { readAllActions, load320, chainRows500, excelRows500, excelCounts500, exportRows329,
    calendarEntries, catalogList503, todayView400, doneGroups400, loadDayMarks400,
    routinesOn400, loadPickOptions331, readTables, buildSnapshotFromTables } = api;

  // Both releases use the same synthetic records. Two category names and the
  // priority option were renamed in the public edition. Use the release's vocabulary
  // at its API boundary, then put public category names back in the captured keys.
  const key = /if \(opts\.(\w+)\)/.exec(api.categoryFilter)?.[1];
  if (!key || !api.extraPrimary) throw new Error("Missing release category metadata");
  const priorityLabel = key.charAt(0).toUpperCase() + key.slice(1);
  const source = bcFiles();
  const initFiles = Object.fromEntries(Object.entries(source).map(([path, data]) => [
    path, data.replaceAll('"重点"', JSON.stringify(priorityLabel)).replaceAll('"其他"', JSON.stringify(api.extraPrimary)),
  ]));
  function hashFiles(): Record<string, string> {
    return Object.fromEntries(Object.entries(initFiles).map(([path, data]) =>
      [path, createHash("sha256").update(data).digest("hex")]));
  }
  const hashesBefore = hashFiles();
  const writes: string[] = [];
  function refuse(path: string): never {
    writes.push(path);
    throw new Error(`v5.0.4 attempted to write: ${path}`);
  }
  const files = {
    async list(folder: string) {
      const prefix = folder + "/";
      return [...new Set(Object.keys(initFiles).filter(path => path.startsWith(prefix))
        .map(path => prefix + path.slice(prefix.length).split("/")[0]))];
    },
    async read(path: string) {
      const data = initFiles[path];
      if (data === undefined) throw new Error(`ENOENT: ${path}`);
      return data;
    },
    write: refuse, mkdir: refuse, claimExclusive: refuse,
  };
  const now = new Date("2026-01-05T15:00:00.000Z");
  const load = await load320(files, { device: { id: DEVICE.id, name: DEVICE.name }, now, createId: () => "compare-readonly-id" });
  const pick = await loadPickOptions331(files);
  const mine = new Set(MINE as readonly string[]);
  const me = (MINE as readonly string[])[0] ?? "";
  const tables = await collectTables(files, api.tablePaths());

  const primaries: (string | null)[] = [null, ...Object.keys(load.secondaries ?? {})];
  const WHOS: Who[] = ["mine", "others", "all"];
  const STATUSES: StatusTab[] = ["open", "done", "all"];

  const flow: CompareSnap["flow"] = {};
  for (const who of WHOS) {
    for (const primary of primaries) {
      for (const priority of primary === null || primary === "工作" ? [false, true] : [false]) {
        for (const status of STATUSES) {
          const opts = { who, mine, [key]: priority, primary, secondary: null, today: TODAY, pick };
          const rows = status === "open" ? chainRows500(load, opts) : excelRows500(load, { ...opts, status });
          const ids = uniq(rows.map((x: { recordId?: string; item?: { recordId?: string } }) => status === "open" ? (x as { recordId: string }).recordId : excelId(x)));
          const counts = excelCounts500(load, { ...opts, chain: status === "open", statusTier: status === "all" ? undefined : status });
          const visible = status === "open" ? counts.open : status === "done" ? counts.done : counts.all;
          flow[flowKey(who, primary, priority, status)] = { ids, visible, botsHidden: 0 };
        }
      }
    }
  }

  const t = await readTables(files);
  if (t.status !== "ready") throw new Error(`5.0.4 tables ${t.status}`);
  const snap = buildSnapshotFromTables(t.tables, now, await readAllActions(files), { includeDone: true });
  snap.sections.temp = [];
  const marks = loadDayMarks400(load);

  const priorityIds = new Set((load.items as { recordId: string; secondary: string }[]).filter((it) => it.secondary === priorityLabel).map((it) => it.recordId));
  const addAim = (id: string, secondary: unknown) => {
    const sec = String(secondary ?? "").replace(/[\s\u3000]/g, "").toLowerCase();
    if (sec === key && id) priorityIds.add(id);
  };
  for (const g of (load.routineGroups ?? []) as { id?: string; recordId?: string; secondary?: string }[]) {
    addAim(String(g.id ?? g.recordId ?? ""), g.secondary);
  }
  for (const d of (load.daily ?? []) as { id?: string; recordId?: string; secondary?: string }[]) {
    addAim(String(d.id ?? d.recordId ?? ""), d.secondary);
  }
  const keepAim = (ids: string[], priority: boolean): string[] => priority ? uniq(ids.filter((id) => priorityIds.has(id.split("#")[0]!))) : ids;
  const done: CompareSnap["done"] = {};
  for (const who of WHOS) {
    for (const primary of [null as string | null]) {
      for (const priority of [false, true]) {
        const groups = doneGroups400(snap, { marks, pick, who, mine, load });
        // 旧完成页无一级/重点 过滤参数时，只在 primary=null 采一次，其余格子复用 all 再筛——此处只在 primary=null 填，其它用同一组 ids 以免误报。
        const allIds = uniq(groups.flatMap((g: { rows: unknown[] }) => g.rows.map((r) => itemId(r as DatedItem))));
        const byDay: Record<string, string[]> = {};
        for (const g of groups) {
          const day = dayKey(g.date);
          byDay[day] = uniq(g.rows.map((r: unknown) => itemId(r as DatedItem)));
        }
        const ids = priority ? uniq(allIds.filter((id) => priorityIds.has(id.split("#")[0]!))) : allIds;
        const days: Record<string, string[]> = {};
        for (const [d, v] of Object.entries(byDay)) {
          const f = priority ? uniq(v.filter((id) => priorityIds.has(id.split("#")[0]!))) : v;
          if (f.length) days[d] = f;
        }
        done[viewKey(who, primary, priority)] = { ids, byDay: days };
      }
    }
  }

  const todayView: CompareSnap["todayView"] = {};
  for (const who of WHOS) {
    for (const primary of [null as string | null]) {
      for (const priority of [false, true]) {
        const tv = todayView400(snap, TODAY, { marks, pick, who, mine, load });
        const buckets: TodayCell["buckets"] = { overdue: [], today: [], tomorrow: [], dayAfter: [] };
        for (const col of tv.buckets as NextColumn[]) {
          buckets[bucketMap()[col.key]] = keepAim(uniq(col.groups.flatMap((g) => g.sections.flatMap((s) => s.items.map(itemId)))), priority);
        }
        todayView[viewKey(who, primary, priority)] = {
          buckets,
          fixed: keepAim(uniq((tv.repeat?.open ?? []).map((x: DatedItem) => itemId(x))), priority),
          done: keepAim(uniq((tv.repeat?.done ?? []).map((x: DatedItem) => itemId(x))), priority),
          counts: {
            visible: tv.counts.open,
            undated: 0,
            fixed: (tv.repeat?.open ?? []).length,
            done: tv.counts.done,
            botsHidden: 0,
          },
        };
      }
    }
  }

  const calendar: CompareSnap["calendar"] = {};
  const monthDays = Array.from({ length: 31 }, (_, i) => `2026-01-${String(i + 1).padStart(2, "0")}`);
  for (const who of WHOS) {
    const entries = calendarEntries(load, who, me) as { recordId: string; date: string }[];
    const cells: Record<string, CalCell> = {};
    for (const day of monthDays) {
      const items = entries.filter((e) => e.date === day || e.date.startsWith(day));
      const routines = routinesOn400(snap, day, { marks, pick, who, mine, load }) as DatedItem[];
      cells[day] = { itemIds: uniq(items.map((e) => e.recordId)), routineCount: routines.length, routineDot: routines.length > 0 };
    }
    calendar[who] = { inMonthDays: 31, cells };
  }

  const groups = load.routineGroups ?? [];
  const actIds: string[] = [];
  const groupIds: string[] = [];
  for (const g of groups) {
    groupIds.push(String(g.id ?? g.recordId ?? ""));
    const acts = Array.isArray(g.acts) ? g.acts : [];
    for (const a of acts) actIds.push(compactActId(`${g.id ?? g.recordId}#${a.actId ?? a.id}`));
  }

  const dailies = load.daily ?? [];
  const dailyOpen = dailies.filter((d: { status?: string }) => d.status !== "完成" && d.status !== "取消");
  const dailyDone = dailies.filter((d: { status?: string }) => d.status === "完成");
  const daily: CompareSnap["daily"] = {
    open: { ids: uniq(dailyOpen.map((d: { id?: string; recordId?: string }) => d.id ?? d.recordId ?? "")), visible: dailyOpen.length, open: dailyOpen.length, done: dailyDone.length },
    done: { ids: uniq(dailyDone.map((d: { id?: string; recordId?: string }) => d.id ?? d.recordId ?? "")), visible: dailyDone.length, open: dailyOpen.length, done: dailyDone.length },
    all: { ids: uniq(dailies.map((d: { id?: string; recordId?: string }) => d.id ?? d.recordId ?? "")), visible: dailies.length, open: dailyOpen.length, done: dailyDone.length },
  };

  const trashEntries = load.trash ?? [];
  const trashKinds: Record<string, string[]> = { all: uniq(trashEntries.map((e: { trashId?: string; id?: string }) => e.trashId ?? e.id ?? "")) };
  for (const e of trashEntries) {
    const kind = String(e.kind ?? e.type ?? "item");
    trashKinds[kind] = uniq([...(trashKinds[kind] ?? []), e.trashId ?? e.id ?? ""]);
  }

  const catalog: Record<string, CatalogCell> = {};
  for (const e of catalogList503(load, { pick }) as { key: string; kind: string; open: number; done: number; cancelled: number }[]) {
    catalog[catalogId(e.key, e.kind)] = { open: e.open, done: e.done, cancelled: e.cancelled };
  }

  const excel: CompareSnap["excel"] = {};
  const numById = new Map(tables.pending.map((x) => [x.id, x.number]));
  for (const who of WHOS) {
    for (const status of STATUSES) {
      const opts = { who, mine, [key]: false, primary: null, secondary: null, today: TODAY, pick, status };
      const rows = excelRows500(load, opts) as { recordId?: string; item?: { recordId?: string } }[];
      const ids = uniq(rows.map(excelId));
      excel[`${who}/${status}`] = { ids, numbers: uniq(ids.map((id) => numById.get(id) ?? "").filter((n) => n !== "")) };
    }
  }

  const exported = exportRows329(load) as string[][];
  const header = exported[0] ?? [];
  const bodies = exported.slice(1);
  const idIdx = header.indexOf("记录ID") >= 0 ? header.indexOf("记录ID") : 1;
  const numIdx = header.indexOf("事项编号") >= 0 ? header.indexOf("事项编号") : 0;
  const download = {
    colCount: header.length,
    ids: uniq(bodies.map((r) => String(r[idIdx] ?? ""))),
    numbers: uniq(bodies.map((r) => String(r[numIdx] ?? "")).filter((n) => n !== "")),
  };

  const snapshot: CompareSnap = {
    side: "old",
    today: TODAY,
    role: String(load.device?.role ?? "unknown"),
    tables,
    flow,
    done,
    todayView,
    calendar,
    routine: { groupIds: uniq(groupIds), actIds: uniq(actIds), groups: groupIds.length, acts: actIds.length },
    daily,
    trashKinds,
    catalog,
    excel,
    download,
    hashesBefore,
    hashesAfter: hashFiles(),
    writes,
  };
  if (writes.length || snapshot.role !== "readonly") throw new Error("Release capture was not read-only");
  const publicSnapshot = JSON.parse(JSON.stringify(snapshot)
    .replaceAll(priorityLabel, "重点").replaceAll(api.extraPrimary, "其他")) as CompareSnap;
  return { releaseSha256, fixtureSha256: createHash("sha256").update(JSON.stringify(source)).digest("hex"), snapshot: publicSnapshot };
}
