// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect, vi } from "vitest";
import { createElement, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { AppShell } from "./AppShell";
import { createFakeStore, createFakeClock } from "../views/shared/testing";
import { writeControlProps, READONLY_WRITE_TITLE } from "../views/shared/services";
import { createRegistry } from "./registry";
import type { SourceState } from "../modules/store/contract";

function src(kind: "official-ro" | "sandbox"): SourceState {
  return { kind, root: "", writable: kind === "sandbox", sandboxExists: kind === "sandbox" };
}

function mount(node: ReturnType<typeof createElement>): { el: HTMLElement; root: ReturnType<typeof createRoot> } {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => root.render(node));
  return { el, root };
}

describe("shell-dom", () => {
  it("根与标题与时区", () => {
    const store = createFakeStore({ source: src("official-ro") });
    const clock = createFakeClock({ tz: "America/Sao_Paulo" });
    const { el, root } = mount(createElement(AppShell, { store, clock }));
    const r = el.querySelector(".bcm2-root") as HTMLElement;
    expect(r.dataset.source).toBe("official-ro");
    expect(el.querySelector(".bcm2-title")?.textContent).toBe("BigCaseManager3");
    expect(el.querySelector(".bcm2-tz")?.textContent).toBe("巴西时间");
    act(() => root.unmount());
  });
  it("Paris 只显示 IANA", () => {
    const store = createFakeStore({ source: src("official-ro") });
    const clock = createFakeClock({ tz: "Europe/Paris" });
    const { el, root } = mount(createElement(AppShell, { store, clock }));
    expect(el.querySelector(".bcm2-tz")?.textContent).toBe("Europe/Paris");
    act(() => root.unmount());
  });
  it("tab 与徽标", () => {
    const store = createFakeStore({ source: src("sandbox") });
    const clock = createFakeClock({ tz: "Asia/Shanghai" });
    const { el, root } = mount(createElement(AppShell, { store, clock }));
    const tabs = [...el.querySelectorAll(".bcm2-tab")].map((t) => (t as HTMLElement).dataset.view);
    expect(tabs).toContain("flow");
    expect(tabs).toContain("trash");
    expect(el.querySelector(".bcm2-source")?.textContent).toBe("沙盒");
    act(() => root.unmount());
  });
  it("reload 调用", async () => {
    let n = 0;
    const store = createFakeStore({
      source: src("official-ro"),
      reload: async () => {
        n += 1;
        return { ok: true, value: { revision: 1 } };
      },
    });
    const clock = createFakeClock({ tz: "Asia/Shanghai" });
    const { el, root } = mount(createElement(AppShell, { store, clock }));
    const btn = el.querySelector(".bcm2-reload") as HTMLButtonElement;
    await act(async () => {
      btn.click();
    });
    expect(n).toBe(1);
    act(() => root.unmount());
  });
  it("main 是滚动容器", () => {
    const store = createFakeStore({ source: src("official-ro") });
    const clock = createFakeClock({ tz: "Asia/Shanghai" });
    const { el, root } = mount(createElement(AppShell, { store, clock }));
    const main = el.querySelector("main.bcm2-view") as HTMLElement;
    expect(main).toBeTruthy();
    expect(main.parentElement?.classList.contains("bcm2-root")).toBe(true);
    act(() => root.unmount());
  });
  it("错误边界", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const store = createFakeStore({ source: src("official-ro") });
    const clock = createFakeClock({ tz: "Asia/Shanghai" });
    const registry = createRegistry();
    registry.registerView({
      id: "flow",
      title: "未完事项",
      slot: "tab",
      order: 10,
      render: () => {
        throw new Error("boom");
      },
    });
    const { el, root } = mount(createElement(AppShell, { store, clock, registry }));
    expect(el.querySelector(".bcm2-root")).toBeTruthy();
    const panel = el.querySelector("section.bcm2-error-panel");
    expect(panel).toBeTruthy();
    expect(panel?.querySelector(".bcm2-error-text")?.textContent).toContain("boom");
    expect(panel?.querySelector(".bcm2-error-retry")).toBeTruthy();
    spy.mockRestore();
    act(() => root.unmount());
  });
  it("writeControlProps", () => {
    const p = writeControlProps(false);
    expect(p.disabled).toBe(true);
    expect(p.title).toBe(READONLY_WRITE_TITLE);
    expect(writeControlProps(true).disabled).toBe(false);
  });
  it("StrictMode 下 reload 失败只提示一次", async () => {
    const store = createFakeStore({
      source: src("official-ro"),
      reload: async () => ({ ok: false, error: { code: "io_failed" } }),
    });
    const clock = createFakeClock({ tz: "Asia/Shanghai" });
    const { el, root } = mount(createElement(StrictMode, null, createElement(AppShell, { store, clock })));
    const btn = el.querySelector(".bcm2-reload") as HTMLButtonElement;
    await act(async () => {
      btn.click();
    });
    expect(el.querySelectorAll(".bcm2-notice").length).toBe(1);
    act(() => root.unmount());
  });
});
