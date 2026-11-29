// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { ApplyResult, Op } from "../../../modules/store/contract";
import { STORAGE_OFFSET } from "../../../modules/timezone/contract";
import { createFakeStoreBag, createFakeClock, createRealClock, emptyOptions, caseRow, itemRow, renderWithServices } from "../../shared/testing";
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

function setInput(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string): void {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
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


async function createCaseViaForm(el: HTMLElement, name: string): Promise<void> {
  const trigger = el.querySelector('[data-field="case"] button.bcm2-new-trigger[data-role="new-option"]');
  if (trigger) click(trigger);
  const span = el.querySelector('[data-field="case"] span.bcm2-new');
  const input = span?.querySelector<HTMLInputElement>("input");
  if (input) setInput(input, name);
  const ok = span?.querySelector('[data-role="ok"]');
  if (ok) click(ok);
  await act(async () => {});
}

describe("ItemForm", () => {
  it("未完事项没挂大事项显示 case_required 红字", async () => {
    const ops: Op[] = [];
    const bag = createFakeStoreBag({
      source: writableSource(),
      applyOp: async (op) => {
        ops.push(op);
        return { ok: false, error: { code: "case_required", field: "case" } };
      },
    });
    const clock = createFakeClock();
    const options = emptyOptions({ primaries: ["甲公司事项"], people: [{ id: "p1", name: "张三样例", aliases: [], bot: false, inactive: false }] });
    const el = mount(
      renderWithServices(
        bag.store,
        clock,
        <ItemForm
          mode="new"
          options={options}
          revision={7}
          store={bag.store}
          clock={clock}
          tz="Asia/Shanghai"
          writable
          errorText={(e) => e.code}
          onClose={() => {}}
          onSaved={() => {}}
        />,
      ),
    );
    const owners = el.querySelector<HTMLInputElement>('[data-field="owners"] input');
    if (owners) setInput(owners, "张三样例");
    const submit = el.querySelector('[data-role="submit"]');
    if (submit) click(submit);
    await act(async () => {});
    const field = el.querySelector('[data-field="case"]');
    expect(field?.getAttribute("data-invalid")).toBe("true");
    expect(field?.querySelector(".bcm2-field-error")?.textContent).toBe("case_required");
    expect(ops[0]?.expectRevision).toBe(7);
  });

  it("新建二级成功后出现在下拉并被选中", async () => {
    const bag = createFakeStoreBag({
      source: writableSource(),
      applyOp: async (op) => {
        if (op.kind === "catalog.secondary.create") return { ok: true, revision: 8, changed: [] };
        return { ok: true, revision: 8, changed: [] };
      },
    });
    const clock = createFakeClock();
    const options = emptyOptions({ primaries: ["甲公司事项"], secondaries: ["乙公司"] });
    const el = mount(
      renderWithServices(
        bag.store,
        clock,
        <ItemForm
          mode="new"
          options={options}
          revision={3}
          store={bag.store}
          clock={clock}
          tz="Asia/Shanghai"
          writable
          errorText={(e) => e.code}
          onClose={() => {}}
          onSaved={() => {}}
        />,
      ),
    );
    const trigger = el.querySelector('[data-field="secondary"] [data-role="new-option"]');
    if (trigger) click(trigger);
    const input = el.querySelector<HTMLInputElement>('[data-field="secondary"] .bcm2-new input');
    if (input) setInput(input, "年度税务");
    const ok = el.querySelector('[data-field="secondary"] .bcm2-new [data-role="ok"]');
    if (ok) click(ok);
    await act(async () => {});
    const select = el.querySelector<HTMLSelectElement>('[data-field="secondary"] select');
    expect(select?.value).toBe("年度税务");
  });

  it("时间显示 formatLocal，提交 fromLocal", async () => {
    const ops: Op[] = [];
    const bag = createFakeStoreBag({
      source: writableSource(),
      applyOp: async (op) => {
        ops.push(op);
        return { ok: true, revision: 9, changed: [] } as ApplyResult;
      },
    });
    const clock = createFakeClock();
    const options = emptyOptions({ primaries: ["甲公司事项"], cases: [caseRow({ caseId: "c1", name: "乙公司" })] });
    const el = mount(
      renderWithServices(
        bag.store,
        clock,
        <ItemForm
          mode="new"
          options={options}
          revision={2}
          store={bag.store}
          clock={clock}
          tz="Asia/Shanghai"
          writable
          errorText={(e) => e.code}
          onClose={() => {}}
          onSaved={() => {}}
        />,
      ),
    );
    const caseSel = el.querySelector<HTMLSelectElement>('[data-field="case"] select');
    if (caseSel) setInput(caseSel, "c1");
    const owners = el.querySelector<HTMLInputElement>('[data-field="owners"] input');
    if (owners) setInput(owners, "张三样例");
    const dueDate = el.querySelector<HTMLInputElement>('[data-field="due"] input[type="date"]');
    if (dueDate) setInput(dueDate, "2026-01-05");
    const submit = el.querySelector('[data-role="submit"]');
    if (submit) click(submit);
    await act(async () => {});
    const op = ops[0];
    expect(op?.kind).toBe("item.create");
    if (op && op.kind === "item.create") {
      expect(op.input.due).toBe("2026-01-05T00:00:00Z");
      expect(op.expectRevision).toBe(2);
    }
  });

  it("编辑回填 due 的 date+time，跨时区提交同一时刻", async () => {
    const stored = `2026-01-05T09:30:00${STORAGE_OFFSET}`;
    const zones = ["America/Sao_Paulo", "Asia/Shanghai"];
    const seen: { tz: string; date: string; time: string; due: string | null | undefined }[] = [];
    for (const zone of zones) {
      const ops: Op[] = [];
      const bag = createFakeStoreBag({
        source: writableSource(),
        applyOp: async (op) => {
          ops.push(op);
          return { ok: true, revision: 4, changed: [] } as ApplyResult;
        },
      });
      const clock = createRealClock({ tz: zone });
      const row = itemRow({ recordId: "r1", work: "样例机器人", short: "样例机器人", primary: "甲公司事项", caseId: "c1", due: stored, owners: ["张三样例"] });
      const options = emptyOptions({ primaries: ["甲公司事项"], cases: [caseRow({ caseId: "c1", name: "乙公司" })] });
      const el = mount(
        renderWithServices(
          bag.store,
          clock,
          <ItemForm
            mode="edit"
            row={row}
            options={options}
            revision={3}
            store={bag.store}
            clock={clock}
            tz={clock.deviceTimeZone()}
            writable
            errorText={(e) => e.code}
            onClose={() => {}}
            onSaved={() => {}}
          />,
        ),
      );
      const dateEl = el.querySelector<HTMLInputElement>('[data-field="due"] input[type="date"]');
      const timeEl = el.querySelector<HTMLInputElement>('[data-field="due"] input[type="time"]');
      expect(dateEl?.value).toBe(clock.formatLocal(stored, zone, "date"));
      expect(timeEl?.value).toBe(clock.formatLocal(stored, zone, "time"));
      const note = el.querySelector<HTMLInputElement>('[data-field="note"] input, [data-field="note"] textarea');
      if (note) setInput(note, "改备注");
      const submit = el.querySelector('[data-role="submit"]');
      if (submit) click(submit);
      await act(async () => {});
      const op = ops[0];
      expect(op?.kind).toBe("item.update");
      let due: string | null | undefined;
      if (op && op.kind === "item.update") due = op.patch.due;
      seen.push({ tz: zone, date: dateEl?.value ?? "", time: timeEl?.value ?? "", due });
      if (due !== undefined && due !== null) {
        expect(Date.parse(due)).toBe(Date.parse(stored));
      }
      const call = clock.calls[clock.calls.length - 1];
      expect(call?.tz).toBe(clock.deviceTimeZone());
      act(() => root?.unmount());
      root = null;
      host?.remove();
      host = null;
    }
    expect(seen.length).toBe(2);
    for (const s of seen) {
      if (s.due !== undefined && s.due !== null) expect(Date.parse(s.due)).toBe(Date.parse(stored));
    }
  });

  it("编辑未改 due 不发 due 字段", async () => {
    const stored = `2026-01-05T09:30:00${STORAGE_OFFSET}`;
    const ops: Op[] = [];
    const bag = createFakeStoreBag({
      source: writableSource(),
      applyOp: async (op) => {
        ops.push(op);
        return { ok: true, revision: 4, changed: [] } as ApplyResult;
      },
    });
    const clock = createRealClock({ tz: "Asia/Shanghai" });
    const row = itemRow({ recordId: "r1", work: "样例机器人", short: "样例机器人", primary: "甲公司事项", caseId: "c1", due: stored, owners: ["张三样例"] });
    const options = emptyOptions({ primaries: ["甲公司事项"], cases: [caseRow({ caseId: "c1", name: "乙公司" })] });
    const el = mount(
      renderWithServices(
        bag.store,
        clock,
        <ItemForm
          mode="edit"
          row={row}
          options={options}
          revision={3}
          store={bag.store}
          clock={clock}
          tz={clock.deviceTimeZone()}
          writable
          errorText={(e) => e.code}
          onClose={() => {}}
          onSaved={() => {}}
        />,
      ),
    );
    const note = el.querySelector<HTMLInputElement>('[data-field="note"] input, [data-field="note"] textarea');
    if (note) setInput(note, "改备注");
    const submit = el.querySelector('[data-role="submit"]');
    if (submit) click(submit);
    await act(async () => {});
    const op = ops[0];
    expect(op?.kind).toBe("item.update");
    if (op && op.kind === "item.update") {
      expect("due" in op.patch).toBe(false);
      expect(op.patch.note).toBe("改备注");
    }
  });

  it("编辑什么都没改不发 apply 直接关窗", async () => {
    const ops: Op[] = [];
    let closed = 0;
    const bag = createFakeStoreBag({
      source: writableSource(),
      applyOp: async (op) => {
        ops.push(op);
        return { ok: true, revision: 4, changed: [] } as ApplyResult;
      },
    });
    const clock = createRealClock({ tz: "Asia/Shanghai" });
    const row = itemRow({ recordId: "r1", work: "样例机器人", short: "样例机器人", primary: "甲公司事项", caseId: "c1", owners: ["张三样例"] });
    const options = emptyOptions({ primaries: ["甲公司事项"], cases: [caseRow({ caseId: "c1", name: "乙公司" })] });
    const el = mount(
      renderWithServices(
        bag.store,
        clock,
        <ItemForm
          mode="edit"
          row={row}
          options={options}
          revision={3}
          store={bag.store}
          clock={clock}
          tz={clock.deviceTimeZone()}
          writable
          errorText={(e) => e.code}
          onClose={() => {
            closed += 1;
          }}
          onSaved={() => {}}
        />,
      ),
    );
    const submit = el.querySelector('[data-role="submit"]');
    if (submit) click(submit);
    await act(async () => {});
    expect(ops.length).toBe(0);
    expect(closed).toBe(1);
  });
});

describe("ItemForm 行内新建大事项", () => {
  it("case.create.input.owners 等于事项草稿负责人", async () => {
    const ops: Op[] = [];
    const bag = createFakeStoreBag({
      source: writableSource(),
      applyOp: async (op) => {
        ops.push(op);
        if (op.kind === "case.create") return { ok: true, revision: 5, changed: [], created: { caseId: "c9" } };
        return { ok: true, revision: 5, changed: [] };
      },
    });
    const clock = createFakeClock();
    const options = emptyOptions({ primaries: ["甲公司事项"] });
    const el = mount(
      renderWithServices(
        bag.store,
        clock,
        <ItemForm
          mode="new"
          options={options}
          revision={4}
          store={bag.store}
          clock={clock}
          tz="Asia/Shanghai"
          writable
          errorText={(e) => e.code}
          onClose={() => {}}
          onSaved={() => {}}
        />,
      ),
    );
    const owners = el.querySelector<HTMLInputElement>('[data-field="owners"] input');
    if (owners) setInput(owners, "张三样例、李四样例");
    await createCaseViaForm(el, "乙公司");
    const op = ops[0];
    expect(op?.kind).toBe("case.create");
    if (op && op.kind === "case.create") {
      expect(op.input.owners).toEqual(["张三样例", "李四样例"]);
      expect(op.input.name).toBe("乙公司");
    }
  });

  it("事项草稿负责人为空时 case.create.input.owners 为 []", async () => {
    const ops: Op[] = [];
    const bag = createFakeStoreBag({
      source: writableSource(),
      applyOp: async (op) => {
        ops.push(op);
        if (op.kind === "case.create") return { ok: true, revision: 5, changed: [], created: { caseId: "c9" } };
        return { ok: true, revision: 5, changed: [] };
      },
    });
    const clock = createFakeClock();
    const options = emptyOptions({ primaries: ["甲公司事项"] });
    const el = mount(
      renderWithServices(
        bag.store,
        clock,
        <ItemForm
          mode="new"
          options={options}
          revision={4}
          store={bag.store}
          clock={clock}
          tz="Asia/Shanghai"
          writable
          errorText={(e) => e.code}
          onClose={() => {}}
          onSaved={() => {}}
        />,
      ),
    );
    await createCaseViaForm(el, "乙公司");
    const op = ops[0];
    expect(op?.kind).toBe("case.create");
    if (op && op.kind === "case.create") {
      expect(op.input.owners).toEqual([]);
    }
  });
});
