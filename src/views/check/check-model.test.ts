import { describe, expect, it } from "vitest";
import type { BackgroundTick } from "../../modules/store/contract";
import { repairPromptText, summaryText, tickNotices } from "./check-model";

const tick = (p: Partial<BackgroundTick> = {}): BackgroundTick => ({
  orders: { applied: 0, failed: 0, gap: [], misfiled: 0, stopped: false },
  queue: { flushed: 0 },
  archived: { moved: 0 },
  dayChanged: false,
  ...p,
});

describe("check-model", () => {
  it("repairPromptText：>0 才提示", () => {
    expect(repairPromptText(0)).toBeNull();
    expect(repairPromptText(3)).toBe("发现 3 处需要修");
  });
  it("summaryText", () => {
    expect(summaryText({ issues: [{ code: "x", message: "m" }], migration: "complete", unrecognized: [{ name: "旧写法丁", count: 2 }], repairCount: 1, canRepair: true, canUpgrade: false })).toBe("1 个问题 · 1 个未识别人名 · 可修 1 处");
  });
  it("tickNotices：无事不吵", () => {
    expect(tickNotices(tick())).toEqual([]);
  });
  it("tickNotices：只报问题（落表数不提示）、缺号（无 message 时自拼）、错目录、队列冲突（不显示 blocked 原文）", () => {
    const n = tickNotices(tick({
      orders: { applied: 2, failed: 0, gap: [{ source: "gbot", seq: 7 }], misfiled: 1, stopped: true },
      queue: { flushed: 0, blocked: "queue/items/3.json" },
    }));
    expect(n).toEqual([
      { kind: "error", text: "排单缺号，该来源已暂停：来源 gbot 缺第 7 号" },
      { kind: "notice", text: "1 条排单放错目录，未处理" },
      { kind: "error", text: "离线队列有一条写入未完成，下一轮再试" },
    ]);
    expect(JSON.stringify(n)).not.toContain("queue/");
  });
  it("tickNotices：数据层给了 message 就用它（写失败本轮全停）", () => {
    const n = tickNotices(tick({ orders: { applied: 0, failed: 1, gap: [], misfiled: 0, stopped: true, message: "写表失败或回读不符，本轮已停，未写回执" }, queue: { flushed: 0, message: "队列冲突，已停在这条，下一轮再试" } }));
    expect(n.map((x) => x.text)).toEqual(["写表失败或回读不符，本轮已停，未写回执", "队列冲突，已停在这条，下一轮再试"]);
  });
});
