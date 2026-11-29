// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { DoneDot } from "./done-dot/DoneDot";

function mount(el: React.ReactElement): { container: HTMLElement; unmount(): void } {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(el);
  });
  return {
    container,
    unmount() {
      act(() => root.unmount());
      container.remove();
    },
  };
}

describe("DoneDot", () => {
  it("点击回调", () => {
    let n = 0;
    const m = mount(createElement(DoneDot, { pressed: false, onClick: () => (n += 1) }));
    const btn = m.container.querySelector(".bcm2-dot") as HTMLButtonElement;
    act(() => {
      btn.click();
    });
    expect(n).toBe(1);
    m.unmount();
  });

  it("disabled 与 aria-pressed", () => {
    const m = mount(createElement(DoneDot, { pressed: true, disabled: true, title: "正式数据只读，请到设置页切到沙盒", onClick: () => {} }));
    const btn = m.container.querySelector(".bcm2-dot") as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(btn.getAttribute("aria-label")).toBe("完成");
    m.unmount();
  });
});
