import type { CalendarDay, CalendarMode } from "../contract";

function parse(day: string): [number, number, number] {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  const d = Number(day.slice(8, 10));
  return [y, m, d];
}

function pad2(n: number): string {
  return n < 10 ? "0" + String(n) : String(n);
}

function fmt(y: number, m: number, d: number): string {
  return String(y) + "-" + pad2(m) + "-" + pad2(d);
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = parse(day);
  const t = Date.UTC(y, m - 1, d) + n * 86400000;
  const dt = new Date(t);
  return fmt(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function weekdayOf(day: string): number {
  const [y, m, d] = parse(day);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function makeDay(day: string, inMonth: boolean, today: string): CalendarDay {
  return {
    day,
    inMonth,
    isToday: day === today,
    weekday: weekdayOf(day),
  };
}

export function monthWeeks(year: number, month: number, today: string): CalendarDay[][] {
  const first = fmt(year, month, 1);
  const start = addDays(first, -weekdayOf(first));
  const nextMonthFirst = month === 12 ? fmt(year + 1, 1, 1) : fmt(year, month + 1, 1);
  const last = addDays(nextMonthFirst, -1);
  const end = addDays(last, 6 - weekdayOf(last));
  const prefix = fmt(year, month, 0).slice(0, 7);
  const rows: CalendarDay[][] = [];
  let cursor = start;
  while (cursor <= end) {
    const row: CalendarDay[] = [];
    for (let i = 0; i < 7; i++) {
      const day = addDays(cursor, i);
      row.push(makeDay(day, day.slice(0, 7) === prefix, today));
    }
    rows.push(row);
    cursor = addDays(cursor, 7);
  }
  return rows;
}

export function weekOf(anchor: string, today: string): CalendarDay[] {
  const start = addDays(anchor, -weekdayOf(anchor));
  const row: CalendarDay[] = [];
  for (let i = 0; i < 7; i++) {
    row.push(makeDay(addDays(start, i), true, today));
  }
  return row;
}

export function visibleRange(mode: CalendarMode, anchor: string): { from: string; to: string } {
  if (mode === "week") {
    const row = weekOf(anchor, anchor);
    const first = row[0];
    const last = row[row.length - 1];
    const from = first ? first.day : anchor;
    const to = last ? last.day : anchor;
    return { from, to };
  }
  const [y, m] = parse(anchor);
  const weeks = monthWeeks(y, m, anchor);
  const firstRow = weeks[0];
  const lastRow = weeks[weeks.length - 1];
  const firstCell = firstRow ? firstRow[0] : undefined;
  const lastCell = lastRow ? lastRow[lastRow.length - 1] : undefined;
  const from = firstCell ? firstCell.day : anchor;
  const to = lastCell ? lastCell.day : anchor;
  return { from, to };
}

export function shiftAnchor(mode: CalendarMode, anchor: string, dir: -1 | 1): string {
  if (mode === "week") {
    return addDays(anchor, dir * 7);
  }
  const [y, m] = parse(anchor);
  const total = y * 12 + (m - 1) + dir;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return fmt(ny, nm, 1);
}

export function rangeTitle(mode: CalendarMode, anchor: string): string {
  if (mode === "month") {
    const [y, m] = parse(anchor);
    return String(y) + "年" + String(m) + "月";
  }
  const row = weekOf(anchor, anchor);
  const first = row[0];
  const last = row[row.length - 1];
  const fromDay = first ? first.day : anchor;
  const toDay = last ? last.day : anchor;
  const [fy, fm, fd] = parse(fromDay);
  const [, tm, td] = parse(toDay);
  return (
    String(fy) +
    "年" +
    String(fm) +
    "月" +
    String(fd) +
    "日 – " +
    String(tm) +
    "月" +
    String(td) +
    "日"
  );
}
