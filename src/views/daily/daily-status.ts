import type { DailyRowVM } from "./daily-port";

type DailyStatusText = NonNullable<DailyRowVM["status"]>;

export const DAILY_STATUS_KEY: Readonly<Record<DailyStatusText, string>> = {
  未启动: "not-started",
  紧急进行中: "urgent",
  正常开展中: "active",
  延期: "delayed",
  已完成: "done",
  取消: "cancelled",
};

/** null 或未知文本 → undefined（不写 data-status）。 */
export function dailyStatusKey(status: DailyRowVM["status"]): string | undefined {
  if (status === null) return undefined;
  return (DAILY_STATUS_KEY as Readonly<Record<string, string>>)[status];
}
