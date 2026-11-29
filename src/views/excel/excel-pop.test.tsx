// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, createElement, type ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { all, cleanup, click, flush, q, show, type } from "../shared/dom-test";
import { clampLeft, placePopover, POP_PAD } from "./CellPopover";
import { CellOptions } from "./CellOptions";
import { ExcelPickCell } from "./ExcelPickCell";
import { ExcelDateCell } from "./ExcelDateCell";
afterEach(cleanup);
const inRow = (cell: ReactElement): ReactElement => createElement("table", null, createElement("tbody", null, createElement("tr", null, cell)));
function press(el: Element, init: KeyboardEventInit): void { act(() => { el.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })); }); }
const dbl = (el: Element): void => { act(() => { el.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); }); };

describe("placePopover", () => {
  const root = { top: 0, left: 0, height: 500, scrollTop: 0, scrollLeft: 0 };
  it("放在锚点下方", () => {
    const r = placePopover({ top: 100, bottom: 120, left: 30 }, root, 200);
    expect(r).toEqual({ top: 122, left: 30, maxHeight: 378, flipped: false });
  });
  it("下方空间不足时翻转", () => {
    const r = placePopover({ top: 400, bottom: 420, left: 0 }, root, 200);
    expect(r.flipped).toBe(true);
    expect(r.top).toBe(198);
  });
  it("弹层过高时限制高度", () => {
    const r = placePopover({ top: 200, bottom: 220, left: 0 }, root, 600);
    expect(r.flipped).toBe(false);
    expect(r.top).toBe(222);
    expect(r.maxHeight).toBe(278);
  });
  it("考虑滚动偏移", () => {
    const r = placePopover({ top: 100, bottom: 120, left: 30 }, { ...root, scrollTop: 50 }, 200);
    expect(r.top).toBe(172);
  });
});

describe("placePopover 水平夹取（设计师 0.0.6 实测）", () => {
  const box = (width: number, scrollLeft = 0) => ({ top: 0, left: 0, height: 800, scrollTop: 0, scrollLeft, width });
  it("1440：状态筛选卡 left 1198 宽 260 原溢出约 18px → 收到 1440−260−8", () => {
    const r = placePopover({ top: 40, bottom: 60, left: 1198 }, box(1440), 300, 260);
    expect(r.left).toBe(1172);
    expect(r.left + 260).toBeLessThanOrEqual(1440 - POP_PAD);
  });
  it("1440：负责人弹层 left 1390 → 收回视图内", () => {
    const r = placePopover({ top: 100, bottom: 120, left: 1390 }, box(1440), 300, 240);
    expect(r.left).toBe(1440 - 240 - 8);
  });
  it("390：表格弹层不出屏", () => {
    const r = placePopover({ top: 100, bottom: 120, left: 300 }, box(390), 300, 260);
    expect(r.left).toBe(122);
    expect(r.left).toBeGreaterThanOrEqual(POP_PAD);
  });
  it("390：弹层比根还宽 → 贴左留白", () => {
    expect(placePopover({ top: 100, bottom: 120, left: 300 }, box(390), 300, 400).left).toBe(POP_PAD);
  });
  it("锚点在左边界外（横滚后为负）→ 夹到左留白", () => {
    expect(placePopover({ top: 100, bottom: 120, left: -50 }, box(1440), 300, 260).left).toBe(POP_PAD);
  });
  it("放得下时不动", () => {
    expect(placePopover({ top: 100, bottom: 120, left: 400 }, box(1440), 300, 260).left).toBe(400);
  });
  it("根自身横滚：夹取后加 scrollLeft", () => {
    expect(placePopover({ top: 100, bottom: 120, left: 1198 }, box(1440, 100), 300, 260).left).toBe(1272);
  });
  it("根有偏移：以根左边为 0", () => {
    const r = placePopover({ top: 100, bottom: 120, left: 1250 }, { ...box(1000), left: 300 }, 300, 260);
    expect(r.left).toBe(732);
  });
  it("缺 width（旧调用）不夹取", () => {
    expect(placePopover({ top: 100, bottom: 120, left: 1390 }, { top: 0, left: 0, height: 800, scrollTop: 0, scrollLeft: 0 }, 300, 240).left).toBe(1390);
  });
  it("clampLeft 边界", () => {
    expect(clampLeft(0, 500, 100)).toBe(8);
    expect(clampLeft(392, 500, 100)).toBe(392);
    expect(clampLeft(393, 500, 100)).toBe(392);
  });
});

describe("CellOptions 新建", () => {
  it("回车新建并记录名字", async () => {
    const names: string[] = [];
    show(createElement(CellOptions, {
      options: [],
      selected: [],
      multi: false,
      onPick: () => {},
      newLabel: "新建二级",
      onCreate: async (name: string) => { names.push(name); return null; },
    }));
    const input = (q(document, "input.bcm2-xl-new") as HTMLInputElement);
    type(input, "丙公司");
    press(input, { key: "Enter" });
    await flush();
    expect(names).toEqual(["丙公司"]);
  });
  it("组字中回车不提交", async () => {
    const names: string[] = [];
    show(createElement(CellOptions, {
      options: [],
      selected: [],
      multi: false,
      onPick: () => {},
      newLabel: "新建二级",
      onCreate: async (name: string) => { names.push(name); return null; },
    }));
    const input = (q(document, "input.bcm2-xl-new") as HTMLInputElement);
    type(input, "丙公司");
    press(input, { key: "Enter", isComposing: true });
    await flush();
    expect(names).toEqual([]);
  });
  it("createBlocked 时提示且不新建", async () => {
    const names: string[] = [];
    show(createElement(CellOptions, {
      options: [],
      selected: [],
      multi: false,
      onPick: () => {},
      newLabel: "新建二级",
      createBlocked: "先选二级",
      onCreate: async (name: string) => { names.push(name); return null; },
    }));
    const input = (q(document, "input.bcm2-xl-new") as HTMLInputElement);
    type(input, "丙公司");
    press(input, { key: "Enter" });
    await flush();
    expect(names).toEqual([]);
    expect(q(document, "p.bcm2-xl-pop-msg").textContent).toBe("先选二级");
  });
  it("同名选项直接选中", async () => {
    const picked: string[] = [];
    let created = 0;
    show(createElement(CellOptions, {
      options: [{ value: "c1", label: "甲公司年审" }],
      selected: [],
      multi: false,
      onPick: (v: string) => { picked.push(v); },
      newLabel: "新建二级",
      onCreate: async () => { created += 1; return null; },
    }));
    const input = (q(document, "input.bcm2-xl-new") as HTMLInputElement);
    type(input, "甲公司年审");
    press(input, { key: "Enter" });
    await flush();
    expect(picked).toEqual(["c1"]);
    expect(created).toBe(0);
  });
});

describe("ExcelPickCell", () => {
  it("locked 时双击不打开并显示错误", () => {
    const root = document.createElement("div");
    document.body.appendChild(root);
    let opened = 0;
    show(inRow(createElement(ExcelPickCell, {
      col: "status",
      text: "进行中",
      label: "状态",
      open: false,
      writable: true,
      root,
      error: null,
      locked: "请到大事项修改",
      options: [{ value: "进行中", label: "进行中" }],
      selected: [],
      multi: false,
      onOpen: () => { opened += 1; },
      onClose: () => {},
      onPick: () => {},
    })));
    dbl(q(document, "td"));
    expect(opened).toBe(0);
    expect(q(document, ".bcm2-xl-cell-error").textContent).toBe("请到大事项修改");
  });
  it("打开时弹层在 root 内并可选中", () => {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const picked: string[] = [];
    show(inRow(createElement(ExcelPickCell, {
      col: "status",
      text: "进行中",
      label: "状态",
      open: true,
      writable: true,
      root,
      error: null,
      locked: null,
      options: [{ value: "进行中", label: "进行中" }],
      selected: [],
      multi: false,
      onOpen: () => {},
      onClose: () => {},
      onPick: (v: string) => { picked.push(v); },
    })));
    expect(root.querySelector(".bcm2-xl-pop")).not.toBeNull();
    const btn = all(document, "button.bcm2-xl-option").find((b) => b.closest("[data-value='进行中']") !== null);
    expect(btn).toBeDefined();
    click(btn as Element);
    expect(picked).toEqual(["进行中"]);
  });
  it("只读时双击不打开", () => {
    const root = document.createElement("div");
    document.body.appendChild(root);
    let opened = 0;
    show(inRow(createElement(ExcelPickCell, {
      col: "status",
      text: "进行中",
      label: "状态",
      open: false,
      writable: false,
      root,
      error: null,
      locked: null,
      options: [{ value: "进行中", label: "进行中" }],
      selected: [],
      multi: false,
      onOpen: () => { opened += 1; },
      onClose: () => {},
      onPick: () => {},
    })));
    dbl(q(document, "td"));
    expect(opened).toBe(0);
  });
});

describe("ExcelDateCell", () => {
  it("显示 M月D日 HH:mm", () => {
    show(inRow(createElement(ExcelDateCell, {
      col: "due",
      value: { date: "2026-01-05", time: "08:00" },
      withTime: true,
      open: false,
      writable: true,
      root: null,
      error: null,
      onOpen: () => {},
      onClose: () => {},
      onCommit: () => null,
    })));
    expect(q(document, ".bcm2-xl-text").textContent).toBe("1月5日 08:00");
    expect(document.body.textContent).not.toContain("2026-01-05");
  });
  it("提交校验与清除", () => {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const commits: [string, string][] = [];
    show(inRow(createElement(ExcelDateCell, {
      col: "due",
      value: { date: "2026-01-05", time: "08:00" },
      withTime: true,
      open: true,
      writable: true,
      root,
      error: null,
      onOpen: () => {},
      onClose: () => {},
      onCommit: (date: string, time: string) => {
        commits.push([date, time]);
        return time === "25:00" ? "时间格式不正确。" : null;
      },
    })));
    const timeInput = (q(document, "input.bcm2-xl-time") as HTMLInputElement);
    type(timeInput, "25:00");
    expect(document.querySelector(".bcm2-xl-cell-error")).toBeNull();
    click(q(document, "button.bcm2-xl-date-ok"));
    expect(q(document, ".bcm2-xl-cell-error").textContent).toBe("时间格式不正确。");
    type((q(document, "input.bcm2-xl-time") as HTMLInputElement), "09:15");
    click(q(document, "button.bcm2-xl-date-ok"));
    expect(commits[commits.length - 1]).toEqual(["2026-01-05", "09:15"]);
    click(q(document, "button.bcm2-xl-date-clear"));
    expect(commits[commits.length - 1]).toEqual(["", ""]);
  });
});
