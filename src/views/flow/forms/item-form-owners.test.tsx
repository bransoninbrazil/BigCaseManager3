// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import type { ApplyResult, Op } from "../../../modules/store/contract";
import { createFakeStoreBag, createFakeClock, itemRow, emptyOptions, renderWithServices } from "../../shared/testing";
import { ItemForm } from "./ItemForm";

function flush(): Promise<void> {
  return new Promise((r) => setTimeout(r, 0));
}

describe("item form owners", () => {
  it("只改 owners 顺序不发 patch", async () => {
    const row = itemRow({ recordId: "r1", work: "甲公司事项", short: "甲", owners: ["张三样例", "李四样例"] });
    const ops: Op[] = [];
    const bag = createFakeStoreBag({ source: { kind: "sandbox", root: "", writable: true, sandboxExists: true } });
    bag.store.apply = async (op: Op): Promise<ApplyResult> => {
      ops.push(op);
      return { ok: true, revision: 2, changed: [] };
    };
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    root.render(
      renderWithServices(
        bag.store,
        createFakeClock(),
        createElement(ItemForm, {
          mode: "edit",
          row,
          options: emptyOptions({ primaries: ["甲"], people: [] }),
          revision: 1,
          store: bag.store,
          clock: createFakeClock(),
          tz: "Asia/Shanghai",
          writable: true,
          errorText: (e) => `E:${e.code}`,
          onClose: () => {},
          onSaved: () => {},
        }),
      ),
    );
    await flush();
    const ownersInput = host.querySelector('div.bcm2-field[data-field="owners"] input') as HTMLInputElement | null;
    expect(ownersInput).not.toBeNull();
    if (ownersInput) {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(ownersInput, "李四样例、张三样例");
      ownersInput.dispatchEvent(new Event("input", { bubbles: true }));
    }
    await flush();
    (host.querySelector('button[data-role="submit"]') as HTMLButtonElement | null)?.click();
    await flush();
    expect(ops.some((o) => o.kind === "item.update")).toBe(false);
    root.unmount();
    host.remove();
  });
});
