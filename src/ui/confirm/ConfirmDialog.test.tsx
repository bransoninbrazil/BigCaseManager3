// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect } from "vitest";
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { ConfirmDialog } from "./ConfirmDialog";

type Handlers = {
  onConfirm: () => void;
  onCancel: () => void;
};

function mount(open: boolean, handlers: Handlers): {
  container: HTMLDivElement;
  unmount: () => void;
} {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      createElement(ConfirmDialog, {
        open,
        title: "确认操作",
        body: "甲公司事项",
        confirmLabel: "确定",
        onConfirm: handlers.onConfirm,
        onCancel: handlers.onCancel,
      }),
    );
  });
  return {
    container,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe("ConfirmDialog", () => {
  it("点击取消按钮调用 onCancel 而不调用 onConfirm", () => {
    let confirmCount = 0;
    let cancelCount = 0;
    const { container, unmount } = mount(true, {
      onConfirm: () => {
        confirmCount += 1;
      },
      onCancel: () => {
        cancelCount += 1;
      },
    });
    const cancel = container.querySelector<HTMLButtonElement>(
      '[data-role="cancel"]',
    );
    expect(cancel).not.toBeNull();
    act(() => {
      cancel?.click();
    });
    expect(cancelCount).toBe(1);
    expect(confirmCount).toBe(0);
    unmount();
  });

  it("点击确认按钮调用 onConfirm 而不调用 onCancel", () => {
    let confirmCount = 0;
    let cancelCount = 0;
    const { container, unmount } = mount(true, {
      onConfirm: () => {
        confirmCount += 1;
      },
      onCancel: () => {
        cancelCount += 1;
      },
    });
    const confirm = container.querySelector<HTMLButtonElement>(
      '[data-role="confirm"]',
    );
    expect(confirm).not.toBeNull();
    act(() => {
      confirm?.click();
    });
    expect(confirmCount).toBe(1);
    expect(cancelCount).toBe(0);
    unmount();
  });

  it("按下 Escape 触发取消", () => {
    let confirmCount = 0;
    let cancelCount = 0;
    const { container, unmount } = mount(true, {
      onConfirm: () => {
        confirmCount += 1;
      },
      onCancel: () => {
        cancelCount += 1;
      },
    });
    const dialog = container.querySelector<HTMLDivElement>('[role="dialog"]');
    expect(dialog).not.toBeNull();
    act(() => {
      dialog?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(cancelCount).toBe(1);
    expect(confirmCount).toBe(0);
    unmount();
  });

  it("按下 Enter 触发确认", () => {
    let confirmCount = 0;
    let cancelCount = 0;
    const { container, unmount } = mount(true, {
      onConfirm: () => {
        confirmCount += 1;
      },
      onCancel: () => {
        cancelCount += 1;
      },
    });
    const dialog = container.querySelector<HTMLDivElement>('[role="dialog"]');
    expect(dialog).not.toBeNull();
    act(() => {
      dialog?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    });
    expect(confirmCount).toBe(1);
    expect(cancelCount).toBe(0);
    unmount();
  });

  it("打开时焦点在取消按钮，open=false 时不渲染 dialog", () => {
    const { container, unmount } = mount(true, {
      onConfirm: () => {},
      onCancel: () => {},
    });
    const cancel = container.querySelector<HTMLButtonElement>(
      '[data-role="cancel"]',
    );
    expect(cancel).not.toBeNull();
    expect(document.activeElement).toBe(cancel);
    unmount();

    const closed = mount(false, {
      onConfirm: () => {},
      onCancel: () => {},
    });
    expect(closed.container.querySelector('[role="dialog"]')).toBeNull();
    closed.unmount();
  });
});
