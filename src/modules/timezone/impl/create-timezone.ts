import type { TimezonePort, TimezoneOptions } from "../contract";
import { ZONE_COUNTRY } from "./zone-country";
import { formatIn, isValidTimeZone, storageDayOf, storageIsoOf, zonedDateTimeToIso } from "./zoned";

export function createTimezone(options?: TimezoneOptions): TimezonePort {
  const now = options?.now ?? (() => new Date());
  const injected = options?.deviceTimeZone;
  const deviceTimeZone = (): string => {
    if (typeof injected === "string") return injected;
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      return tz && tz.length > 0 ? tz : "UTC";
    } catch {
      return "UTC";
    }
  };
  return {
    now,
    deviceTimeZone,
    storageIso: (at: Date) => storageIsoOf(at),
    storageDay: (at: Date) => storageDayOf(at),
    fromLocal(date: string, time: string | null, tz: string) {
      if (!isValidTimeZone(tz)) return { ok: false, error: "invalid_time_zone" };
      const iso = zonedDateTimeToIso(date, time ?? "00:00", tz);
      if (iso === null) return { ok: false, error: "invalid_local_time" };
      return { ok: true, iso };
    },
    formatLocal: (iso: string, tz: string, format: "date" | "time" | "datetime") =>
      formatIn(iso, tz, format),
    zoneLabel: (tz: string) => ZONE_COUNTRY[tz] ?? tz,
  };
}
