export type TodayBucket = "overdue" | "today" | "tomorrow" | "dayAfter";

export type TodayRowKind = "item" | "temp" | "routine" | "daily";

export type TodayWho = "mine" | "others" | "all";

export interface TodayFilter { who: TodayWho; primary: string | null; priority: boolean }

export const DEFAULT_TODAY_FILTER: TodayFilter = { who: "all", primary: null, priority: false };

export interface TodayBucketMeta { key: TodayBucket; title: string }

export const TODAY_BUCKETS: readonly TodayBucketMeta[] = [
  { key: "overdue", title: "已逾期" },
  { key: "today", title: "今天" },
  { key: "tomorrow", title: "明天" },
  { key: "dayAfter", title: "后天" },
];

/** 圆点完成后淡出时长（PRD：0.6 秒）。撤销条时长沿用 useFlowToast 的 TOAST_MS=3000，这里不重复定义。 */
export const TODAY_LEAVE_MS = 600;

export const BOTTOM_TITLE = "例行·日常";

export interface TodayDragSource { kind: TodayRowKind; bucket: TodayBucket; primary: string; secondary: string }

export type TodayDropTarget =
  | { type: "bucket"; bucket: TodayBucket }
  | { type: "group"; bucket: TodayBucket; primary: string; secondary: string };

export type DropReason = "overdue" | "routine_regroup" | "readonly_kind" | "case_required" | "same_place";

export type DropVerdict = { ok: true } | { ok: false; reason: DropReason };

export function judgeDrop(src: TodayDragSource, target: TodayDropTarget): DropVerdict {
  if (target.bucket === "overdue") {
    return { ok: false, reason: "overdue" };
  }
  if (src.kind === "routine") {
    if (
      target.type === "group" &&
      (target.primary !== src.primary || target.secondary !== src.secondary)
    ) {
      return { ok: false, reason: "routine_regroup" };
    }
    return { ok: false, reason: "readonly_kind" };
  }
  if (src.kind === "daily") {
    return { ok: false, reason: "readonly_kind" };
  }
  if (
    src.kind === "item" &&
    target.type === "group" &&
    (target.primary !== src.primary || target.secondary !== src.secondary)
  ) {
    return { ok: false, reason: "case_required" };
  }
  if (target.type === "bucket" && target.bucket === src.bucket) {
    return { ok: false, reason: "same_place" };
  }
  if (
    target.type === "group" &&
    target.bucket === src.bucket &&
    target.primary === src.primary &&
    target.secondary === src.secondary
  ) {
    return { ok: false, reason: "same_place" };
  }
  return { ok: true };
}

/** 组/卡头部拒收短句（头部一行放得下）；完整原因见 dropMessage，放 title。 */
export function dropHint(reason: DropReason): string {
  if (reason === "case_required") {
    return "要挂大事项，不能跨二级";
  }
  return dropMessage(reason);
}

export function dropMessage(reason: DropReason): string {
  switch (reason) {
    case "overdue":
      return "不能拖进「已逾期」";
    case "routine_regroup":
      return "例行不能靠拖动改分组";
    case "readonly_kind":
      return "例行、日常不能拖动";
    case "case_required":
      return "未完事项要挂大事项，不能拖到别的二级";
    case "same_place":
      return "";
  }
}

export function groupLabel(primary: string, secondary: string): string {
  return secondary === "" ? `${primary} › 未分二级` : `${primary} › ${secondary}`;
}
