// a-005 nextTime：先把动作时区时刻换到设备时区再比，返回也是设备时刻。不改已发单的测试文件。
import { describe, expect, it } from "vitest";
import type { CalendarResult, CalendarSpec } from "../store/contract";
import { projSnap, query } from "../../../tests/a002/helpers";
import { ROOT } from "../../../tests/fixtures/bc";

const ACT_1730 = {
  v: 330, id: "recR6#0", kind: "daily", cycle: { kind: "every", every: 1, unit: "day" },
  text: "每天 17:30：上海收尾", time: "17:30", start: "2026-01-01", action: "上海收尾",
  owners: ["负责人甲"], helpers: [], tz: "Asia/Shanghai",
};
const ACT_2330 = {
  v: 330, id: "recR6#1", kind: "daily", cycle: { kind: "every", every: 1, unit: "day" },
  text: "每天 23:30：上海夜检", time: "23:30", start: "2026-01-01", action: "上海夜检",
  owners: ["负责人甲"], helpers: [], tz: "Asia/Shanghai",
};

function patchRoutine(files: Record<string, string>, acts: unknown[]): void {
  const p = `${ROOT}/tables/GBOT多维表格-例行管理事项.json`;
  const doc = JSON.parse(files[p]!) as { records: unknown[] };
  doc.records = [{
    record_id: "recR6", 事项: "跨区收尾", 事项说明: "", 一级标签: ["工作"], 二级标签: ["甲公司事项"],
    负责人: [], 协助人: [], 状态: [], 例行规则: acts,
  }];
  files[p] = JSON.stringify(doc);
}

const spec = (o: Partial<CalendarSpec> = {}): CalendarSpec =>
  ({ view: "calendar", who: "all", mode: "month", anchor: "2026-01", selected: "2026-01-05", list: "open", ...o });
const cal = (acts: unknown[]) =>
  query(projSnap((f) => patchRoutine(f, acts)), spec()) as CalendarResult;

describe("a-005 nextTime 先换到设备时区再比", () => {
  it("设备圣保罗 12:00，上海 17:30 已过，不应再显示下一个 17:30；若还有 23:30，下一个是设备 12:30", () => {
    const both = cal([ACT_1730, ACT_2330]);
    expect(both.selected.day).toBe("2026-01-05");
    expect(both.selected.fixed.some((x) => x.actId === "recR6#0" && x.time === "17:30")).toBe(true);
    expect(both.selected.fixed.some((x) => x.actId === "recR6#1" && x.time === "23:30")).toBe(true);
    expect(both.selected.nextTime).not.toBe("17:30");
    expect(both.selected.nextTime).not.toBe("23:30");
    expect(both.selected.nextTime).toBe("12:30");

    const onlyPassed = cal([ACT_1730]);
    expect(onlyPassed.selected.fixed.some((x) => x.actId === "recR6#0" && x.time === "17:30")).toBe(true);
    expect(onlyPassed.selected.nextTime).not.toBe("17:30");
    expect(onlyPassed.selected.nextTime).toBeNull();
  });
});
