/** 启动/切源/重载后跑 inspect；有待修或迁移损坏则强制只读，不自动修。 */
import type { StoreRuntime } from "./source";

export function applyInspectGate(rt: StoreRuntime): void {
  if (!rt.ops) {
    rt.forceReadonly = false;
    return;
  }
  const report = rt.ops.inspectData(rt);
  const blocked = report.repairCount > 0 || report.migration === "damaged" || report.migration === "newer";
  rt.forceReadonly = blocked;
  if (blocked) rt.reason = "needs_repair";
  else if (rt.reason === "needs_repair") rt.reason = undefined;
}
