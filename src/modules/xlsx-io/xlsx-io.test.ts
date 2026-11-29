import { builtInTemplate } from "./impl/template";
import { describe, expect, it } from "vitest";
import { COLS_17, detectTemplate, mapColumns, parseImportInstant, readXlsx, readXlsxSheets, writeXlsx } from "./contract";

describe("xlsx-io 17/16 列与自写 zip", () => {
  it("writeXlsx / readXlsx 往返，优先读「事项」表", async () => {
    const bytes = writeXlsx([
      { name: "填写说明", rows: [["说明"]] },
      { name: "事项", rows: [[...COLS_17], ["未完事项", "工作", "乙公司", "", "简称甲", "干活", "2026-01-12", "每周", "2026-01-12 00:00", "未开始", "", "负责人甲", "", "", "", "否", ""]] },
    ]);
    const sheets = await readXlsxSheets(bytes);
    expect(sheets.map((s) => s.name)).toEqual(["填写说明", "事项"]);
    const grid = await readXlsx(bytes);
    expect(grid[0]?.[0]).toBe("任务属性");
    expect(grid[1]?.[5]).toBe("干活");
    expect(grid[1]?.[8]).toBe("2026-01-12 00:00");
  });

  it("表头别名与旧 16 列识别", () => {
    expect(detectTemplate(["一级", "简称", "具体工作"])).toBe("v17");
    expect(detectTemplate(["一级目录", "事项", "目标完成时间"])).toBe("v16");
    expect(detectTemplate(["事项"])).toBe("invalid");
    const mapped = mapColumns(["一级", "简称", "目标完成时间"]);
    expect(mapped?.index["一级目录"]).toBe(0);
    expect(mapped?.index["事项目标完成时间"]).toBe(2);
  });

  it("新用户的模板只含 17 列表头和独立填写说明", async () => {
    const bytes = builtInTemplate();
    const sheets = await readXlsxSheets(bytes);
    expect(sheets.some((s) => s.name === "事项")).toBe(true);
    const items = sheets.find((s) => s.name === "事项")!;
    expect(items.rows).toEqual([[...COLS_17]]);
    expect(sheets.some(s => s.name === "填写说明")).toBe(true);
  });

  it("日期与 00:00：整数序列仅日期，带时刻保留午夜", () => {
    expect(parseImportInstant("2026-01-12", true)).toEqual({ date: "2026-01-12", time: null });
    expect(parseImportInstant("2026/1/12 00:00", true)).toEqual({ date: "2026-01-12", time: "00:00" });
    const dateOnly = parseImportInstant("46034", true); // 2026-01-12 整数
    expect(dateOnly?.date).toBe("2026-01-12");
    expect(dateOnly?.time).toBeNull();
    const midnight = parseImportInstant("46034.0", true);
    // 46034.0 视作整数 → 仅日期
    expect(midnight?.time).toBeNull();
    const withFrac = parseImportInstant("46034.000001", true);
    expect(withFrac?.date).toBe("2026-01-12");
    expect(withFrac?.time).toBe("00:00");
  });
});
