// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { cleanup, click, flush, pick, q, show, type } from "../shared/dom-test";
import { emptyOptions } from "../shared/testing";
import type { CaseRow } from "../../modules/store/contract";
import type { DailyPort, DailyRowVM } from "./daily-port";
import { DailyForm, type DailyFormMode } from "./DailyForm";
afterEach(cleanup);
const c1 = { caseId: "c1", name: "甲公司年审", primary: "工作", secondary: "审计", colorKey: "work", revision: 1 } as unknown as CaseRow;
const c2 = { caseId: "c2", name: "乙公司申报", primary: "个人", secondary: "", colorKey: "personal", revision: 1 } as unknown as CaseRow;
const d1 = { recordId: "d1", name: "收资料", itemNumber: null, caseTitle: "甲公司年审", caseId: "c1", itemId: null, primary: "工作", secondary: "审计", colorKey: "work", owners: ["负责人甲"], helpers: [], ownerIds: ["p1"], helperIds: [], due: "2026-01-09", feedbackAt: null, progress: null, percent: 20, status: "正常开展中", statusRaw: "正常开展中", revision: 1 } as DailyRowVM;

function makePort() {
  return {
    create: vi.fn(() => Promise.resolve({ ok: true as const })),
    update: vi.fn(() => Promise.resolve({ ok: true as const })),
  } as unknown as DailyPort & { create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
}

function mount(mode: DailyFormMode, writable = true) {
  const port = makePort();
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const root = show(
    createElement(DailyForm, {
      mode,
      options: emptyOptions({ primaries: ["工作", "个人"], cases: [c1, c2] }),
      port,
      writable,
      defaultPrimary: null,
      onClose,
      onSaved,
    }),
  );
  return { root, port, onClose, onSaved };
}

describe("DailyForm 选人只一层 label", () => {
  it("负责人/协助人各只有一个 .bcm2-field 与一个 label", () => {
    const { root } = mount({ kind: "new", caseId: null });
    for (const f of ["owners", "helpers"]) {
      expect(root.querySelectorAll(`.bcm2-field[data-field="${f}"]`).length).toBe(1);
      expect(root.querySelectorAll(`.bcm2-field[data-field="${f}"] .bcm2-label`).length).toBe(1);
    }
    expect(root.querySelector(".bcm2-field .bcm2-field")).toBeNull();
  });
});

describe("DailyForm", () => {
  it("new 标题与必填校验", async () => {
    const { root, port } = mount({ kind: "new", caseId: null });
    expect(q(root, "h4").textContent).toContain("新建日常");
    click(q(root, '[data-role="submit"]'));
    await flush();
    expect(port.create).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("请选择大事项");
    expect(document.body.textContent).toContain("请填写小事项");
  });

  it("new 选择大事项带出一级并保存", async () => {
    const { root, port, onSaved } = mount({ kind: "new", caseId: null });
    pick(q(root, '[data-field="caseId"] select') as HTMLSelectElement, "c1");
    await flush();
    expect((q(root, '[data-field="primary"] select') as HTMLSelectElement).value).toBe("工作");
    type(q(root, '[data-field="name"] input') as HTMLInputElement, "收资料");
    click(q(root, '[data-role="submit"]'));
    await flush();
    expect(port.create).toHaveBeenCalledTimes(1);
    expect(port.create).toHaveBeenCalledWith(
      expect.objectContaining({
        caseId: "c1",
        name: "收资料",
        primary: "工作",
        secondary: "审计",
        status: "未启动",
      }),
    );
    expect(onSaved).toHaveBeenCalledWith({ ok: true }, "收资料");
  });

  it("new 预置大事项", async () => {
    const { root } = mount({ kind: "new", caseId: "c2" });
    expect((q(root, '[data-field="caseId"] select') as HTMLSelectElement).value).toBe("c2");
  });

  it("edit 修改完成%与状态并保存", async () => {
    const { root, port } = mount({ kind: "edit", row: d1 });
    expect(q(root, "h4").textContent).toContain("编辑日常");
    type(q(root, '[data-field="percent"] input') as HTMLInputElement, "50");
    pick(q(root, '[data-field="status"] select') as HTMLSelectElement, "延期");
    click(q(root, '[data-role="submit"]'));
    await flush();
    expect(port.update).toHaveBeenCalledWith("d1", { percent: 50, status: "延期" });
  });

  it("edit 未改动直接保存关闭", async () => {
    const { root, port, onClose } = mount({ kind: "edit", row: d1 });
    click(q(root, '[data-role="submit"]'));
    await flush();
    expect(onClose).toHaveBeenCalled();
    expect(port.update).not.toHaveBeenCalled();
  });

  it("edit 完成%越界报错", async () => {
    const { root, port } = mount({ kind: "edit", row: d1 });
    type(q(root, '[data-field="percent"] input') as HTMLInputElement, "120");
    click(q(root, '[data-role="submit"]'));
    await flush();
    expect(document.body.textContent).toContain("完成% 须为 0–100 的整数");
    expect(port.update).not.toHaveBeenCalled();
  });

  it("只读时保存禁用", () => {
    const { root } = mount({ kind: "new", caseId: null }, false);
    expect((q(root, '[data-role="submit"]') as HTMLButtonElement).disabled).toBe(true);
  });
});
