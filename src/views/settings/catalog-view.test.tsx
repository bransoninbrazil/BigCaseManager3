// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect, afterEach } from "vitest";
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ApplyResult, CatalogEntry, CatalogResult, Op, SourceState } from "../../modules/store/contract";
import { createFakeStoreBag, createFakeClock, emptyOptions, renderWithServices } from "../shared/testing";
import { CatalogView } from "./CatalogView";

const WRITABLE: SourceState = { kind: "sandbox", root: "", writable: true, sandboxExists: true };
const READONLY: SourceState = { kind: "official-ro", root: "", writable: false, sandboxExists: false };

const rows: CatalogEntry[] = [
  { id: "p:工作", name: "工作", parentId: null, level: 0, kind: "primary", writable: false, deletable: false, counts: { open: 1, done: 0, cancelled: 0 }, code: "W" },
  { id: "s:工作/乙公司", name: "乙公司", parentId: "p:工作", level: 1, kind: "secondary", writable: true, deletable: false, counts: { open: 1, done: 0, cancelled: 0 } },
  { id: "s:工作/空二级", name: "空二级", parentId: "p:工作", level: 1, kind: "secondary", writable: true, deletable: true, counts: { open: 0, done: 0, cancelled: 0 } },
  { id: "c:c1", name: "甲公司事项", parentId: "s:工作/乙公司", level: 2, kind: "case", writable: true, deletable: false, counts: { open: 1, done: 0, cancelled: 0 } },
  { id: "a:c1/税", name: "税", parentId: "c:c1", level: 3, kind: "abbr", writable: true, deletable: true, counts: { open: 0, done: 1, cancelled: 0 } },
];

function catalog(readonly = false): CatalogResult {
  return {
    view: "catalog",
    rows: readonly ? rows.map((r) => ({ ...r, writable: false, deletable: false })) : rows,
    options: emptyOptions({ primaries: ["工作"], secondaries: ["乙公司"], primaryColors: { 工作: "work" } }),
    revision: 3,
  };
}

const roots: Array<{ root: Root; host: HTMLElement }> = [];

afterEach(() => {
  for (const { root, host } of roots.splice(0)) {
    act(() => root.unmount());
    host.remove();
  }
  document.querySelectorAll(".bcm2-layer").forEach((el) => el.remove());
});

function mount(source: SourceState = WRITABLE): { host: HTMLElement; ops: Op[] } {
  const ops: Op[] = [];
  const bag = createFakeStoreBag({
    source,
    queryCatalog: () => catalog(!source.writable),
    applyOp: async (op: Op): Promise<ApplyResult> => {
      ops.push(op);
      return { ok: true, revision: 4, changed: [] };
    },
  });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  roots.push({ root, host });
  act(() => {
    root.render(renderWithServices(bag.store, createFakeClock(), createElement(CatalogView)));
  });
  return { host, ops };
}

function row(host: HTMLElement, id: string): HTMLElement {
  const el = host.querySelector<HTMLElement>(`li.bcm2-folder-row[data-id="${id}"]`);
  if (!el) throw new Error(`row ${id} not found`);
  return el;
}

function setInput(input: HTMLInputElement, value: string): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("CatalogView", () => {
  it("一级行只读并显示编号与计数", () => {
    const { host } = mount();
    const p = row(host, "p:工作");
    expect(p.hasAttribute("data-readonly")).toBe(true);
    expect(p.querySelector("span.bcm2-folder-code")?.textContent).toBe("W");
    expect(p.querySelector("[data-count=open]")?.textContent).toBe("未完成 1");
    expect(p.querySelector("[data-role=edit]")).toBeNull();
  });

  it("有未完成的二级删除钮 disabled，空二级可删", () => {
    const { host } = mount();
    expect(row(host, "s:工作/乙公司").querySelector<HTMLButtonElement>("[data-role=delete]")?.disabled).toBe(true);
    expect(row(host, "s:工作/空二级").querySelector<HTMLButtonElement>("[data-role=delete]")?.disabled).toBe(false);
  });

  it("二级改名发 catalog.secondary.rename", async () => {
    const { host, ops } = mount();
    const target = row(host, "s:工作/空二级");
    await act(async () => {
      target.querySelector<HTMLButtonElement>("[data-role=edit]")!.click();
    });
    const input = row(host, "s:工作/空二级").querySelector<HTMLInputElement>("span.bcm2-new input")!;
    await act(async () => {
      setInput(input, "新二级");
    });
    await act(async () => {
      row(host, "s:工作/空二级").querySelector<HTMLButtonElement>("[data-role=ok]")!.click();
    });
    expect(ops).toContainEqual({ kind: "catalog.secondary.rename", primary: "工作", from: "空二级", to: "新二级", expectRevision: 3 });
  });

  it("删除先确认再发 catalog.secondary.delete", async () => {
    const { host, ops } = mount();
    await act(async () => {
      row(host, "s:工作/空二级").querySelector<HTMLButtonElement>("[data-role=delete]")!.click();
    });
    const confirm = document.querySelector(".bcm2-confirm");
    expect(confirm).not.toBeNull();
    expect(ops.length).toBe(0);
    await act(async () => {
      document.querySelector<HTMLButtonElement>('.bcm2-confirm [data-role="confirm"]')!.click();
    });
    expect(ops).toContainEqual({ kind: "catalog.secondary.delete", primary: "工作", name: "空二级", expectRevision: 3 });
  });

  it("新建二级发 catalog.secondary.create", async () => {
    const { host, ops } = mount();
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.bcm2-new-trigger[data-parent="工作"]')!.click();
    });
    const sub = host.querySelector<HTMLElement>('.bcm2-folder-sub[data-parent="工作"]')!;
    const input = sub.querySelector<HTMLInputElement>('span.bcm2-new[data-kind="secondary"] input')!;
    await act(async () => {
      setInput(input, "丙组");
    });
    await act(async () => {
      sub.querySelector<HTMLButtonElement>('span.bcm2-new [data-role="ok"]')!.click();
    });
    expect(ops).toContainEqual({ kind: "catalog.secondary.create", primary: "工作", name: "丙组", expectRevision: 3 });
  });

  it("大事项改名发 case.update", async () => {
    const { host, ops } = mount();
    await act(async () => {
      row(host, "c:c1").querySelector<HTMLButtonElement>("[data-role=edit]")!.click();
    });
    const input = row(host, "c:c1").querySelector<HTMLInputElement>("span.bcm2-new input")!;
    await act(async () => {
      setInput(input, "甲公司事项二");
    });
    await act(async () => {
      row(host, "c:c1").querySelector<HTMLButtonElement>("[data-role=ok]")!.click();
    });
    expect(ops).toContainEqual({ kind: "case.update", ref: { caseId: "c1" }, patch: { name: "甲公司事项二" }, expectRevision: 3 });
  });

  it("只读源下改名、删除、新建全部 disabled", () => {
    const { host } = mount(READONLY);
    const controls = host.querySelectorAll<HTMLButtonElement>("[data-role=edit], [data-role=delete], .bcm2-new-trigger");
    expect(controls.length).toBeGreaterThan(0);
    for (const b of controls) expect(b.disabled).toBe(true);
  });
});

describe("目录「未分二级」行（0.1.0，data-api-010 unassigned）", () => {
  const UN: CatalogEntry = { id: "s:工作/", name: "", parentId: "p:工作", level: 1, kind: "secondary", writable: false, deletable: false, counts: { open: 2, done: 1, cancelled: 0 }, unassigned: true };
  function mountRows(list: CatalogEntry[], source: SourceState = WRITABLE): HTMLElement {
    const bag = createFakeStoreBag({
      source,
      queryCatalog: () => ({ view: "catalog", rows: list, options: emptyOptions({ primaries: ["工作"], secondaries: ["乙公司"], primaryColors: { 工作: "work" } }), revision: 3 }),
    });
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    roots.push({ root, host });
    act(() => {
      root.render(renderWithServices(bag.store, createFakeClock(), createElement(CatalogView)));
    });
    return host;
  }
  it("显示「未分二级」和计数，排在已登记二级之后，没有改名/删除按钮", () => {
    const host = mountRows([...rows.slice(0, 3), UN]);
    const sub = host.querySelector<HTMLElement>('.bcm2-folder-sub[data-parent="工作"]')!;
    const items = Array.from(sub.querySelectorAll<HTMLElement>('li.bcm2-folder-row[data-kind="secondary"]'));
    expect(items.map((li) => li.querySelector(".bcm2-folder-name")!.textContent)).toEqual(["乙公司", "空二级", "未分二级"]);
    const un = items[2]!;
    expect(un.getAttribute("data-unassigned")).toBe("true");
    expect(un.getAttribute("data-id")).toBe("s:工作/");
    expect(un.querySelector('[data-count="open"]')!.textContent).toBe("未完成 2");
    expect(un.querySelector(".bcm2-actions")).toBeNull();
    expect(un.querySelector('button[data-role="edit"], button[data-role="delete"]')).toBeNull();
    expect(items[0]!.getAttribute("data-unassigned")).toBeNull();
    expect(items[0]!.querySelector('button[data-role="edit"]')).not.toBeNull();
  });
  it("一级下只有「未分二级」行时，「新建二级」仍按数据源可写来定，不被它的 writable:false 拖成灰", () => {
    const host = mountRows([rows[0]!, UN]);
    const sub = host.querySelector<HTMLElement>('.bcm2-folder-sub[data-parent="工作"]')!;
    const btn = Array.from(sub.querySelectorAll<HTMLButtonElement>("button")).find((b) => (b.textContent ?? "").includes("新建二级"));
    expect(btn).toBeDefined();
    expect(btn!.disabled).toBe(false);
  });
});
