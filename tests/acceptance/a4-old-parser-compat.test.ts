// 验收 §5.2-4：在沙盒里写过之后，5.0.4 的解析器能读通新写出来的文件；正式根一个字节都不变
import { describe, expect, it } from "vitest";
import { parseTableFile, readTrash504, readDayMarks504, readActionLines504 } from "../compat/v504/parse";
import { hashTree, walkFiles } from "../../src/modules/safe-write/testing";
import type { Store } from "../../src/modules/store/contract";
import { ROOT, SANDBOX, IDS } from "../fixtures/bc";
import { boot } from "./helpers";

const rev = (s: Store) => s.query({ view: "options" }).revision;
async function exercise(store: Store) {
  const sb = await store.createSandbox();
  expect(sb.ok).toBe(true);
  const created = await store.apply({ kind: "item.create", expectRevision: rev(store), input: {
    kind: "未完事项", short: "税务", work: "新建一条", caseId: IDS.C1, primary: "工作", secondary: "甲公司事项",
    owners: ["成员甲"], helpers: [], due: "2026-01-08T10:00:00.000+08:00", target: null, rhythm: null, status: "未开始", note: "", urgent: false } });
  expect(created.ok).toBe(true);
  const id = created.ok ? created.created!.recordId! : "";
  const ops = [
    { kind: "item.update", ref: { recordId: id }, patch: { work: "改过一次" } },
    { kind: "item.complete", ref: { recordId: id } },
    { kind: "item.uncomplete", ref: { recordId: id } },
    { kind: "item.delete", ref: { recordId: id } },
  ] as const;
  for (const op of ops) {
    const r = await store.apply({ ...op, expectRevision: rev(store) } as Parameters<Store["apply"]>[0]);
    expect(r.ok, `${op.kind}`).toBe(true);
  }
  const trash = store.query({ view: "trash" });
  const entry = trash.rows.find((x) => (x.itemIds ?? []).includes(id));
  expect(entry).toBeTruthy();
  const restored = await store.apply({ kind: "trash.restore", trashId: entry!.trashId, expectRevision: rev(store) });
  expect(restored.ok).toBe(true);
  return id;
}

describe("A4 5.0.4 能读新写的文件", () => {
  it("沙盒里新建/改/完成/撤销/删除/恢复后，表、trash、day-marks、日志都能被 5.0.4 解析", async () => {
    const { store, files } = await boot("sandbox");
    const formalBefore = await hashTree(files, `${ROOT}/`);
    await exercise(store);
    const written = await hashTree(files, `${SANDBOX}/`);
    const paths = Object.keys(written);
    expect(paths.length).toBeGreaterThan(10);
    for (const p of paths) {
      const text = await files.read(p);
      if (p.includes("/tables/") && p.endsWith(".json")) expect(parseTableFile(text, p).ok, p).toBe(true);
      else if (p.endsWith("/trash.json")) expect(readTrash504(text), p).toBe(true);
      else if (p.endsWith("/day-marks.json")) expect(readDayMarks504(text), p).toBe(true);
      else if (/\/actions\/\d{4}-\d{2}-\d{2}\.jsonl$/.test(p)) expect(readActionLines504(text), p).toBe(true);
    }
    expect(paths.some((p) => /\.(kept|publish)|attempt/.test(p))).toBe(false);
    expect(await hashTree(files, `${ROOT}/`)).toEqual(formalBefore);
  });
  it("日志：每个 op 恰好追加一行，按 +08:00 分日（圣保罗 01-05 12:00 = 上海 01-05 23:00）", async () => {
    const { store, files } = await boot("sandbox");
    await exercise(store);
    const lines = (await files.read(`${SANDBOX}/actions/2026-01-05.jsonl`)).split("\n").filter(Boolean);
    expect(lines.length).toBe(6);
    expect(lines.every((l) => String(JSON.parse(l).ts).endsWith("+08:00"))).toBe(true);
  });
  it("反例：表的 seq 被外部改过后再写 → seq_conflict，不排队、沙盒文件不变", async () => {
    const { store, files } = await boot("sandbox");
    await store.createSandbox();
    const r0 = rev(store);
    const p = `${SANDBOX}/tables/GBOT多维表格-未完事项管理清单.json`;
    const t = JSON.parse(await files.read(p));
    await files.write(p, JSON.stringify({ ...t, seq: t.seq + 1 }));
    const before = await hashTree(files, `${SANDBOX}/`);
    const r = await store.apply({ kind: "item.complete", ref: { recordId: "recI1" }, expectRevision: r0 });
    expect(r.ok ? "ok" : r.error.code).toBe("seq_conflict");
    expect(await hashTree(files, `${SANDBOX}/`)).toEqual(before);
    expect((await walkFiles(files, `${SANDBOX}/`)).some((x) => x.includes("queue/"))).toBe(false); // 审合时改（A）：list 只列直接子项，改递归
  });
});
