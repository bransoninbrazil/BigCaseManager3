import { decodePrefs, encodePrefs } from "../../modules/store/contract";
import type { ViewPrefs } from "../../modules/store/contract";
import { PREFS_KEY, type PrefsStorage } from "../flow/flow-state";

export type PageKey = "routine" | "daily" | "excel";

export type PagePrefsOf<K extends PageKey> = NonNullable<ViewPrefs[K]>;

export interface PagePrefs<T> {
	get(): T;
	set(patch: Partial<T>): T;
}

export const DEFAULT_ROUTINE_PREFS: PagePrefsOf<"routine"> = { primary: null };

export const DEFAULT_DAILY_PREFS: PagePrefsOf<"daily"> = { primary: null, status: "open" };

/** 0.0.6 表格：默认未完成、全部人；primary/priority 不进偏好。 */
export const DEFAULT_EXCEL_PREFS: PagePrefsOf<"excel"> = { who: "all", status: "open", search: "", sort: null, filters: {} };

export function createPagePrefs<K extends PageKey>(
	key: K,
	defaults: PagePrefsOf<K>,
	storage?: PrefsStorage,
): PagePrefs<PagePrefsOf<K>> {
	let current = {
		...defaults,
		...(storage ? decodePrefs(storage.load(PREFS_KEY))[key] ?? {} : {}),
	} as PagePrefsOf<K>;

	return {
		get(): PagePrefsOf<K> {
			return current;
		},
		set(patch: Partial<PagePrefsOf<K>>): PagePrefsOf<K> {
			current = { ...current, ...patch };
			if (storage) {
				const prev = decodePrefs(storage.load(PREFS_KEY));
				storage.save(PREFS_KEY, encodePrefs({ ...prev, [key]: current }));
			}
			return current;
		},
	};
}
