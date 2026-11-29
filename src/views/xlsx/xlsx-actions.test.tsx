// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, createElement, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApplyResult, ImportPreview, ImportPreviewRow, ItemInput, Op, Result, Store } from "../../modules/store/contract";
import { all, cleanup, click, flush, q, show } from "../shared/dom-test";
import { createFakeClock, createFakeStoreBag, renderWithServices } from "../shared/testing";
import { useXlsxActions } from "./useXlsxActions";
import { personText, rowTitle, statusText, summaryText, importItems } from "./xlsx-model";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const INPUT: ItemInput = {
  kind: "未完事项", short: "年审", work: "收资料", caseId: "c1", primary: "工作", secondary: "甲公司",
  owners: ["负责人甲"], helpers: [], due: null, target: null, rhythm: "每周一", status: "未开始", note: "", urgent: false,
};
const NEW: ImportPreviewRow = {
  row: 2, status: "new", short: "年审", work: "收资料", caseName: "甲公司年审",
  owners: [{ raw: "甲", display: "负责人甲", resolved: true }], helpers: [], input: INPUT,
};
const SKIP_EX: ImportPreviewRow = { row: 3, status: "skip", skipReason: "example", short: "【示例】年审" };
const SKIP_ID: ImportPreviewRow = { row: 4, status: "skip", skipReason: "exists_id", name: "已有事项" };
const ERR: ImportPreviewRow = {
  row: 5, status: "error", work: "出报告", error: "负责人未识别",
  owners: [{ raw: "示例财务", display: "示例财务", resolved: false }],
};

function preview(rows: ImportPreviewRow[], p: Partial<ImportPreview> = {}): ImportPreview {
  const added = rows.filter((r) => r.status === "new").length;
  const errors = rows.filter((r) => r.status === "error").length;
  const examples = rows.filter((r) => r.skipReason === "example").length;
  return {
    mode: "v17", empty: false,
    summary: { total: rows.length, added, skipped: rows.filter((r) => r.status === "skip").length, errors, examples },
    rows, canConfirm: errors === 0 && added > 0, ...p,
  };
}

function Harness(): ReactElement {
  const x = useXlsxActions();
  return createElement("div", { className: "h" },
    createElement("button", { className: "dl", onClick: x.download }),
    createElement("button", { className: "ul", onClick: x.openUpload }),
    x.panel,
  );
}

function mount(o: {
  writable?: boolean;
  exportExcel?: Store["exportExcel"];
  excelTemplate?: Store["excelTemplate"];
  previewImport?: (bytes: Uint8Array) => Promise<Result<ImportPreview>>;
  reply?: (op: Op) => ApplyResult;
} = {}) {
  const ops: Op[] = [];
  const bag = createFakeStoreBag({
    source: { kind: o.writable === false ? "official-ro" : "sandbox", root: "", writable: o.writable !== false, sandboxExists: true },
    applyOp: async (op) => { ops.push(op); return o.reply ? o.reply(op) : { ok: true, revision: 2, changed: [], imported: ["n1"] }; },
  });
  const store: Store = {
    ...bag.store,
    ...(o.exportExcel ? { exportExcel: o.exportExcel } : {}),
    ...(o.excelTemplate ? { excelTemplate: o.excelTemplate } : {}),
    ...(o.previewImport ? { previewImport: o.previewImport } : {}),
  };
  const h = show(renderWithServices(store, createFakeClock(), createElement(Harness)));
  return { h, ops };
}

const FILE = { filename: "事项导出-20261116-1530.xlsx", bytes: new Uint8Array([80, 75, 3, 4]) };

function stubUrl(): { saved: string[] } {
  const saved: string[] = [];
  vi.stubGlobal("URL", Object.assign(Object.create(URL), { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }));
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { saved.push(this.download); });
  return { saved };
}

async function pickFile(h: HTMLElement, bytes = new Uint8Array([1, 2, 3])): Promise<void> {
  const input = q(h, "input.bcm2-import-file") as HTMLInputElement;
  const file = new File([bytes], "上传.xlsx");
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await flush();
  await flush();
}

describe("xlsx-model", () => {
  it("状态文案/人名/标题/摘要/确认条目", () => {
    expect(statusText(NEW)).toBe("新增");
    expect(statusText(SKIP_EX)).toBe("跳过（示例）");
    expect(statusText(SKIP_ID)).toBe("跳过（已存在）");
    expect(statusText(ERR)).toBe("错误");
    expect(personText({ raw: "甲", display: "负责人甲", resolved: true })).toBe("甲 → 负责人甲");
    expect(personText({ raw: "负责人甲", display: "负责人甲", resolved: true })).toBe("负责人甲");
    expect(personText({ raw: "示例财务", display: "示例财务", resolved: false })).toBe("示例财务（未识别）");
    expect(rowTitle(NEW)).toBe("年审-收资料");
    expect(rowTitle(SKIP_ID)).toBe("已有事项");
    const p = preview([NEW, SKIP_EX, SKIP_ID]);
    expect(summaryText(p)).toBe("共 3 行 · 新增 1 · 跳过 2 · 错误 0");
    expect(importItems(p)).toEqual([INPUT]);
  });
});

describe("下载", () => {
  it("导出并保存，提示文件名", async () => {
    const { saved } = stubUrl();
    const { h } = mount({ exportExcel: async () => ({ ok: true, value: FILE }) });
    click(q(h, "button.dl"));
    await flush();
    expect(saved).toEqual(["事项导出-20261116-1530.xlsx"]);
    expect(q(h, "p.bcm2-xlsx-msg").textContent).toBe("已下载 事项导出-20261116-1530.xlsx");
    expect(q(h, "p.bcm2-xlsx-msg").getAttribute("data-kind")).toBe("ok");
  });
  it("宿主不能保存 → 请在电脑上操作", async () => {
    vi.stubGlobal("URL", Object.assign(Object.create(URL), { createObjectURL: undefined }));
    const { h } = mount({ exportExcel: async () => ({ ok: true, value: FILE }) });
    click(q(h, "button.dl"));
    await flush();
    expect(q(h, "p.bcm2-xlsx-msg").textContent).toBe("请在电脑上操作");
    expect(q(h, "p.bcm2-xlsx-msg").getAttribute("data-kind")).toBe("error");
  });
  it("只读数据源仍可下载", async () => {
    const { saved } = stubUrl();
    const { h } = mount({ writable: false, exportExcel: async () => ({ ok: true, value: FILE }) });
    click(q(h, "button.dl"));
    await flush();
    expect(saved.length).toBe(1);
  });
});

describe("下载：xlsx 按需块未加载（0.0.8）", () => {
  it("xlsx_unavailable → 错误提示 data-kind=error，不保存", async () => {
    const { saved } = stubUrl();
    const { h } = mount({ exportExcel: async () => ({ ok: false, error: { code: "xlsx_unavailable" } }) });
    click(q(h, "button.dl"));
    await flush();
    expect(saved).toEqual([]);
    expect(q(h, "p.bcm2-xlsx-msg").getAttribute("data-kind")).toBe("error");
    expect(q(h, "p.bcm2-xlsx-msg").textContent).toBe("xlsx_unavailable");
  });
  it("模板也走按需块：xlsx_unavailable → 对话框内错误", async () => {
    const { saved } = stubUrl();
    const { h } = mount({ excelTemplate: async () => ({ ok: false, error: { code: "xlsx_unavailable" } }) });
    click(q(h, "button.ul"));
    click(q(h, "button[data-role=template]"));
    await flush();
    expect(saved).toEqual([]);
    expect(q(h, "p.bcm2-import-error").textContent).toBe("xlsx_unavailable");
  });
});

describe("上传", () => {
  it("预览：行号/状态/原名→飞书名/示例提示；有错误不可确认", async () => {
    const pv = preview([NEW, SKIP_EX, ERR], { exampleHint: "已跳过 1 条示例行" });
    const seen: number[] = [];
    const { h, ops } = mount({ previewImport: async (b) => { seen.push(b.length); return { ok: true, value: pv }; } });
    click(q(h, "button.ul"));
    expect(q(h, ".bcm2-import").getAttribute("data-state")).toBe("pick");
    await pickFile(h);
    expect(seen).toEqual([3]);
    expect(q(h, ".bcm2-import").getAttribute("data-state")).toBe("preview");
    const rows = all(h, "tr.bcm2-import-row");
    expect(rows.map((r) => r.getAttribute("data-status"))).toEqual(["new", "skip", "error"]);
    expect(rows[1]?.getAttribute("data-skip")).toBe("example");
    expect(q(rows[0] as HTMLElement, ".bcm2-import-owners").textContent).toBe("甲 → 负责人甲");
    expect(q(rows[2] as HTMLElement, ".bcm2-import-owners").textContent).toBe("示例财务（未识别）");
    expect(q(rows[2] as HTMLElement, ".bcm2-import-problem").textContent).toBe("负责人未识别");
    expect(q(h, ".bcm2-import-hint").textContent).toBe("已跳过 1 条示例行");
    expect(q(h, ".bcm2-import-summary").textContent).toContain("共 3 行 · 新增 1 · 跳过 1 · 错误 1");
    expect(q(h, ".bcm2-import-blocked")).toBeTruthy();
    const ok = q(h, "button[data-role=confirm]") as HTMLButtonElement;
    expect(ok.disabled).toBe(true);
    click(ok);
    expect(ops.length).toBe(0);
  });
  it("确认：excel.import 原样带 new 行 input，成功关框并提示", async () => {
    const pv = preview([NEW, SKIP_ID]);
    const { h, ops } = mount({ previewImport: async () => ({ ok: true, value: pv }) });
    click(q(h, "button.ul"));
    await pickFile(h);
    const ok = q(h, "button[data-role=confirm]") as HTMLButtonElement;
    expect(ok.textContent).toBe("确认导入 1 条");
    expect(ok.disabled).toBe(false);
    click(ok);
    await flush();
    expect(ops[0]).toMatchObject({ kind: "excel.import", items: [INPUT] });
    expect(h.querySelector(".bcm2-import")).toBeNull();
    expect(q(h, "p.bcm2-xlsx-msg").textContent).toBe("已导入 1 条");
    expect(q(h, "p.bcm2-xlsx-msg").getAttribute("data-kind")).toBe("ok");
  });
  it("确认失败（整批回滚）：留在预览并显示错误，不提示已导入", async () => {
    const pv = preview([NEW]);
    const { h } = mount({
      previewImport: async () => ({ ok: true, value: pv }),
      reply: () => ({ ok: false, error: { code: "import_has_errors" } }),
    });
    click(q(h, "button.ul"));
    await pickFile(h);
    click(q(h, "button[data-role=confirm]"));
    await flush();
    expect(q(h, ".bcm2-import").getAttribute("data-state")).toBe("preview");
    expect(q(h, "p.bcm2-import-error").textContent).not.toBe("");
    expect(h.querySelector("p.bcm2-xlsx-msg")).toBeNull();
  });
  it("文件过大/无效：错误提示，留在选文件", async () => {
    const { h } = mount({ previewImport: async () => ({ ok: false, error: { code: "xlsx_too_large" } }) });
    click(q(h, "button.ul"));
    await pickFile(h);
    expect(q(h, ".bcm2-import").getAttribute("data-state")).toBe("pick");
    expect(q(h, "p.bcm2-import-error").textContent).toBe("xlsx_too_large"); // 测试服务 errorText 原样回码；中文见 codes-zh
  });
  it("只有表头：明确空状态；旧 16 列标记", async () => {
    const pv = preview([], { empty: true, emptyReason: "header_only", canConfirm: false, mode: "v16" });
    const { h } = mount({ previewImport: async () => ({ ok: true, value: pv }) });
    click(q(h, "button.ul"));
    await pickFile(h);
    expect(q(h, "p.bcm2-import-empty").getAttribute("data-reason")).toBe("header_only");
    expect(q(h, "p.bcm2-import-empty").textContent).toBe("文件只有表头，没有数据行");
    expect((q(h, "button[data-role=confirm]") as HTMLButtonElement).disabled).toBe(true);
  });
  it("旧 16 列：摘要旁标出", async () => {
    const pv = preview([NEW], { mode: "v16" });
    const { h } = mount({ previewImport: async () => ({ ok: true, value: pv }) });
    click(q(h, "button.ul"));
    await pickFile(h);
    expect(q(h, "span.bcm2-import-mode[data-mode=v16]").textContent).toBe("旧 16 列模板");
  });
  it("下载模板", async () => {
    const { saved } = stubUrl();
    const { h } = mount({ excelTemplate: async () => ({ ok: true, value: { filename: "BigCaseManager2-上传模板-17列.xlsx", bytes: new Uint8Array([1]) } }) });
    click(q(h, "button.ul"));
    click(q(h, "button[data-role=template]"));
    await flush();
    expect(saved).toEqual(["BigCaseManager2-上传模板-17列.xlsx"]);
  });
  it("只读：确认置灰", async () => {
    const pv = preview([NEW]);
    const { h, ops } = mount({ writable: false, previewImport: async () => ({ ok: true, value: pv }) });
    click(q(h, "button.ul"));
    await pickFile(h);
    expect((q(h, "button[data-role=confirm]") as HTMLButtonElement).disabled).toBe(true);
    expect(ops.length).toBe(0);
  });
});
