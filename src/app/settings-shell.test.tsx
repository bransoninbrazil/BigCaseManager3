// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect } from "vitest";
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { AppShell } from "./AppShell";
import { createFakeStore, createFakeClock, emptyOptions } from "../views/shared/testing";
import { createRegistry } from "./registry";
import { flowView } from "../views/flow/register";
import type { SourceState } from "../modules/store/contract";

function src(kind: "official-ro" | "sandbox"): SourceState {
  return { kind, root: "", writable: kind === "sandbox", sandboxExists: kind === "sandbox" };
}

function flush(): Promise<void> {
  return new Promise((r) => setTimeout(r, 0));
}

function mount(): { host: HTMLElement; unmount(): void } {
  const store = createFakeStore({
    source: src("sandbox"),
    queryCatalog: () => ({ view: "catalog", rows: [], options: emptyOptions(), revision: 0 }),
  });
  const clock = createFakeClock({ tz: "America/Sao_Paulo" });
  const registry = createRegistry();
  registry.registerView(flowView);
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(createElement(AppShell, { store, clock, registry }));
  });
  return {
    host,
    unmount() {
      act(() => {
        root.unmount();
      });
      host.remove();
    },
  };
}

describe("settings shell", () => {
  it("工具条设置钮进入设置视图", async () => {
    const m = mount();
    await act(async () => {
      await flush();
    });
    const btn = m.host.querySelector('button.bcm2-settings-btn[data-role="settings"]') as HTMLButtonElement | null;
    expect(btn).not.toBeNull();
    expect(btn?.textContent).toBe("设置");
    await act(async () => {
      btn?.click();
      await flush();
    });
    expect(m.host.querySelector('button[data-role="back"]')?.textContent).toBe("返回");
    expect(m.host.querySelector("nav.bcm2-settings-tabs")).not.toBeNull();
    expect(m.host.querySelector('.bcm2-tabs [data-view="settings"]')).toBeNull();
    const tabs = Array.from(m.host.querySelectorAll("nav.bcm2-settings-tabs [role='tab'][data-tab]"));
    expect(tabs.map((t) => t.getAttribute("data-tab"))).toEqual(["general", "folders", "people", "check"]);
    expect(tabs[0]?.textContent).toContain("常规");
    expect((tabs[0] as HTMLButtonElement | undefined)?.disabled).toBe(false);
    const folders = tabs[1] as HTMLButtonElement | undefined;
    const people = tabs[2] as HTMLButtonElement | undefined;
    const check = tabs[3] as HTMLButtonElement | undefined;
    expect(folders?.disabled).toBe(false);
    expect(folders?.textContent).toContain("目录");
    expect(folders?.querySelector("span.bcm2-later")).toBeNull();
    expect(people?.disabled).toBe(false);
    expect(people?.textContent).toContain("人员");
    expect(people?.querySelector("span.bcm2-later")).toBeNull();
    // 0.0.8：「数据检查」启用
    expect(check?.disabled).toBe(false);
    expect(check?.textContent).toContain("数据检查");
    expect(check?.querySelector("span.bcm2-later")).toBeNull();
    const panel = m.host.querySelector('section.bcm2-settings-panel[data-tab="general"]');
    expect(panel?.querySelector(".bcm2-settings")).not.toBeNull();
    await act(async () => {
      folders?.click();
      await flush();
    });
    const folderPanel = m.host.querySelector('section.bcm2-settings-panel[data-tab="folders"]');
    expect(folderPanel).not.toBeNull();
    expect(folderPanel?.querySelector("div.bcm2-folders")).not.toBeNull();
    m.unmount();
  });

  it("返回后回到 flow", async () => {
    const m = mount();
    await act(async () => {
      await flush();
    });
    const btn = m.host.querySelector('button.bcm2-settings-btn[data-role="settings"]') as HTMLButtonElement | null;
    await act(async () => {
      btn?.click();
      await flush();
    });
    await act(async () => {
      (m.host.querySelector('button[data-role="back"]') as HTMLButtonElement | null)?.click();
      await flush();
    });
    expect(m.host.querySelector(".bcm2-flow")).not.toBeNull();
    expect(m.host.querySelector("nav.bcm2-settings-tabs")).toBeNull();
    m.unmount();
  });
});
