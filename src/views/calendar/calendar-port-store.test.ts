import { describe, expect, it } from "vitest";
import type { ApplyResult, Op } from "../../modules/store/contract";
import { createFakeStoreBag, createRealClock } from "../shared/testing";
import { createStoreCalendarPort } from "./calendar-port-store";

const OK: ApplyResult = { ok: true, revision: 1, changed: [] };

function setup(reply: (op: Op) => ApplyResult = () => OK) {
  const ops: Op[] = [];
  const bag = createFakeStoreBag({ applyOp: async (op) => { ops.push(op); return reply(op); } });
  const port = createStoreCalendarPort(bag.store, createRealClock(), (e) => `错:${e.code}`);
  return { ops, port };
}

describe("createStoreCalendarPort", () => {
  it("load 返回空就绪态，loadDay 返回空分组", async () => {
    const { port } = setup();
    const res = await port.load({ from: "2026-11-01", to: "2026-12-05", who: "all" });
    expect(res.ready).toBe(false);
    expect(res.days.length).toBe(0);
    expect(res.from).toBe("2026-11-01");
    expect(res.to).toBe("2026-12-05");
    expect(res.revision).toBe(0);

    const day = await port.loadDay("2026-11-16", "mine");
    expect(day).toEqual({
      day: "2026-11-16",
      open: { items: [], fixed: [] },
      done: { items: [], fixed: [] },
    });
  });

  it("moveToDay 有时刻：改日期保留时刻，undo 还原", async () => {
    const { ops, port } = setup();
    const res = await port.moveToDay(
      { source: "item", recordId: "r1", due: "2026-11-10T09:30:00.000+08:00" },
      "2026-11-20",
    );
    expect(res.ok).toBe(true);
    expect(ops.length).toBe(1);
    expect(ops[0]).toEqual({
      kind: "item.postpone",
      ref: { recordId: "r1" },
      due: "2026-11-20T01:30:00.000Z",
      expectRevision: 0,
    });

    if (!res.ok || !res.undo) throw new Error("expected undo");
    await res.undo();
    expect(ops[1]).toEqual({
      kind: "item.postpone",
      ref: { recordId: "r1" },
      due: "2026-11-10T09:30:00.000+08:00",
      expectRevision: 0,
    });
  });

  it("moveToDay 无时刻（temp）：只写日期，可改到过去", async () => {
    const { ops, port } = setup();
    const res = await port.moveToDay(
      { source: "temp", recordId: "t1", due: "2026-11-10" },
      "2026-11-02",
    );
    expect(res.ok).toBe(true);
    expect(ops[0]).toMatchObject({ kind: "item.postpone", due: "2026-11-02" });
  });

  it("moveToDay due 为 null：写日期，undo 还原为 null", async () => {
    const { ops, port } = setup();
    const res = await port.moveToDay(
      { source: "item", recordId: "r3", due: null },
      "2026-11-05",
    );
    expect(res.ok).toBe(true);
    expect(ops[0]).toMatchObject({ kind: "item.postpone", due: "2026-11-05" });

    if (!res.ok || !res.undo) throw new Error("expected undo");
    await res.undo();
    expect(ops[1]).toEqual({
      kind: "item.postpone",
      ref: { recordId: "r3" },
      due: null,
      expectRevision: 0,
    });
  });

  it("moveToDay 同一天：不写，返回 ok", async () => {
    const { ops, port } = setup();
    const res = await port.moveToDay(
      { source: "item", recordId: "r1", due: "2026-11-10" },
      "2026-11-10",
    );
    expect(res).toEqual({ ok: true });
    expect(ops.length).toBe(0);
  });

  it("moveToDay case：item.postpone，undo 用 res.previous.due", async () => {
    const prev = { primary: "甲公司", secondary: "", caseId: "c1", due: "2026-11-01" };
    const { ops, port } = setup((op) => (op.kind === "item.postpone" && ops.length === 1 ? { ...OK, previous: prev } : OK));
    const res = await port.moveToDay({ source: "case", recordId: "c1", due: "2026-11-03" }, "2026-11-05");
    expect(ops[0]).toEqual({ kind: "item.postpone", ref: { recordId: "c1" }, due: "2026-11-05", expectRevision: 0 });
    if (!res.ok || !res.undo) throw new Error("expected undo");
    await res.undo();
    expect(ops[1]).toEqual({ kind: "item.postpone", ref: { recordId: "c1" }, due: "2026-11-01", expectRevision: 0 });
  });

  it("moveToDay daily：daily.postpone，undo 同类还原；previous.due 为 null 时 undo 发 due:null", async () => {
    const prev = { primary: "", secondary: "", caseId: null, due: "2026-11-02" };
    const { ops, port } = setup((op) => (op.kind === "daily.postpone" && ops.length === 1 ? { ...OK, previous: prev } : OK));
    const res = await port.moveToDay({ source: "daily", recordId: "d1", due: "2026-11-02" }, "2026-11-06");
    expect(ops[0]).toEqual({ kind: "daily.postpone", ref: { recordId: "d1" }, due: "2026-11-06", expectRevision: 0 });
    if (!res.ok || !res.undo) throw new Error("expected undo");
    await res.undo();
    expect(ops[1]).toEqual({ kind: "daily.postpone", ref: { recordId: "d1" }, due: "2026-11-02", expectRevision: 0 });

    const n = setup(() => ({ ...OK, previous: { ...prev, due: null } }));
    const r2 = await n.port.moveToDay({ source: "daily", recordId: "d2", due: null }, "2026-11-06");
    if (!r2.ok || !r2.undo) throw new Error("expected undo");
    await r2.undo();
    expect(n.ops[1]).toEqual({ kind: "daily.postpone", ref: { recordId: "d2" }, due: null, expectRevision: 0 });
  });

  it("moveToDay 写失败：返回错误文案", async () => {
    const { port } = setup(() => ({ ok: false, error: { code: "seq_conflict" } }) as ApplyResult);
    const res = await port.moveToDay(
      { source: "item", recordId: "r1", due: "2026-11-10" },
      "2026-11-20",
    );
    expect(res).toEqual({ ok: false, message: "错:seq_conflict" });
  });

  it("checkToday：day.check，undo 为 day.undo done", async () => {
    const { ops, port } = setup();
    const res = await port.checkToday({ kind: "routine", recordId: "rt1", actId: "a1" });
    expect(ops[0]).toEqual({
      kind: "day.check",
      ref: { table: "routine", recordId: "rt1", actId: "a1" },
      expectRevision: 0,
    });
    if (!res.ok || !res.undo) throw new Error("expected undo");
    await res.undo();
    expect(ops[1]?.kind).toBe("day.undo");
    expect(ops[1]).toMatchObject({ mark: "done" });
  });

  it("deleteItem：item.delete，返回 ok", async () => {
    const { ops, port } = setup();
    const res = await port.deleteItem("r1");
    expect(ops[0]).toEqual({
      kind: "item.delete",
      ref: { recordId: "r1" },
      expectRevision: 0,
    });
    expect(res).toEqual({ ok: true });
  });

  it("deleteItem 带 trashId：可撤销，撤销走 trash.restore", async () => {
    const { ops, port } = setup((op) => (op.kind === "item.delete" ? { ...OK, trashId: "t1" } : OK));
    const res = await port.deleteItem("r1");
    if (!res.ok || !res.undo) throw new Error("expected undo");
    const u = await res.undo();
    expect(u).toEqual({ ok: true });
    expect(ops[1]).toEqual({ kind: "trash.restore", trashId: "t1", expectRevision: 0 });
    expect(ops.length).toBe(2);
  });
});
