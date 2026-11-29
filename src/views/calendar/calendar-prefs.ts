import type { CalendarMode, CalendarScale } from "../../ui/calendar-view/contract";
import type { CalendarWho } from "./calendar-port";
import { decodePrefs, encodePrefs } from "../../modules/store/contract";
import { PREFS_KEY, type PrefsStorage } from "../flow/flow-state";

export interface CalendarPrefs {
  who: CalendarWho;
  scale: CalendarScale;
  mode: CalendarMode;
  bottomOpen: boolean;
}

export const DEFAULT_CALENDAR_PREFS: CalendarPrefs = Object.freeze({
  who: "all",
  scale: "max",
  mode: "month",
  bottomOpen: true,
});

/** 存取口：等 A 的 ViewPrefs.calendar（v 仍 1，键 bcm2:prefs）定了再接，这里不写死字段名。 */
export interface CalendarPrefsStorage {
  load(): unknown;
  save(p: CalendarPrefs): void;
}

/** 接 bcm2:prefs（ViewPrefs v1 的 calendar 字段），保留 flow/today 等其他字段。 */
export function viewPrefsCalendarStorage(storage: PrefsStorage): CalendarPrefsStorage {
  return {
    load(): unknown {
      return decodePrefs(storage.load(PREFS_KEY)).calendar ?? null;
    },
    save(p: CalendarPrefs): void {
      const prev = decodePrefs(storage.load(PREFS_KEY));
      storage.save(PREFS_KEY, encodePrefs({ ...prev, v: 1, calendar: p }));
    },
  };
}

export interface CalendarPrefsStore {
  get(): CalendarPrefs;
  set(patch: Partial<CalendarPrefs>): CalendarPrefs;
}

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === "object" && raw !== null;
}

function sanitize(raw: unknown): Partial<CalendarPrefs> {
  if (!isRecord(raw)) {
    return {};
  }
  const out: Partial<CalendarPrefs> = {};
  const who = raw["who"];
  if (who === "mine" || who === "others" || who === "all") {
    out.who = who;
  }
  const scale = raw["scale"];
  if (scale === "max" || scale === "80") {
    out.scale = scale;
  }
  const mode = raw["mode"];
  if (mode === "month" || mode === "week") {
    out.mode = mode;
  }
  const bottomOpen = raw["bottomOpen"];
  if (typeof bottomOpen === "boolean") {
    out.bottomOpen = bottomOpen;
  }
  return out;
}

export function createCalendarPrefs(storage?: CalendarPrefsStorage): CalendarPrefsStore {
  let current: CalendarPrefs = {
    ...DEFAULT_CALENDAR_PREFS,
    ...sanitize(storage?.load()),
  };
  return {
    get(): CalendarPrefs {
      return current;
    },
    set(patch: Partial<CalendarPrefs>): CalendarPrefs {
      current = { ...current, ...patch };
      storage?.save(current);
      return current;
    },
  };
}
