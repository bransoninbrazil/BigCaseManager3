import { createElement } from "react";
import type { ViewDef } from "../shared/services";
import type { PrefsStorage } from "../flow/flow-state";
import { TodayView } from "./TodayView";
import { createTodayPrefs } from "./today-prefs";

/** storage 给了就记住筛选和底部「例行·日常」展开（ViewPrefs.today，键 bcm2:prefs）。 */
export function createTodayView(storage?: PrefsStorage): ViewDef {
  const prefs = createTodayPrefs(storage);
  return {
    id: "today",
    title: "当下清单",
    slot: "tab",
    order: 20,
    render() {
      return createElement(TodayView, { prefs });
    },
  };
}

export const todayView: ViewDef = createTodayView();
