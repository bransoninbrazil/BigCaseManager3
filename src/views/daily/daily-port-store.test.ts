// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { describe, expect, it } from "vitest";
import { createStoreDailyPort } from "./daily-port-store";
import { createFakeStoreBag, emptyOptions } from "../shared/testing";
import type {
  ApplyResult,
  DailyPageResult,
  Op,
  QuerySpec,
  Store,
} from "../../modules/store/contract";

const errorText = (e: { code: string }) => e.code;

describe("createStoreDailyPort", () => {
  it("查询抛错时返回未就绪空结果", async () => {
    const bag = createFakeStoreBag({});
    const store: Store = {
      ...bag.store,
      query: ((s: QuerySpec) => {
        if (s.view === "daily") throw new Error("not implemented");
        return bag.store.query(s);
      }) as Store["query"],
    };
    const port = createStoreDailyPort(store, errorText);
    const res = await port.load(null, "open");
    expect(res).toEqual({
      groups: [],
      counts: { visible: 0, groups: 0, open: 0, done: 0 },
      options: emptyOptions(),
      revision: 0,
      ready: false,
    });
  });

  it("查询成功时返回就绪结果并携带 revision", async () => {
    const bag = createFakeStoreBag({});
    const result = {
      view: "daily",
      groups: [
        {
          key: "c1",
          caseId: "c1",
          caseName: "甲公司年审",
          case: null,
          colorKey: "work",
          rows: [],
        },
      ],
      counts: { visible: 0, groups: 1, open: 0, done: 0 },
      options: emptyOptions(),
      revision: 4,
    } as unknown as DailyPageResult;
    const store: Store = {
      ...bag.store,
      query: ((s: QuerySpec) => (s.view === "daily" ? result : bag.store.query(s))) as Store["query"],
    };
    const port = createStoreDailyPort(store, errorText);
    const res = await port.load(null, "open");
    expect(res.ready).toBe(true);
    expect(res.groups[0]?.caseName).toBe("甲公司年审");
    expect(res.revision).toBe(4);

    const ops: Op[] = [];
    const bag2 = createFakeStoreBag({
      applyOp: async (op: Op) => {
        ops.push(op);
        return { ok: true, revision: 5, changed: [] } as ApplyResult;
      },
    });
    const store2: Store = {
      ...bag2.store,
      query: ((s: QuerySpec) => (s.view === "daily" ? result : bag2.store.query(s))) as Store["query"],
    };
    const port2 = createStoreDailyPort(store2, errorText);
    await port2.load(null, "open");
    await port2.remove("d1");
    expect(ops[0]).toMatchObject({ expectRevision: 4 });
  });

  it("remove 成功后提供 undo 并恢复回收站", async () => {
    const ops: Op[] = [];
    const bag = createFakeStoreBag({
      applyOp: async (op: Op) => {
        ops.push(op);
        return { ok: true, revision: 1, changed: [], trashId: "t1" } as ApplyResult;
      },
    });
    const port = createStoreDailyPort(bag.store, errorText);
    const res = await port.remove("d1");
    expect(res.ok).toBe(true);
    if (!res.ok || !res.undo) throw new Error("expected undo");
    await res.undo();
    expect(ops[1]).toEqual({ kind: "trash.restore", trashId: "t1", expectRevision: 0 });
  });

  it("update 的 undo 恢复旧值", async () => {
    const ops: Op[] = [];
    let call = 0;
    const bag = createFakeStoreBag({
      applyOp: async (op: Op) => {
        ops.push(op);
        call += 1;
        if (call === 1) {
          return {
            ok: true,
            revision: 1,
            changed: [],
            previous: {
              primary: "",
              secondary: "",
              caseId: "c1",
              due: null,
              daily: {
                recordId: "d1",
                caseId: "c1",
                name: "旧名",
                owners: [],
                helpers: [],
                primary: "工作",
                secondary: "",
              },
            },
          } as ApplyResult;
        }
        return { ok: true, revision: 2, changed: [] } as ApplyResult;
      },
    });
    const port = createStoreDailyPort(bag.store, errorText);
    const res = await port.update("d1", { name: "新名" });
    if (!res.ok || !res.undo) throw new Error("expected undo");
    await res.undo();
    expect(ops[1]).toEqual({
      kind: "daily.update",
      ref: { recordId: "d1" },
      patch: {
        caseId: "c1",
        name: "旧名",
        owners: [],
        helpers: [],
        primary: "工作",
        secondary: "",
      },
      expectRevision: 0,
    });
  });

  it("move 的 undo 恢复原挂载与位置", async () => {
    const ops: Op[] = [];
    let call = 0;
    const bag = createFakeStoreBag({
      applyOp: async (op: Op) => {
        ops.push(op);
        call += 1;
        if (call === 1) {
          return {
            ok: true,
            revision: 1,
            changed: [],
            previous: {
              primary: "",
              secondary: "",
              caseId: "c1",
              due: null,
              daily: {
                recordId: "d1",
                caseId: "c1",
                name: "旧名",
                owners: [],
                helpers: [],
                primary: "工作",
                secondary: "",
                itemNumber: "2",
              },
            },
          } as ApplyResult;
        }
        return { ok: true, revision: 2, changed: [] } as ApplyResult;
      },
    });
    const port = createStoreDailyPort(bag.store, errorText);
    const res = await port.move("d1", { caseId: "c2" }, "d3");
    expect(ops[0]).toMatchObject({
      kind: "daily.move",
      ref: { recordId: "d1" },
      to: { caseId: "c2" },
    });
    if (!res.ok || !res.undo) throw new Error("expected undo");
    await res.undo();
    expect(ops[1]).toMatchObject({
      kind: "daily.move",
      to: { caseId: "c1", itemNumber: "2", beforeRecordId: "d3" },
    });
  });

  it("reorderGroup 提供 undo，无第三参时无 undo", async () => {
    const ops: Op[] = [];
    const bag = createFakeStoreBag({
      applyOp: async (op: Op) => {
        ops.push(op);
        return { ok: true, revision: 1, changed: [] } as ApplyResult;
      },
    });
    const port = createStoreDailyPort(bag.store, errorText);
    const res = await port.reorderGroup("c2", "c1", null);
    expect(ops[0]).toMatchObject({
      kind: "daily.groupReorder",
      caseId: "c2",
      beforeCaseId: "c1",
    });
    if (!res.ok || !res.undo) throw new Error("expected undo");
    await res.undo();
    expect(ops[1]).toMatchObject({
      kind: "daily.groupReorder",
      caseId: "c2",
      beforeCaseId: null,
    });

    const res2 = await port.reorderGroup("c2", "c1");
    expect("undo" in res2).toBe(false);
  });

  it("写失败时返回错误信息", async () => {
    const bag = createFakeStoreBag({
      applyOp: async () => ({ ok: false, error: { code: "not_found" } }) as ApplyResult,
    });
    const port = createStoreDailyPort(bag.store, errorText);
    const res = await port.removeGroup(null);
    expect(res).toEqual({ ok: false, message: "not_found" });
  });
});
