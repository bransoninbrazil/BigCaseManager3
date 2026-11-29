// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { renderBcm2Settings } from "./settings/SettingsTab";
import { createFakeStore } from "../views/shared/testing";
import { errorText } from "./errors/codes-zh";
import type { SourceState } from "../modules/store/contract";

function src(kind: "official-ro" | "sandbox", sandboxExists: boolean): SourceState {
  return { kind, root: "", writable: kind === "sandbox", sandboxExists };
}

async function flush(times = 12): Promise<void> {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

describe("settings", () => {
  it("3.1.1 只提供正式数据可写模式", () => {
    const el = document.createElement("div");
    const store = createFakeStore({ source: src("official-ro", false) });
    renderBcm2Settings(el, store, { errorText });
    const inputs = el.querySelectorAll("input[type=radio]");
    expect(inputs.length).toBe(1);
    expect(Array.from(inputs, (i) => (i as HTMLInputElement).value)).toEqual(["official-rw"]);
    expect(Array.from(el.querySelectorAll("label"), (l) => l.textContent)).toEqual(["正式数据（可写）"]);
    expect((inputs[0] as HTMLInputElement).name).toBe("bcm2-source");
    expect(el.textContent?.includes("草稿")).toBe(false);
  });
  it("没有沙盒入口或创建按钮", () => {
    const el = document.createElement("div");
    const store = createFakeStore({ source: src("official-ro", false) });
    renderBcm2Settings(el, store, { errorText });
    expect(el.querySelector("input[value=sandbox]")).toBeNull();
    expect(el.querySelector(".bcm2-sandbox-create")).toBeNull();
    expect(el.querySelector('[data-kind="sandbox-rebuild"]')).toBeNull();
  });
  it("setSource 失败显示中文", async () => {
    const el = document.createElement("div");
    const store = createFakeStore({
      source: src("official-ro", true),
      setSource: async () => ({ ok: false, error: { code: "not_writer" } }),
    });
    renderBcm2Settings(el, store, { errorText });
    const writable = el.querySelector("input[type=radio][value=official-rw]") as HTMLInputElement;
    writable.dispatchEvent(new Event("change"));
    await flush();
    const msg = el.querySelector(".bcm2-settings-msg") as HTMLElement;
    expect(msg.textContent).toBe(errorText({ code: "not_writer" }));
  });
});
