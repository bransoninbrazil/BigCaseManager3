import { createElement, type ComponentType, type ReactElement } from "react";
import type { ViewDef } from "../shared/services";
import type { PrefsStorage } from "../flow/flow-state";
import { createPagePrefs, DEFAULT_EXCEL_PREFS } from "../shared/page-prefs";
import { LazyView, type LazyViewProps } from "../shared/LazyView";
import type { ExcelView } from "./ExcelView";

export type ExcelViewProps = Parameters<typeof ExcelView>[0];
export type ExcelViewComponent = ComponentType<ExcelViewProps>;

export async function loadExcelView(): Promise<ExcelViewComponent> {
  return (await import("./ExcelView")).ExcelView;
}

export const EXCEL_LOADING_TEXT = "正在加载 Excel 表格…";
export const EXCEL_LOAD_ERROR = "Excel 表格没能加载，请点「重试」；仍不行请重新打开插件";

/** 0.0.6 Excel 表格：侧挂视图（不占页签），由未完事项工具条「转化为Excel」进入；
 *  storage 给了就把谁/状态/搜索/排序/列筛选记在 bcm2:prefs 的 excel 段。
 *  The translated UI opens the bundled view when first requested. */
export function createExcelView(storage: PrefsStorage | undefined, load: () => Promise<ComponentType<ExcelViewProps>>): ViewDef {
  const prefs = createPagePrefs("excel", DEFAULT_EXCEL_PREFS, storage);
  const Lazy = LazyView as (p: LazyViewProps<ExcelViewProps>) => ReactElement;
  return {
    id: "excel",
    title: "Excel 表格",
    slot: "side",
    order: 15,
    render() {
      return createElement(Lazy, { load, props: { prefs }, errorText: EXCEL_LOAD_ERROR, loadingText: EXCEL_LOADING_TEXT });
    },
  };
}
