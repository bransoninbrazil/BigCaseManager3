// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { Op } from "../../../modules/store/contract";
import { createFakeStoreBag, createFakeClock, emptyOptions, caseRow, renderWithServices } from "../../shared/testing";
import { CaseForm } from "./CaseForm";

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

function setInput(el: HTMLInputElement | HTMLSelectElement, value: string): void {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  act(() => {
    setter?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

function click(el: Element): void {
  act(() => {
    (el as HTMLElement).click();
  });
}

describe("CaseForm", () => {
  it("新建大事项提交 case.create 带 expectRevision", async () => {
    const ops: Op[] = [];
    const bag = createFakeStoreBag({
      source: writableSource(),
      applyOp: async (op) => {
        ops.push(op);
        return { ok: true, revision: 5, changed: [] };
      },
    });
    const clock = createFakeClock();
    const options = emptyOptions({ primaries: ["甲公司事项"] });
    const el = mount(
      renderWithServices(
        bag.store,
        clock,
        <CaseForm
          mode="new"
          options={options}
          revision={4}
          store={bag.store}
          writable
          errorText={(e) => e.code}
          onClose={() => {}}
          onSaved={() => {}}
        />,
      ),
    );
    const name = el.querySelector<HTMLInputElement>('[data-field="name"] input');
    if (name) setInput(name, "乙公司");
    const submit = el.querySelector('[data-role="submit"]');
    if (submit) click(submit);
    await act(async () => {});
    const op = ops[0];
    expect(op?.kind).toBe("case.create");
    if (op && op.kind === "case.create") {
      expect(op.input.name).toBe("乙公司");
      expect(op.expectRevision).toBe(4);
    }
  });

  it("新建大事项 input.owners 为所填负责人", async () => {
    const ops: Op[] = [];
    const bag = createFakeStoreBag({
      source: writableSource(),
      applyOp: async (op) => {
        ops.push(op);
        return { ok: true, revision: 5, changed: [] };
      },
    });
    const clock = createFakeClock();
    const options = emptyOptions({ primaries: ["甲公司事项"] });
    const el = mount(
      renderWithServices(
        bag.store,
        clock,
        <CaseForm
          mode="new"
          options={options}
          revision={4}
          store={bag.store}
          writable
          errorText={(e) => e.code}
          onClose={() => {}}
          onSaved={() => {}}
        />,
      ),
    );
    const name = el.querySelector<HTMLInputElement>('[data-field="name"] input');
    if (name) setInput(name, "乙公司");
    const owners = el.querySelector<HTMLInputElement>('[data-field="owners"] input');
    if (owners) setInput(owners, "张三样例、李四样例");
    const submit = el.querySelector('[data-role="submit"]');
    if (submit) click(submit);
    await act(async () => {});
    const op = ops[0];
    expect(op?.kind).toBe("case.create");
    if (op && op.kind === "case.create") {
      expect(op.input.owners).toEqual(["张三样例", "李四样例"]);
    }
  });

  it("编辑只改 owners 时 patch 只有 owners", async () => {
    const ops: Op[] = [];
    const bag = createFakeStoreBag({
      source: writableSource(),
      applyOp: async (op) => {
        ops.push(op);
        return { ok: true, revision: 5, changed: [] };
      },
    });
    const clock = createFakeClock();
    const options = emptyOptions({ primaries: ["甲公司事项"] });
    const row = caseRow({ caseId: "c1", name: "乙公司", primary: "甲公司事项", owners: ["张三样例"] });
    const el = mount(
      renderWithServices(
        bag.store,
        clock,
        <CaseForm
          mode="edit"
          row={row}
          options={options}
          revision={4}
          store={bag.store}
          writable
          errorText={(e) => e.code}
          onClose={() => {}}
          onSaved={() => {}}
        />,
      ),
    );
    const owners = el.querySelector<HTMLInputElement>('[data-field="owners"] input');
    expect(owners?.value).toBe("张三样例");
    if (owners) setInput(owners, "张三样例、李四样例");
    const submit = el.querySelector('[data-role="submit"]');
    if (submit) click(submit);
    await act(async () => {});
    const op = ops[0];
    expect(op?.kind).toBe("case.update");
    if (op && op.kind === "case.update") {
      expect(op.patch).toEqual({ owners: ["张三样例", "李四样例"] });
    }
  });

  it("编辑 owners 集合相同顺序不同：不发 apply 直接关窗", async () => {
    const ops: Op[] = [];
    let closed = 0;
    const bag = createFakeStoreBag({
      source: writableSource(),
      applyOp: async (op) => {
        ops.push(op);
        return { ok: true, revision: 5, changed: [] };
      },
    });
    const clock = createFakeClock();
    const options = emptyOptions({ primaries: ["甲公司事项"] });
    const row = caseRow({ caseId: "c1", name: "乙公司", primary: "甲公司事项", owners: ["张三样例", "李四样例"] });
    const el = mount(
      renderWithServices(
        bag.store,
        clock,
        <CaseForm
          mode="edit"
          row={row}
          options={options}
          revision={4}
          store={bag.store}
          writable
          errorText={(e) => e.code}
          onClose={() => {
            closed += 1;
          }}
          onSaved={() => {}}
        />,
      ),
    );
    const owners = el.querySelector<HTMLInputElement>('[data-field="owners"] input');
    if (owners) setInput(owners, "李四样例、张三样例");
    const submit = el.querySelector('[data-role="submit"]');
    if (submit) click(submit);
    await act(async () => {});
    expect(ops.length).toBe(0);
    expect(closed).toBe(1);
  });

  it("选项为空仍渲染负责人字段", () => {
    const bag = createFakeStoreBag({ source: writableSource() });
    const clock = createFakeClock();
    const el = mount(
      renderWithServices(
        bag.store,
        clock,
        <CaseForm
          mode="new"
          options={emptyOptions()}
          revision={1}
          store={bag.store}
          writable
          errorText={(e) => e.code}
          onClose={() => {}}
          onSaved={() => {}}
        />,
      ),
    );
    expect(el.querySelector('[data-field="owners"] input')).not.toBeNull();
  });

  it("二级字段有＋新建…，可点开并提交 catalog.secondary.create", async () => {
    const ops: Op[] = [];
    const bag = createFakeStoreBag({
      source: writableSource(),
      applyOp: async (op) => {
        ops.push(op);
        return { ok: true, revision: 5, changed: [] };
      },
    });
    const clock = createFakeClock();
    const options = emptyOptions({ primaries: ["甲公司事项"] });
    const el = mount(
      renderWithServices(
        bag.store,
        clock,
        <CaseForm
          mode="new"
          options={options}
          revision={4}
          store={bag.store}
          writable
          errorText={(e) => e.code}
          onClose={() => {}}
          onSaved={() => {}}
        />,
      ),
    );
    const trigger = el.querySelector('[data-field="secondary"] button.bcm2-new-trigger[data-role="new-option"]');
    expect(trigger).not.toBeNull();
    if (trigger) click(trigger);
    const span = el.querySelector('[data-field="secondary"] span.bcm2-new');
    expect(span).not.toBeNull();
    const input = span?.querySelector<HTMLInputElement>("input");
    if (input) setInput(input, "年度税务");
    const ok = span?.querySelector('[data-role="ok"]');
    if (ok) click(ok);
    await act(async () => {});
    const op = ops[0];
    expect(op?.kind).toBe("catalog.secondary.create");
    if (op && op.kind === "catalog.secondary.create") {
      expect(op.primary).toBe("甲公司事项");
      expect(op.name).toBe("年度税务");
      expect(op.expectRevision).toBe(4);
    }
    const select = el.querySelector<HTMLSelectElement>('[data-field="secondary"] select');
    expect(select?.value).toBe("年度税务");
  });

  it("invalid_primary 标红", async () => {
    const bag = createFakeStoreBag({
      source: writableSource(),
      applyOp: async () => ({ ok: false, error: { code: "invalid_primary", field: "primary" } }),
    });
    const clock = createFakeClock();
    const options = emptyOptions({ primaries: ["甲公司事项"] });
    const el = mount(
      renderWithServices(
        bag.store,
        clock,
        <CaseForm
          mode="new"
          options={options}
          revision={1}
          store={bag.store}
          writable
          errorText={(e) => e.code}
          onClose={() => {}}
          onSaved={() => {}}
        />,
      ),
    );
    const submit = el.querySelector('[data-role="submit"]');
    if (submit) click(submit);
    await act(async () => {});
    const field = el.querySelector('[data-field="primary"]');
    expect(field?.getAttribute("data-invalid")).toBe("true");
  });
});
