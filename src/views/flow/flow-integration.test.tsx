// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect } from "vitest";
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import type { ItemInput } from "../../modules/store/contract";
import { createTimezone } from "../../modules/timezone/contract";
import { createFakeClock, renderWithServices } from "../shared/testing";
import { FlowView } from "./FlowView";
import { DEFAULT_FLOW_SPEC } from "./flow-state";
import { boot } from "../../../tests/acceptance/helpers";

const SPEC = DEFAULT_FLOW_SPEC;

function flush(): Promise<void> {
  return new Promise((r) => setTimeout(r, 0));
}

function dueIso(): string {
  const clock = createTimezone({ now: () => new Date("2026-01-05T15:00:00.000Z"), deviceTimeZone: "America/Sao_Paulo" });
  const r = clock.fromLocal("2026-01-06", "09:00", clock.deviceTimeZone());
  if (!r.ok) throw new Error(r.error);
  return r.iso;
}

function itemInput(p: { short: string; work: string; caseId: string }): ItemInput {
  return {
    kind: "未完事项",
    short: p.short,
    work: p.work,
    caseId: p.caseId,
    primary: "工作",
    secondary: "甲公司事项",
    owners: ["张三样例"],
    helpers: [],
    due: dueIso(),
    target: null,
    rhythm: null,
    status: "未开始",
    note: "",
    urgent: false,
  };
}

async function setup() {
  const { store } = await boot("sandbox");
  const box = await store.createSandbox();
  expect(box.ok).toBe(true);
  return store;
}

function mount(store: Awaited<ReturnType<typeof setup>>): { host: HTMLElement; unmount(): void } {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const clock = createFakeClock({ tz: "America/Sao_Paulo" });
  act(() => {
    root.render(renderWithServices(store, clock, createElement(FlowView), { errorText: (e) => `E:${e.code}` }));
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

describe("FlowView 真数据集成", () => {
  it("行数与各组行数之和等于 counts.visible", async () => {
    const store = await setup();
    const m = mount(store);
    await act(async () => {
      await flush();
    });
    const q = store.query(SPEC);
    expect(m.host.querySelectorAll("article.bcm2-row").length).toBe(q.counts.visible);
    let sum = 0;
    for (const g of Array.from(m.host.querySelectorAll("section.bcm2-group"))) {
      sum += g.querySelectorAll("article.bcm2-row").length;
    }
    expect(sum).toBe(q.counts.visible);
    m.unmount();
  });

  it("同大事项+简称两条未完只显示一行", async () => {
    const store = await setup();
    const caseId = store.query({ view: "options" }).options.cases.find((c) => c.name === "年度税务")?.caseId;
    expect(caseId).toBeDefined();
    const id = caseId ?? "";
    const a = await store.apply({
      kind: "item.create",
      input: itemInput({ short: "甲", work: "甲公司事项", caseId: id }),
      expectRevision: store.query(SPEC).revision,
    });
    expect(a.ok).toBe(true);
    const b = await store.apply({
      kind: "item.create",
      input: itemInput({ short: "甲", work: "甲公司事项", caseId: id }),
      expectRevision: store.query(SPEC).revision,
    });
    expect(b.ok).toBe(true);
    const visible = store.query(SPEC).rows.filter((r) => r.caseId === id && r.short === "甲");
    expect(visible.length).toBe(1);
    const m = mount(store);
    await act(async () => {
      await flush();
    });
    expect(m.host.querySelectorAll("article.bcm2-row").length).toBe(store.query(SPEC).counts.visible);
    m.unmount();
  });

  it("删除后进回收站，恢复后回到列表", async () => {
    const store = await setup();
    const caseId = store.query({ view: "options" }).options.cases.find((c) => c.name === "年度税务")?.caseId;
    expect(caseId).toBeDefined();
    const created = await store.apply({
      kind: "item.create",
      input: itemInput({ short: "乙", work: "乙公司", caseId: caseId ?? "" }),
      expectRevision: store.query(SPEC).revision,
    });
    expect(created.ok).toBe(true);
    const recordId = created.ok ? created.created?.recordId : undefined;
    expect(recordId).toBeDefined();
    const before = store.query(SPEC).rows.some((r) => r.recordId === recordId);
    expect(before).toBe(true);
    const del = await store.apply({
      kind: "item.delete",
      ref: { recordId: recordId ?? "" },
      expectRevision: store.query(SPEC).revision,
    });
    expect(del.ok).toBe(true);
    const trashId = del.ok ? del.trashId : undefined;
    expect(trashId).toBeDefined();
    expect(store.query({ view: "trash" }).rows.some((r) => r.trashId === trashId)).toBe(true);
    expect(store.query(SPEC).rows.some((r) => r.recordId === recordId)).toBe(false);
    const restored = await store.apply({
      kind: "trash.restore",
      trashId: trashId ?? "",
      expectRevision: store.query(SPEC).revision,
    });
    expect(restored.ok).toBe(true);
    expect(store.query(SPEC).rows.some((r) => r.recordId === recordId)).toBe(true);
    const m = mount(store);
    await act(async () => {
      await flush();
    });
    expect(m.host.querySelectorAll("article.bcm2-row").length).toBe(store.query(SPEC).counts.visible);
    m.unmount();
  });
});
