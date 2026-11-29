import type { BackgroundTick, CheckReport } from "../../modules/store/contract";

export const MIGRATION_TEXT: Record<CheckReport["migration"], string> = {
  complete: "迁移已完成",
  pending: "有未完成的升级",
  damaged: "数据文件损坏，已保持只读",
  newer: "数据文件来自更高版本，已保持只读",
};

export const REPAIR_CONFIRM = { title: "修复数据？", text: "修复选项并对账回收站，只写沙盒。", ok: "修复" } as const;
export const UPGRADE_CONFIRM = { title: "升级数据？", text: "执行未完成的升级，只写沙盒；已完成的不会重跑。", ok: "升级" } as const;
export const NOT_WRITER_HINT = "本机不是写入设备或数据源只读：只能检查，不能修复或升级";
export const EMPTY_TEXT = "点「检查数据」生成报告（只读，不写文件）";

/** 「重新读取」后只提示，不自动写；0 处不提示。 */
export function repairPromptText(n: number): string | null {
  return n > 0 ? `发现 ${n} 处需要修` : null;
}

export function summaryText(r: CheckReport): string {
  return `${r.issues.length} 个问题 · ${r.unrecognized.length} 个未识别人名 · 可修 ${r.repairCount} 处`;
}

export interface TickNotice {
  kind: "error" | "notice";
  text: string;
}

/** 后台一轮的短提示（不含文件路径；queue.blocked 可能是路径，不显示）；没有要说的返回空数组。 */
/** 0.0.8（GBot）：后台每轮只报问题；正常处理的排单不提示。 */
export function tickNotices(t: BackgroundTick): TickNotice[] {
  const out: TickNotice[] = [];
  if (t.orders.stopped || t.orders.failed > 0 || t.orders.gap.length > 0) {
    const gap = t.orders.gap.map((g) => `来源 ${g.source} 缺第 ${g.seq} 号`).join("、");
    const fallback = gap !== "" ? `排单缺号，该来源已暂停：${gap}` : `有 ${t.orders.failed} 条排单未落表`;
    out.push({ kind: "error", text: t.orders.message ?? fallback });
  }
  if (t.orders.misfiled > 0) out.push({ kind: "notice", text: `${t.orders.misfiled} 条排单放错目录，未处理` });
  if (t.queue.blocked !== undefined || t.queue.message !== undefined) {
    out.push({ kind: "error", text: t.queue.message ?? "离线队列有一条写入未完成，下一轮再试" });
  }
  return out;
}
