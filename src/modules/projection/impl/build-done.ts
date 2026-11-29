import type { DoneResult, DoneRow, DoneDay, DoneSpec, ItemRow, Options } from "../../store/contract";
import type { ProjectionContext } from "../contract";
import type { ParsedData } from "./build-projection";
import { applyFilters, caseMap, doneRows, dropBots, isBotRow, toItemRow, whoFilter } from "./build-flow";

function dayOfIso(context: ProjectionContext, iso: string): string {
  if (context.dayOf) return context.dayOf(iso);
  return iso.slice(0, 10);
}

function doneAtOf(item: { doneAt?: string | null }): string | null {
  const v = item.doneAt;
  if (v === undefined || v === null || v === "") return null;
  return v;
}

function compareDesc(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? 1 : -1;
}

export function buildDone(data: ParsedData, spec: DoneSpec, context: ProjectionContext): DoneResult {
  const keys = data.options.primaryColors;
  const cases = caseMap(data.cases);
  const base = doneRows(data.items, cases);
  const filtered = applyFilters(base, {
    view: "flow",
    status: "done",
    primary: spec.primary,
    priority: spec.priority,
    secondary: spec.secondary,
    who: spec.who,
  });
  let botsHidden = 0;
  for (const row of filtered) {
    if (isBotRow(row.item, data.bots)) botsHidden += 1;
  }
  const noBots = dropBots(filtered, data.bots);
  const whoRows = whoFilter(noBots, spec.who, context.mine, data.normalize);

  const entries: { row: DoneRow; day: string; doneAt: string | null }[] = [];
  for (const row of whoRows) {
    const itemRow: ItemRow = toItemRow(row, context.revision, keys);
    const doneAt = doneAtOf(row.item);
    const done: DoneRow = {
      ...itemRow,
      doneAt,
      temp: row.item.kind === "临时追加",
      undoable: true,
    };
    const day = doneAt === null ? "" : dayOfIso(context, doneAt);
    entries.push({ row: done, day, doneAt });
  }

  entries.sort((a, b) => {
    if (a.day !== b.day) {
      if (a.day === "") return 1;
      if (b.day === "") return -1;
      return compareDesc(a.day, b.day);
    }
    const da = a.doneAt ?? "";
    const db = b.doneAt ?? "";
    return compareDesc(da, db);
  });

  const days: DoneDay[] = [];
  const rows: DoneRow[] = [];
  let currentDay: string | null = null;
  let bucket: DoneRow[] = [];
  for (const entry of entries) {
    if (currentDay === null || entry.day !== currentDay) {
      if (currentDay !== null) days.push({ day: currentDay, rows: bucket });
      currentDay = entry.day;
      bucket = [];
    }
    bucket.push(entry.row);
    rows.push(entry.row);
  }
  if (currentDay !== null) days.push({ day: currentDay, rows: bucket });

  const options: Options = data.options;
  return {
    view: "done",
    days,
    rows,
    counts: { visible: rows.length, botsHidden },
    options,
    revision: context.revision,
  };
}
