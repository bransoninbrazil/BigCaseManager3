import { describe, expect, it } from "vitest";
import { createStoreRoutinePort } from "./routine-port-store";
import { createFakeStoreBag, emptyOptions } from "../shared/testing";
import type {
  Op,
  ApplyResult,
  QuerySpec,
  Store,
  RoutineResult,
  RoutineActInput,
} from "../../modules/store/contract";

describe("createStoreRoutinePort", () => {
  it("查询抛错时返回空结果且 ready 为 false", async () => {
    const bag = createFakeStoreBag({});
    const store: Store = {
      ...bag.store,
      query: ((s: QuerySpec) => {
        if (s.view === "routine") throw new Error("not implemented");
        return bag.store.query(s);
      }) as Store["query"],
    };
    const port = createStoreRoutinePort(store, (e) => e.code);
    const res = await port.load(null);
    expect(res).toEqual({
      groups: [],
      counts: { visible: 0, groups: 0, acts: 0 },
      options: emptyOptions(),
      revision: 0,
      ready: false,
    });
  });

  it("查询成功时返回分组与 revision", async () => {
    const bag = createFakeStoreBag({});
    const store: Store = {
      ...bag.store,
      query: ((s: QuerySpec) => {
        if (s.view === "routine") {
          return {
            view: "routine",
            groups: [
              {
                recordId: "r1",
                name: "乙公司周会",
                note: null,
                primary: "工作",
                secondary: "",
                colorKey: "work",
                actCount: 0,
                acts: [],
                revision: 3,
              },
            ],
            counts: { visible: 0, groups: 1, acts: 0 },
            options: emptyOptions(),
            revision: 3,
          } as unknown as RoutineResult;
        }
        return bag.store.query(s);
      }) as Store["query"],
    };
    const port = createStoreRoutinePort(store, (e) => e.code);
    const res = await port.load(null);
    expect(res.ready).toBe(true);
    expect(res.groups[0]?.name).toBe("乙公司周会");
    expect(res.revision).toBe(3);
  });

  it("deleteGroup 后可撤销", async () => {
    const ops: Op[] = [];
    const bag = createFakeStoreBag({
      applyOp: async (op: Op): Promise<ApplyResult> => {
        ops.push(op);
        return { ok: true, revision: 1, changed: [], trashId: "t9" };
      },
    });
    const port = createStoreRoutinePort(bag.store, (e) => e.code);
    const res = await port.deleteGroup("r1");
    if (!res.ok || !res.undo) throw new Error("expected undo");
    await res.undo();
    expect(ops[0]).toEqual({
      kind: "routine.delete",
      ref: { recordId: "r1" },
      expectRevision: 0,
    });
    expect(ops[1]).toEqual({
      kind: "trash.restore",
      trashId: "t9",
      expectRevision: 0,
    });
  });

  it("updateGroup 后可撤销", async () => {
    const ops: Op[] = [];
    const bag = createFakeStoreBag({
      applyOp: async (op: Op): Promise<ApplyResult> => {
        ops.push(op);
        return {
          ok: true,
          revision: 1,
          changed: [],
          previous: {
            primary: "",
            secondary: "",
            caseId: null,
            due: null,
            routine: {
              recordId: "r1",
              name: "旧组",
              primary: "工作",
              secondary: "",
              note: null,
            },
          },
        };
      },
    });
    const port = createStoreRoutinePort(bag.store, (e) => e.code);
    const res = await port.updateGroup("r1", { name: "新组" });
    if (!res.ok || !res.undo) throw new Error("expected undo");
    await res.undo();
    expect(ops[1]).toEqual({
      kind: "routine.update",
      ref: { recordId: "r1" },
      patch: { name: "旧组", primary: "工作", secondary: "", note: null },
      expectRevision: 0,
    });
  });

  it("updateAct 后可撤销", async () => {
    const ops: Op[] = [];
    const input = {
      rule: { kind: "every" },
      time: "09:00",
      startDay: "2026-01-01",
      action: "旧动作",
      owners: [],
      helpers: [],
      tz: "中国",
    } as unknown as RoutineActInput;
    const bag = createFakeStoreBag({
      applyOp: async (op: Op): Promise<ApplyResult> => {
        ops.push(op);
        return {
          ok: true,
          revision: 1,
          changed: [],
          previous: {
            primary: "",
            secondary: "",
            caseId: null,
            due: null,
            act: { recordId: "r1", actId: "a1", input },
          },
        };
      },
    });
    const port = createStoreRoutinePort(bag.store, (e) => e.code);
    const res = await port.updateAct("r1", "a1", { action: "新动作" });
    if (!res.ok || !res.undo) throw new Error("expected undo");
    await res.undo();
    expect(ops[1]).toEqual({
      kind: "routine.actUpdate",
      ref: { recordId: "r1", actId: "a1" },
      patch: input,
      expectRevision: 0,
    });
  });

  it("reorderAct 后可撤销", async () => {
    const ops: Op[] = [];
    const bag = createFakeStoreBag({
      applyOp: async (op: Op): Promise<ApplyResult> => {
        ops.push(op);
        return { ok: true, revision: 1, changed: [] };
      },
    });
    const port = createStoreRoutinePort(bag.store, (e) => e.code);
    const res = await port.reorderAct("r1", "a2", "a1", null);
    if (!res.ok || !res.undo) throw new Error("expected undo");
    await res.undo();
    expect(ops[0]).toMatchObject({
      kind: "routine.actReorder",
      ref: { recordId: "r1", actId: "a2" },
      beforeActId: "a1",
    });
    expect(ops[1]).toMatchObject({ beforeActId: null });
  });

  it("createGroup 提交创建操作", async () => {
    const ops: Op[] = [];
    const bag = createFakeStoreBag({
      applyOp: async (op: Op): Promise<ApplyResult> => {
        ops.push(op);
        return { ok: true, revision: 1, changed: [] };
      },
    });
    const port = createStoreRoutinePort(bag.store, (e) => e.code);
    const res = await port.createGroup(
      { name: "组", primary: "工作", secondary: "", note: null },
      [],
    );
    expect(ops[0]).toMatchObject({
      kind: "routine.create",
      input: { name: "组", acts: [] },
    });
    expect(res).toEqual({ ok: true });
  });
});
