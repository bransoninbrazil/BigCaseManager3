import type { TimezonePort } from "../../modules/timezone/contract";

export interface ZoneLocal {
  name: string;
  local: string | null;
}

export interface ZoneTimed {
  time: string | null;
  zone: string | null;
  /** 动作时区当地发生日（数据层给时不再猜 ±1 天）。 */
  localDay?: string | null;
}

function shiftDay(day: string, n: number): string {
  const d = new Date(
    Date.UTC(
      Number(day.slice(0, 4)),
      Number(day.slice(5, 7)) - 1,
      Number(day.slice(8, 10)) + n,
    ),
  );
  return d.toISOString().slice(0, 10);
}

export function localTimeOn(
  row: ZoneTimed,
  day: string,
  clock: TimezonePort,
  tz: string,
): string | null {
  if (row.time === null) {
    return null;
  }
  if (row.zone === null || row.zone === tz) {
    return row.time;
  }
  if (row.localDay !== undefined && row.localDay !== null) {
    const r = clock.fromLocal(row.localDay, row.time, row.zone);
    return r.ok ? clock.formatLocal(r.iso, tz, "time") : null;
  }
  const candidates = [day, shiftDay(day, -1), shiftDay(day, 1)];
  for (const d of candidates) {
    const r = clock.fromLocal(d, row.time, row.zone);
    if (r.ok && clock.formatLocal(r.iso, tz, "date") === day) {
      return clock.formatLocal(r.iso, tz, "time");
    }
  }
  return null;
}

export function zoneLocal(
  row: ZoneTimed,
  day: string,
  clock: TimezonePort,
  tz: string,
): ZoneLocal | null {
  if (row.zone === null || row.zone === tz) {
    return null;
  }
  return {
    name: clock.zoneLabel(row.zone),
    local: localTimeOn(row, day, clock, tz),
  };
}
