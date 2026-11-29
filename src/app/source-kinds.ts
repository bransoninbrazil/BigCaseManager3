import type { SourceKind, SourceState } from "../modules/store/contract";

export const SOURCE_OPTIONS: ReadonlyArray<{ kind: SourceKind; label: string }> = [
  { kind: "official-rw", label: "正式数据（可写）" },
];
/** 页头标签；sandbox 分支仅为旧内部调用兼容，设置页不再提供该数据源。 */
export function sourceBadge(s: SourceState): string {
  if (s.forceReadonly === true) {
    if (s.kind === "official-rw") return "正式数据·只读（检查未过）";
    if (s.kind === "sandbox") return "沙盒·只读（检查未过）";
  }
  if (s.kind === "official-rw") return "正式数据·可写";
  if (s.kind === "official-ro") return "正式数据·只读";
  return "沙盒";
}
/** 审合：reasonText 即 errorText(needs_repair)，本身已说「有待修项、强制只读」，这里只补「不自动修、怎么修」，避免重复。 */
export function forcedReadonlyText(reasonText: string): string {
  return `${reasonText}。不会自动修；本机是写入设备后，可在「数据检查」里手动修。`;
}
export const GO_CHECK_LABEL = "去数据检查";
export const UNDO_LABEL = "撤销这次修改";
export const DISCARD_LABEL = "放弃这次修改";
export const UNDO_CONFIRM = { title: "撤销这次修改？", body: "会把数据恢复到这次修改之前。只能撤销最近一条。", ok: "撤销这次修改" } as const;
export const UNDO_ONLY_LATEST = "只能撤销最近一条";
export const RECENT_COUNT_TEXT = (n: number): string => `最近修改 ${n} 条`;
