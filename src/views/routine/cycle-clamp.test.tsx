// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { cleanup, click, q, show } from "../shared/dom-test";
import { CyclePopover, clampPopHeight, visibleArea } from "./CyclePopover";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const rect = (top: number, bottom: number): DOMRect => ({ top, bottom, height: bottom - top, left: 0, right: 390, width: 390, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;

describe("周期浮层限高（单 20，390 宽）", () => {
  it("clampPopHeight：向上越过可视区顶 → 底边不动限高；向下越过 → 顶边不动；不越过 → null", () => {
    expect(clampPopHeight({ top: 40, bottom: 460 }, { top: 128, bottom: 836 })).toBe(332);
    expect(clampPopHeight({ top: 600, bottom: 1000 }, { top: 128, bottom: 836 })).toBe(236);
    expect(clampPopHeight({ top: 200, bottom: 600 }, { top: 128, bottom: 836 })).toBeNull();
    expect(clampPopHeight({ top: -50, bottom: 100 }, { top: 128, bottom: 836 })).toBe(0);
  });

  it("visibleArea：让出插件顶栏 .bcm2-head，与视口取交集，各留 8px", () => {
    const root = document.createElement("div");
    root.className = "bcm2-root";
    const head = document.createElement("header");
    head.className = "bcm2-head";
    const el = document.createElement("div");
    root.append(head, el);
    document.body.appendChild(root);
    vi.spyOn(root, "getBoundingClientRect").mockReturnValue(rect(0, 5000));
    vi.spyOn(head, "getBoundingClientRect").mockReturnValue(rect(0, 120));
    expect(visibleArea(el)).toEqual({ top: 128, bottom: window.innerHeight - 8 });
    root.remove();
  });

  it("打开时浮层顶边越过顶栏 → data-clamped + 内联 max-height；关上清掉", () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.classList.contains("bcm2-root")) return rect(0, 844);
      if (this.classList.contains("bcm2-head")) return rect(0, 120);
      if (this.classList.contains("bcm2-cycle-pop")) return rect(40, 460);
      return rect(0, 0);
    });
    const h = show(
      createElement("div", { className: "bcm2-root" }, createElement("header", { className: "bcm2-head" }), createElement(CyclePopover, { rule: { kind: "daily" }, onChange: () => {} })),
    );
    click(q(h, ".bcm2-cycle-btn"));
    const pop = q(h, ".bcm2-cycle-pop");
    expect(pop.getAttribute("data-clamped")).toBe("true");
    expect(pop.style.maxHeight).toBe("332px");
    click(q(h, ".bcm2-cycle-btn"));
    click(q(h, ".bcm2-cycle-btn"));
    expect(q(h, ".bcm2-cycle-pop").style.maxHeight).toBe("332px");
  });

  it("量不到尺寸（未布局）→ 不限高", () => {
    const h = show(createElement(CyclePopover, { rule: { kind: "daily" }, onChange: () => {} }));
    click(q(h, ".bcm2-cycle-btn"));
    expect(q(h, ".bcm2-cycle-pop").getAttribute("data-clamped")).toBeNull();
    expect(q(h, ".bcm2-cycle-pop").style.maxHeight).toBe("");
  });
});
