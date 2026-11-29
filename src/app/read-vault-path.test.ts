// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createShellPlugin } from "../vendor/plugin-shell";
import { readVaultPath } from "./read-vault-path";

function makeApi() {
  class Plugin {
    app: any;
    constructor(app: any) {
      this.app = app;
    }
    registerView = vi.fn();
    addRibbonIcon = vi.fn();
    addCommand = vi.fn();
    addSettingTab = vi.fn();
  }
  class ItemView {
    containerEl = document.createElement("div");
    contentEl = document.createElement("div");
    constructor(public leaf: any) {}
  }
  class PluginSettingTab {
    constructor(public app: any, public plugin: any) {}
  }
  class Notice {
    constructor(public message: string) {}
  }
  return { Plugin, ItemView, PluginSettingTab, Notice };
}

const options = {
  viewType: "demo-view",
  displayText: "Demo",
  render: () => ({ unmount() {} }),
};

async function registered(app: unknown, inject: boolean): Promise<boolean> {
  const api = makeApi();
  const Ctor = createShellPlugin(api, inject ? { ...options, readVaultPath } : options) as any;
  const plugin = new Ctor(app);
  await plugin.onload();
  return plugin.registerView.mock.calls.length > 0;
}

describe("readVaultPath", () => {
  it("无 getBasePath 时返回非 null", () => {
    expect(readVaultPath({ vault: { adapter: {} } })).toBe("");
    expect(readVaultPath({})).toBe("");
    expect(readVaultPath(null)).toBe("");
  });

  it("无 getBasePath 时注入后注册视图，默认实现不注册", async () => {
    const app = { vault: { adapter: {} }, workspace: {} };
    expect(await registered(app, true)).toBe(true);
    expect(await registered(app, false)).toBe(false);
  });

  it("有 getBasePath 返回字符串", () => {
    expect(readVaultPath({ vault: { adapter: { getBasePath: () => "/v" } } })).toBe("/v");
  });

  it("有 getBasePath 返回 null", () => {
    expect(readVaultPath({ vault: { adapter: { getBasePath: () => null } } })).toBeNull();
  });

  it("有 getBasePath 返回非字符串", () => {
    expect(readVaultPath({ vault: { adapter: { getBasePath: () => 42 } } })).toBeNull();
  });

  it("有 getBasePath 抛错", () => {
    const app = {
      vault: {
        adapter: {
          getBasePath: () => {
            throw new Error("boom");
          },
        },
      },
    };
    expect(readVaultPath(app)).toBeNull();
  });

  it("有 getBasePath 各分支与默认实现一致", async () => {
    const cases: unknown[] = [
      { vault: { adapter: { getBasePath: () => "/v" } }, workspace: {} },
      { vault: { adapter: { getBasePath: () => null } }, workspace: {} },
      { vault: { adapter: { getBasePath: () => 42 } }, workspace: {} },
      {
        vault: {
          adapter: {
            getBasePath: () => {
              throw new Error("boom");
            },
          },
        },
        workspace: {},
      },
    ];
    for (const app of cases) {
      expect(await registered(app, true)).toBe(await registered(app, false));
    }
  });
});
