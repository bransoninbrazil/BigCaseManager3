/** 0.1.0 / 23.1-19：协助人在新建、行内改、Excel 格/上传、排单 update、拖动改期改组、completeStage、删除恢复中不丢失。只用占位名。 */
import { describe, expect, it } from "vitest";
import { createWriterStore } from "./testing";
import { writeXlsx, COLS_17 } from "../xlsx-io/contract";
import { FILES } from "../repo/contract";
import { parseItem, parseTable } from "../schema/contract";
import { bcFiles, NOW_ISO, MINE, ROOT } from "../../../tests/fixtures/bc";
import type { FlowResult, Store } from "./contract";

const fixtureFiles = () => {
  const init = bcFiles();
  const people = JSON.parse(init[`${ROOT}/people.json`]!) as { people: Record<string, unknown>[] };
  people.people.push({ id: "p_jia", name: "负责人甲", aliases: ["甲"], active: true });
  people.people.push({ id: "p_yi", name: "负责人乙", aliases: ["乙"], active: true });
  init[`${ROOT}/people.json`] = JSON.stringify(people, null, 2);
  return init;
};
const base = { vaultName: "Workflow test", deviceId: "dev-test", nowIso: NOW_ISO, displayTimeZone: "America/Sao_Paulo", mine: [...MINE, "负责人甲", "负责人乙"] };
const rev = (store: Store) => store.query({ view: "options" }).revision;
const input = (work: string, helpers: readonly string[] = ["负责人乙"]) => ({
  kind: "未完事项" as const, short: "协助核", work, caseId: "recC1", primary: "工作", secondary: "甲公司事项",
  owners: ["负责人甲"], helpers: [...helpers], due: "2026-01-08T10:00:00.000+08:00", target: null as string | null,
  rhythm: "每周", status: "进行中" as const, note: "", urgent: false,
});

async function helpersOf(files: { read: (p: string) => Promise<string> }, id: string): Promise<string[]> {
  const text = await files.read(`${ROOT}/${FILES.pending.relative}`);
  const table = parseTable(text, FILES.pending.relative);
  if (!table.ok) throw new Error("pending");
  const rec = table.value.records.find((r) => r.record_id === id);
  if (!rec) throw new Error(`missing ${id}`);
  const parsed = parseItem(rec);
  if (!parsed.ok || !("recordId" in parsed.value)) throw new Error("not item");
  return [...parsed.value.helpers];
}

describe("a010 23.1-19 协助人不丢失", () => {
  it("新建、行内改、Excel 格、上传、排单 update、拖动改期改组、completeStage、删除恢复均保留协助人", async () => {
    const filesMap = fixtureFiles();
    const { store, files } = await createWriterStore(filesMap, base);

    const created = await store.apply({ kind: "item.create", expectRevision: rev(store), input: input("新建甲") });
    expect(created.ok).toBe(true);
    const id = created.ok ? created.created?.recordId : undefined;
    expect(id).toBeTruthy();
    if (!id) return;
    expect(await helpersOf(files, id)).toEqual(["负责人乙"]);

    const upd = await store.apply({ kind: "item.update", ref: { recordId: id }, expectRevision: rev(store), patch: { helpers: ["负责人乙", "负责人甲"], work: "行内改" } });
    expect(upd.ok).toBe(true);
    expect(await helpersOf(files, id)).toEqual(["负责人乙", "负责人甲"]);

    const cell = await store.apply({ kind: "item.update", ref: { recordId: id }, expectRevision: rev(store), patch: { helpers: ["负责人乙"] } });
    expect(cell.ok).toBe(true);
    expect(await helpersOf(files, id)).toEqual(["负责人乙"]);

    const xlsx = writeXlsx([{
      name: "事项",
      rows: [
        [...COLS_17],
        ["临时追加", "工作", "乙公司", "", "协助核", "上传甲", "", "每周", "2026-01-12 00:00", "未开始", "", "负责人甲", "负责人乙", "", "", "否", ""],
      ],
    }]);
    const preview = await store.previewImport(xlsx);
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    const neu = preview.value.rows.find((r) => r.status === "new" && r.input);
    expect(neu?.input?.helpers).toEqual(["负责人乙"]);
    const imported = await store.apply({
      kind: "excel.import",
      expectRevision: rev(store),
      items: [neu!.input!],
    });
    expect(imported.ok).toBe(true);
    const importId = imported.ok ? imported.imported?.[0] ?? imported.created?.recordId : undefined;
    expect(importId).toBeTruthy();
    if (importId) expect(await helpersOf(files, importId)).toEqual(["负责人乙"]);

    const orderPath = `${ROOT}/orders/gbot/2026-01-05.jsonl`;
    const order = JSON.stringify({
      schema: "bigcase-order/v1",
      order_id: "ord_help_1",
      source: "gbot",
      source_seq: 1,
      created_at: "2026-01-05T22:00:00.000+08:00",
      author: "机器人甲",
      op: "update",
      table: "未完事项管理清单",
      record_id: id,
      set: { 协助人: ["负责人甲", "负责人乙"] },
    });
    await files.write(orderPath, `${order}\n`);
    const tick = await store.tickBackground();
    expect(tick.ok).toBe(true);
    expect(await helpersOf(files, id)).toEqual(["负责人甲", "负责人乙"]);

    const moved = await store.apply({
      kind: "item.move",
      ref: { recordId: id },
      expectRevision: rev(store),
      to: { caseId: "recC1", primary: "工作", secondary: "甲公司事项" },
      due: "2026-01-09T10:00:00.000+08:00",
    });
    expect(moved.ok).toBe(true);
    expect(await helpersOf(files, id)).toEqual(["负责人甲", "负责人乙"]);

    const postponed = await store.apply({
      kind: "item.postpone",
      ref: { recordId: id },
      expectRevision: rev(store),
      due: "2026-01-10T10:00:00.000+08:00",
    });
    expect(postponed.ok).toBe(true);
    expect(await helpersOf(files, id)).toEqual(["负责人甲", "负责人乙"]);

    const staged = await store.apply({
      kind: "item.completeStage",
      ref: { recordId: id },
      expectRevision: rev(store),
      next: { rhythm: "每周", due: "2026-01-17T10:00:00.000+08:00" },
    });
    expect(staged.ok).toBe(true);
    const nextId = staged.ok ? staged.created?.recordId : undefined;
    expect(nextId).toBeTruthy();
    if (nextId) expect(await helpersOf(files, nextId)).toEqual(["负责人甲", "负责人乙"]);

    const target = nextId ?? id;
    const del = await store.apply({ kind: "item.delete", ref: { recordId: target }, expectRevision: rev(store) });
    expect(del.ok).toBe(true);
    const trashId = del.ok ? del.trashId : undefined;
    expect(trashId).toBeTruthy();
    const restored = await store.apply({ kind: "trash.restore", trashId: trashId!, expectRevision: rev(store) });
    expect(restored.ok).toBe(true);
    expect(await helpersOf(files, target)).toEqual(["负责人甲", "负责人乙"]);

    const still = (store.query({ view: "flow", who: "all", primary: "工作", priority: false, status: "open" }) as FlowResult)
      .rows.find((r) => r.recordId === target);
    expect(still?.helpers).toEqual(["负责人甲", "负责人乙"]);
  });
});
