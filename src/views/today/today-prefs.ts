import type { ViewPrefs } from "../../modules/store/contract";
import { decodePrefs, encodePrefs } from "../../modules/store/contract";
import { PREFS_KEY, type PrefsStorage } from "../flow/flow-state";

export type TodayPrefs = NonNullable<ViewPrefs["today"]>;

export const DEFAULT_TODAY_PREFS: TodayPrefs = Object.freeze({
  primary: null,
  priority: false,
  who: "all",
  bottomOpen: true,
});

export interface TodayPrefsStore {
  get(): TodayPrefs;
  set(patch: Partial<TodayPrefs>): TodayPrefs;
}

function cloneDefault(): TodayPrefs {
  return { ...DEFAULT_TODAY_PREFS };
}

export function createTodayPrefs(storage?: PrefsStorage): TodayPrefsStore {
  let current: TodayPrefs;
  if (storage) {
    const prefs = decodePrefs(storage.load(PREFS_KEY));
    const t = prefs.today;
    current = t ? { ...DEFAULT_TODAY_PREFS, ...t } : cloneDefault();
  } else {
    current = cloneDefault();
  }

  return {
    get(): TodayPrefs {
      return current;
    },
    set(patch: Partial<TodayPrefs>): TodayPrefs {
      current = { ...current, ...patch };
      if (storage) {
        const prev = decodePrefs(storage.load(PREFS_KEY));
        storage.save(PREFS_KEY, encodePrefs({ ...prev, v: 1, today: current }));
      }
      return current;
    },
  };
}
