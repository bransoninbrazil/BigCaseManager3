import type { CalendarMode, CalendarRange } from "../../store/contract";

/** 周起始已定：周日为第一列。 */
const WEEK_START = 7 as const;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatCivil(y: number, m: number, d: number): string {
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

function parseAnchor(anchor: string): { y: number; m: number; d: number } {
  const parts = anchor.split("-");
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = parts.length > 2 ? Number(parts[2]) : 1;
  return { y, m, d };
}

function civilToUtc(y: number, m: number, d: number): number {
  return Date.UTC(y, m - 1, d);
}

function utcToCivil(ms: number): { y: number; m: number; d: number } {
  const dt = new Date(ms);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

const DAY_MS = 86400000;

/** 返回该 UTC 民用日所在周的周日（周日为第一列）。 */
function sundayOf(ms: number): number {
  const dow = new Date(ms).getUTCDay(); // 0 = Sunday
  return ms - dow * DAY_MS;
}

export function visibleRange(mode: CalendarMode, anchor: string): CalendarRange {
  const { y, m, d } = parseAnchor(anchor);

  if (mode === "week") {
    const startMs = sundayOf(civilToUtc(y, m, d));
    const days: string[] = [];
    for (let i = 0; i < 7; i++) {
      const c = utcToCivil(startMs + i * DAY_MS);
      days.push(formatCivil(c.y, c.m, c.d));
    }
    return {
      start: days[0] as string,
      end: days[6] as string,
      days,
      weekCount: 1,
      weekStart: WEEK_START,
    };
  }

  const firstMs = civilToUtc(y, m, 1);
  const lastMs = civilToUtc(y, m + 1, 0);
  const startMs = sundayOf(firstMs);
  const endMs = sundayOf(lastMs) + 6 * DAY_MS;

  const days: string[] = [];
  for (let ms = startMs; ms <= endMs; ms += DAY_MS) {
    const c = utcToCivil(ms);
    days.push(formatCivil(c.y, c.m, c.d));
  }

  return {
    start: days[0] as string,
    end: days[days.length - 1] as string,
    days,
    weekCount: days.length / 7,
    weekStart: WEEK_START,
  };
}
