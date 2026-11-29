// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import type { ApplyResult, FlowResult } from "../../modules/store/contract";
import { createFakeStoreBag, createFakeClock, renderWithServices, itemRow, caseRow, flowGroup, emptyOptions } from "../shared/testing";
import { FlowView } from "./FlowView";

const WRITABLE = { kind: "sandbox", root: "", writable: true, sandboxExists: true } as const;

function result(): FlowResult {
  const rows = [
    itemRow({ recordId: "r1", short: "甲", work: "甲公司事项", rhythm: "每周", due: "2026-01-05T00:00:00Z", status: "未开始", owners: ["张三样例"], kind: "临时追加", primary: "work", colorKey: "work", caseId: "c1", caseName: "甲公司事项" }),
  ];
  return {
    view: "flow",
    rows,
    groups: [
      flowGroup({
        primary: "work",
        secondary: "乙公司",
        colorKey: "work",
        case: caseRow({ caseId: "c1", name: "甲公司事项", primary: "work", secondary: "乙公司" }),
        rows,
      }),
    ],
    counts: {
      visible: 1,
      status: { open: 1, done: 0, all: 1 },
      who: { mine: 1, others: 0, all: 1 },
      botsHidden: 0,
    },
    options: emptyOptions({ primaries: ["work", "unknown"], primaryColors: { work: "work", unknown: "unknown" }, priorityColorKey: "c1" }),
    revision: 0,
  };
}

/** 同一结果，但唯一一行已完成：点圆点发 item.uncomplete。 */
function doneResult(): FlowResult {
  const r = result();
  const rows = r.rows.map((x) => ({ ...x, status: "完成" as const }));
  return { ...r, rows, groups: r.groups.map((g) => ({ ...g, rows })) };
}

function mount(store: ReturnType<typeof createFakeStoreBag>["store"]): { container: HTMLElement; unmount(): void } {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(renderWithServices(store, createFakeClock(), createElement(FlowView)));
  });
  return {
    container,
    unmount() {
      act(() => root.unmount());
      container.remove();
      const layer = document.querySelector(".bcm2-layer");
      if (layer && layer.isConnected) layer.remove();
    },
  };
}

describe("FlowView DOM", () => {
  it("结构与颜色属性", () => {
    const bag = createFakeStoreBag({ queryFlow: () => result() });
    const m = mount(bag.store);
    const group = m.container.querySelector("section.bcm2-group") as HTMLElement;
    expect(group.getAttribute("data-case-id")).toBe("c1");
    expect(group.style.getPropertyValue("--bcm2-c")).toBe("var(--bcm2-color-work)");
    expect(group.getAttribute("data-color")).toBe("work");
    const row = m.container.querySelector("article.bcm2-row") as HTMLElement;
    expect(row.getAttribute("data-kind")).toBe("temp");
    expect(row.getAttribute("aria-expanded")).toBe("false");
    expect(row.querySelector("i.bcm2-bar")).toBeNull();
    expect(row.style.getPropertyValue("--bcm2-c")).toBe("var(--bcm2-color-work)");
    const allChip = m.container.querySelector('.bcm2-chips[data-role="primary"] button[data-value=""]') as HTMLElement;
    expect(allChip.style.getPropertyValue("--bcm2-c")).toBe("");
    expect(allChip.getAttribute("data-color")).toBeNull();
    const unknownChip = m.container.querySelector('.bcm2-chips[data-role="primary"] button[data-value="unknown"]') as HTMLElement;
    expect(unknownChip.style.getPropertyValue("--bcm2-c")).toBe("");
    expect(unknownChip.getAttribute("data-color")).toBeNull();
    const aim = m.container.querySelector('.bcm2-chips[data-role="primary"] button[data-value="priority"]') as HTMLElement;
    expect(aim.style.getPropertyValue("--bcm2-c")).toBe("var(--bcm2-color-c1)");
    expect(aim.getAttribute("data-color")).toBe("c1");
    m.unmount();
  });

  it("restore pick 在 row-wrap 内、不进 layer，且行 aria-expanded 为 true", async () => {
    const bag = createFakeStoreBag({
      source: WRITABLE,
      queryFlow: () => doneResult(),
      applyOp: async (op) =>
        op.kind === "item.uncomplete"
          ? { ok: false, error: { code: "need_restore_status", field: "status", choices: ["未开始", "进行中", "延期"] } }
          : ({ ok: true, revision: 1, changed: [] } as ApplyResult),
    });
    const m = mount(bag.store);
    const dot = m.container.querySelector(".bcm2-dot") as HTMLButtonElement;
    await act(async () => {
      dot.click();
    });
    const pick = m.container.querySelector(".bcm2-restore-pick") as HTMLElement;
    expect(pick.getAttribute("role")).toBe("dialog");
    const btns = pick.querySelectorAll("button[data-value]");
    expect(btns.length).toBe(3);
    expect(btns[0]?.getAttribute("data-value")).toBe("未开始");
    expect(pick.closest(".bcm2-row-wrap")).not.toBeNull();
    expect(pick.closest(".bcm2-layer")).toBeNull();
    const row = m.container.querySelector("article.bcm2-row") as HTMLElement;
    expect(row.getAttribute("aria-expanded")).toBe("true");
    m.unmount();
  });

  it("无大事项组头标题为未挂大事项", () => {
    const rows = [itemRow({ recordId: "r9", short: "丙", work: "乙公司", status: "未开始", primary: "work", colorKey: "work" })];
    const res: FlowResult = {
      view: "flow",
      rows,
      groups: [flowGroup({ primary: "work", secondary: "乙公司", colorKey: "work", case: null, rows })],
      counts: { visible: 1, status: { open: 1, done: 0, all: 1 }, who: { mine: 0, others: 0, all: 1 }, botsHidden: 0 },
      options: emptyOptions({ primaries: ["work"], primaryColors: { work: "work" } }),
      revision: 0,
    };
    const bag = createFakeStoreBag({ queryFlow: () => res });
    const m = mount(bag.store);
    const name = m.container.querySelector(".bcm2-group-name");
    expect(name?.textContent).toBe("未挂大事项");
    expect(m.container.querySelector(".bcm2-group-head .bcm2-actions")).toBeNull();
    m.unmount();
  });

  it("FlowView 源码不含 .filter(", () => {
    const src = readFileSync(join(process.cwd(), "src/views/flow/FlowView.tsx"), "utf8");
    expect(src.includes(".filter(")).toBe(false);
  });
});
