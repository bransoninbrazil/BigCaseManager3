import type { CalendarCell, CalendarFixedRow, CalendarDayList } from "../../modules/store/contract";
import type { CalendarDayVM, CalendarDayListVM, CalendarFixedVM, CalendarEntrySource } from "./calendar-port";

function toSource(kind: "未完事项" | "临时追加" | "大事项" | "daily"): CalendarEntrySource {
  switch (kind) {
    case "未完事项":
      return "item";
    case "临时追加":
      return "temp";
    case "大事项":
      return "case";
    case "daily":
      return "daily";
  }
}

export function mapCalendarCells(cells: readonly CalendarCell[]): CalendarDayVM[] {
  return cells.map((cell) => ({
    day: cell.day,
    entries: cell.items.map((x) => {
      const source = toSource(x.kind);
      return {
        key: `${source}:${x.recordId}`,
        source,
        recordId: x.recordId,
        title: x.title,
        colorKey: x.colorKey,
        due: x.due ?? "",
        time: x.time,
        done: x.done,
        draggable: !x.done,
      };
    }),
    routines: cell.routines.map((r) => ({
      rowId: r.rowId,
      recordId: r.recordId,
      actId: r.actId,
      title: r.title,
      rule: r.ruleText,
      time: r.time,
      zone: r.zone,
      startDay: r.startDay,
      owners: r.owners,
      localDay: r.localDay,
    })),
  }));
}

function toFixed(row: CalendarFixedRow): CalendarFixedVM {
  return {
    rowId: row.rowId,
    kind: row.kind,
    recordId: row.recordId,
    actId: row.actId,
    title: row.title,
    primary: row.primary,
    secondary: row.secondary,
    colorKey: row.colorKey,
    owners: row.owners,
    time: row.time,
    zone: row.zone,
    mark: row.mark,
    rule: row.ruleText,
    startDay: row.startDay,
    checkable: row.checkable,
    localDay: row.localDay,
  };
}

/** list:"both" 单次查询：未完成侧 + done* 已完成侧。 */
export function mapCalendarList(list: CalendarDayList): CalendarDayListVM {
  return {
    day: list.day,
    open: {
      items: list.items,
      cases: list.cases,
      fixed: list.fixed.map(toFixed),
    },
    done: {
      items: list.doneItems ?? [],
      cases: list.doneCases ?? [],
      fixed: (list.doneFixed ?? []).map(toFixed),
    },
    counts: list.counts,
    nextTime: list.nextTime,
  };
}
