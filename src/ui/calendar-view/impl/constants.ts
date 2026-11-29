// 审合：常量独立成文件，免得 impl → contract → impl 运行时环（check-boundaries B3）。
/** 未拉长时格内最多显示条数，其余收成「+N」。 */
export const CALENDAR_FOLD_AT = 3;
/** 拉长后达到这么多条就格内滚动（data-scroll）。 */
export const CALENDAR_SCROLL_AT = 14;
/** 周日为第一列。 */
export const WEEKDAY_LABELS: readonly string[] = ["日", "一", "二", "三", "四", "五", "六"];
