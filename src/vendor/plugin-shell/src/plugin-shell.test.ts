// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createElement } from "react";
import {
  chooseViewMount,
  decidePluginLoad,
  mountReact,
  paneErrorText,
  showPaneError,
} from "./mount";
import { createShellPlugin } from "./shell";

function makeContainer(children: number): HTMLElement {
  const el = document.createElement("div");
  for (let i = 0; i < children; i += 1) el.appendChild(document.createElement("div"));
  return el;
}

describe("chooseViewMount", () => {
  it("取第二个子节点", () => {
    const container = makeContainer(2);
    expect(chooseViewMount(container, null)).toBe(container.children[1]);
  });
  it("回退 contentEl", () => {
    const container = makeContainer(1);
    const content = document.createElement("div");
    expect(chooseViewMount(container, content)).toBe(content);
  });
  it("回退 containerEl", () => {
    const container = makeContainer(0);
    expect(chooseViewMount(container, null)).toBe(container);
  });
});

describe("paneErrorText", () => {
  it("Error", () => expect(paneErrorText(new Error("boom"))).toBe("boom"));
  it("字符串", () => expect(paneErrorText("bad")).toBe("bad"));
  it("其它", () => expect(paneErrorText(42)).toBe("未知错误"));
});

describe("decidePluginLoad", () => {
  it("null 拒绝", () => expect(decidePluginLoad(null).load).toBe(false));
  it("非空加载", () => expect(decidePluginLoad("/v").load).toBe(true));
});

describe("showPaneError", () => {
  it("写入标题与消息", () => {
    const el = document.createElement("div");
    showPaneError(el, new Error("x"), { title: "T" });
    expect(el.querySelector("h2")?.textContent).toBe("T");
    expect(el.querySelector("p")?.textContent).toBe("x");
  });
});

describe("mountReact", () => {
  it("渲染与卸载", () => {
    const host = document.createElement("div");
    let handle: { unmount(): void };
    act(() => {
      handle = mountReact(host, createElement("span", null, "hi"));
    });
    expect(host.textContent).toContain("hi");
    act(() => handle.unmount());
    expect(host.textContent).toBe("");
  });
  it("子组件抛错显示错误面板", () => {
    const host = document.createElement("div");
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    function Bad(): never {
      throw new Error("kaboom");
    }
    act(() => {
      mountReact(host, createElement(Bad));
    });
    expect(host.querySelector(".ps-pane-error")?.textContent).toContain("kaboom");
    spy.mockRestore();
  });
});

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

describe("createShellPlugin", () => {
  const options = {
    viewType: "demo-view",
    displayText: "Demo",
    render: () => ({ unmount() {} }),
  };

  it("vaultPath null 不注册视图", async () => {
    const api = makeApi();
    const app = { vault: { adapter: { getBasePath: () => null } }, workspace: {} };
    const Ctor = createShellPlugin(api, options) as any;
    const plugin = new Ctor(app);
    await plugin.onload();
    expect(plugin.registerView).not.toHaveBeenCalled();
  });

  it("有效路径注册视图", async () => {
    const api = makeApi();
    const app = { vault: { adapter: { getBasePath: () => "/v" } }, workspace: {} };
    const Ctor = createShellPlugin(api, options) as any;
    const plugin = new Ctor(app);
    await plugin.onload();
    expect(plugin.registerView).toHaveBeenCalled();
  });

  it("注入 decideLoad 生效", async () => {
    const api = makeApi();
    const app = { vault: { adapter: { getBasePath: () => "/v" } }, workspace: {} };
    const Ctor = createShellPlugin(api, {
      ...options,
      decideLoad: () => ({ load: false, notice: "blocked" }),
    }) as any;
    const plugin = new Ctor(app);
    await plugin.onload();
    expect(plugin.registerView).not.toHaveBeenCalled();
  });

  it("已有 leaf 时 revealLeaf", async () => {
    const api = makeApi();
    const leaf = { id: 1 };
    const workspace = {
      getLeavesOfType: vi.fn(() => [leaf]),
      revealLeaf: vi.fn(async () => {}),
      getLeaf: vi.fn(),
    };
    const app = { vault: { adapter: { getBasePath: () => "/v" } }, workspace };
    const Ctor = createShellPlugin(api, options) as any;
    const plugin = new Ctor(app);
    await plugin.activateView();
    expect(workspace.revealLeaf).toHaveBeenCalledWith(leaf);
    expect(workspace.getLeaf).not.toHaveBeenCalled();
  });
});
