// a-002-18 schema：Item.doneAt = 磁盘列「完成时间」原值（只读解析，磁盘格式不变）。
import { describe, expect, it } from "vitest";
import { parseItem } from "./contract";
import { RECORDS } from "../../../tests/fixtures/bc";

const item = (id: string) => { const r = parseItem(RECORDS.find((x) => x.record_id === id)!); if (!r.ok || !("recordId" in r.value)) throw new Error(id); return r.value; };

describe("a-002-18 Item.doneAt", () => {
  it("完成的记录带完成时间原值", () => { expect(item("recI5").doneAt).toBe("2026-01-02T09:00:00.000+08:00"); });
  it("未完成 → null", () => { expect(item("recI1").doneAt).toBeNull(); });
  it("非字符串 → null", () => {
    const r = parseItem({ ...RECORDS.find((x) => x.record_id === "recI5")!, 完成时间: 12345 });
    expect(r.ok && "recordId" in r.value && r.value.doneAt).toBeNull();
  });
});
