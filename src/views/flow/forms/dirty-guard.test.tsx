// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { createFakeStoreBag, createFakeClock, emptyOptions, renderWithServices } from "../../shared/testing";
import { ItemForm } from "./ItemForm";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  if (root) act(() => root?.unmount());
  root = null;
  host?.remove();
  host = null;
});

function mount(node: React.ReactElement): HTMLElement {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(node));
  return host;
}

function writableSource() {
  return { kind: "sandbox" as const, root: "sandbox", writable: true, sandboxExists: true };
}

function setInput(el: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setter?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function pressEsc(el: Element): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
}

describe("放弃确认", () => {
  it("有改动 Esc 先确认", () => {
    const bag = createFakeStoreBag({ source: writableSource() });
    const clock = createFakeClock();
    let closed = false;
    const el = mount(
      renderWithServices(
        bag.store,
        clock,
        <ItemForm
          mode="new"
          options={emptyOptions({ primaries: ["甲公司事项"] })}
          revision={1}
          store={bag.store}
          clock={clock}
          tz="Asia/Shanghai"
          writable
          errorText={(e) => e.code}
          onClose={() => {
            closed = true;
          }}
          onSaved={() => {}}
        />,
      ),
    );
    const work = el.querySelector<HTMLInputElement>('[data-field="work"] input');
    if (work) setInput(work, "样例机器人");
    const form = el.querySelector("section.bcm2-form");
    if (form) pressEsc(form);
    expect(closed).toBe(false);
    const confirm = el.querySelector('.bcm2-confirm[data-kind="discard"]');
    expect(confirm).not.toBeNull();
    expect(confirm?.textContent).toContain("放弃未保存的修改？");
  });

  it("没改动 Esc 直接关", () => {
    const bag = createFakeStoreBag({ source: writableSource() });
    const clock = createFakeClock();
    let closed = false;
    const el = mount(
      renderWithServices(
        bag.store,
        clock,
        <ItemForm
          mode="new"
          options={emptyOptions({ primaries: ["甲公司事项"] })}
          revision={1}
          store={bag.store}
          clock={clock}
          tz="Asia/Shanghai"
          writable
          errorText={(e) => e.code}
          onClose={() => {
            closed = true;
          }}
          onSaved={() => {}}
        />,
      ),
    );
    const form = el.querySelector("section.bcm2-form");
    if (form) pressEsc(form);
    expect(closed).toBe(true);
    expect(el.querySelector('.bcm2-confirm[data-kind="discard"]')).toBeNull();
  });
});

describe("输入法组字（审合补）", () => {
  function mountForm(onClose: () => void, ops: string[]): HTMLElement {
    const bag = createFakeStoreBag({
      source: writableSource(),
      applyOp: async (op) => {
        ops.push(op.kind);
        return { ok: true, revision: 2, changed: [] };
      },
    });
    const clock = createFakeClock();
    return mount(
      renderWithServices(
        bag.store,
        clock,
        <ItemForm
          mode="new"
          options={emptyOptions({ primaries: ["甲公司事项"] })}
          revision={1}
          store={bag.store}
          clock={clock}
          tz="Asia/Shanghai"
          writable
          errorText={(e) => e.code}
          onClose={onClose}
          onSaved={() => {}}
        />,
      ),
    );
  }

  it("组字中 Esc 不关窗、不弹确认；组字结束后 Esc 照常", () => {
    let closed = false;
    const el = mountForm(() => {
      closed = true;
    }, []);
    const work = el.querySelector<HTMLInputElement>('[data-field="work"] input') as HTMLInputElement;
    act(() => {
      work.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, isComposing: true }));
    });
    expect(closed).toBe(false);
    expect(el.querySelector('.bcm2-confirm[data-kind="discard"]')).toBeNull();
    act(() => {
      work.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(closed).toBe(true);
  });

  it("组字中 ⌘Enter（keyCode 229）不提交", async () => {
    const ops: string[] = [];
    const el = mountForm(() => {}, ops);
    const work = el.querySelector<HTMLInputElement>('[data-field="work"] input') as HTMLInputElement;
    await act(async () => {
      work.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", metaKey: true, keyCode: 229, bubbles: true }));
    });
    expect(ops).toEqual([]);
    await act(async () => {
      work.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", metaKey: true, bubbles: true }));
    });
    expect(ops).toEqual(["item.create"]);
  });

  it("＋新建… 输入框组字中 Enter 不新建、Esc 不收起", async () => {
    const ops: string[] = [];
    const el = mountForm(() => {}, ops);
    const trigger = el.querySelector<HTMLButtonElement>('[data-field="secondary"] .bcm2-new-trigger') as HTMLButtonElement;
    act(() => trigger.click());
    const input = el.querySelector<HTMLInputElement>('.bcm2-new[data-kind="secondary"] input') as HTMLInputElement;
    setInput(input, "年度税务");
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, isComposing: true }));
    });
    expect(ops).toEqual([]);
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, isComposing: true }));
    });
    expect(el.querySelector('.bcm2-new[data-kind="secondary"]')).not.toBeNull();
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(ops).toEqual(["catalog.secondary.create"]);
  });
});
