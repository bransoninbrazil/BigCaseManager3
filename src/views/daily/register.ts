import { createElement } from "react";
import type { ViewDef } from "../shared/services";
import type { PrefsStorage } from "../flow/flow-state";
import { createPagePrefs, DEFAULT_DAILY_PREFS } from "../shared/page-prefs";
import { DailyView } from "./DailyView";

/** 0.0.5 日常页；storage 给了就把一级与完成状态筛选记在 bcm2:prefs 的 daily 段。 */
export function createDailyView(storage?: PrefsStorage): ViewDef {
  const prefs = createPagePrefs("daily", DEFAULT_DAILY_PREFS, storage);
  return {
    id: "daily",
    title: "日常",
    slot: "tab",
    order: 45,
    render() {
      return createElement(DailyView, { prefs });
    },
  };
}
