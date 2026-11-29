// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createElement, type ComponentType, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, click, flush, q, show } from "./dom-test";
import { createFakeClock, createFakeStore, renderWithServices } from "./testing";
import { LAZY_LOADING_TEXT, LazyView, type LazyViewProps } from "./LazyView";

afterEach(cleanup);
type P = { label: string };
const Inner = (p: P): ReactElement => createElement("span", { className: "inner" }, p.label);
const Lazy = LazyView as (p: LazyViewProps<P>) => ReactElement;

function mount(load: () => Promise<ComponentType<P>>, go = vi.fn()) {
  const el = createElement(Lazy, { load, props: { label: "甲" }, errorText: "没能加载" });
  return { h: show(renderWithServices(createFakeStore(), createFakeClock(), el, { go })), go };
}

describe("LazyView", () => {
  it("加载中显示短提示，读到后渲染组件并透传 props", async () => {
    let done!: (c: ComponentType<P>) => void;
    const m = mount(() => new Promise((r) => { done = r; }));
    const p = q(m.h, '.bcm2-lazy[data-state="loading"]');
    expect(p.textContent).toBe(LAZY_LOADING_TEXT);
    expect(p.getAttribute("role")).toBe("status");
    done(Inner);
    await flush();
    expect(q(m.h, "span.inner").textContent).toBe("甲");
    expect(m.h.querySelector(".bcm2-lazy")).toBeNull();
  });
  it("失败：data-kind=error 说明；「重试」再读一次并成功", async () => {
    let n = 0;
    const m = mount(async () => {
      n += 1;
      if (n === 1) throw new Error("io");
      return Inner;
    });
    await flush();
    const msg = q(m.h, '.bcm2-lazy[data-state="error"] .bcm2-lazy-msg');
    expect(msg.getAttribute("data-kind")).toBe("error");
    expect(msg.textContent).toBe("没能加载");
    click(q(m.h, 'button[data-role="retry"]'));
    await flush();
    expect(n).toBe(2);
    expect(q(m.h, "span.inner").textContent).toBe("甲");
  });
  it("失败时「回到列表」回到未完事项", async () => {
    const m = mount(() => Promise.reject(new Error("io")));
    await flush();
    click(q(m.h, 'button[data-role="to-list"]'));
    expect(m.go).toHaveBeenCalledWith({ view: "flow" });
  });
});
