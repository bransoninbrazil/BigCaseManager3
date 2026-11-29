import { createElement } from "react";
import type { ViewDef } from "../shared/services";
import type { PrefsStorage } from "../flow/flow-state";
import { createPagePrefs, DEFAULT_ROUTINE_PREFS } from "../shared/page-prefs";
import { RoutineView } from "./RoutineView";

/** 0.0.5 例行页；storage 给了就把一级筛选记在 bcm2:prefs 的 routine 段。 */
export function createRoutineView(storage?: PrefsStorage): ViewDef {
  const prefs = createPagePrefs("routine", DEFAULT_ROUTINE_PREFS, storage);
  return {
    id: "routine",
    title: "例行",
    slot: "tab",
    order: 40,
    render() {
      return createElement(RoutineView, { prefs });
    },
  };
}
