/** 0.0.7：确认上传共用一份 Draft，经已有 item.create 校验写入，单事务。中途失败由 plan 整单抛出。 */
import type { Op } from "../../store/contract";
import type { Draft, PlanOutcome, Rec } from "./plan-shared";
import { fail, nodeOf, numberingPool } from "./plan-shared";
import { allocateNumber } from "./number";
import { markIfAbbrOnly, titleOf, validate } from "./plan-item-title";
import { columnsOf, statusColumns } from "./plan-items";

type OpOf<K extends Op["kind"]> = Extract<Op, { kind: K }>;

export function planExcelImport(draft: Draft, op: OpOf<"excel.import">): PlanOutcome {
  if (op.items.length === 0) fail("import_has_errors");
  const seen = new Set<string>();
  const created: string[] = [];
  const doc = draft.pending();
  const now = draft.ctx.clock.storageIso(draft.ctx.now);
  for (const input of op.items) {
    const v = validate(draft, input, true);
    const name = titleOf(input.short, input.work);
    const caseKey = `${input.caseId ?? ""}\0${name}`;
    if (seen.has(caseKey)) fail("import_has_errors");
    const exists = doc.records.some((r) => {
      const title = typeof r["标题"] === "string" ? r["标题"] : "";
      const recCase = Array.isArray(r["父事项"]) && r["父事项"][0] && typeof r["父事项"][0] === "object"
        ? String((r["父事项"][0] as { id?: unknown }).id ?? "")
        : "";
      const archived = r["archived"] === true;
      return !archived && title === name && recCase === (input.caseId ?? "");
    });
    if (exists) fail("import_has_errors");
    seen.add(caseKey);
    const code = nodeOf(draft, v.primary).code;
    const number = code === "" && v.caseNumber === null ? "" : allocateNumber(numberingPool(draft), code, v.caseNumber);
    const recordId = draft.ctx.ids.createId();
    const rec: Rec = Object.assign({ record_id: recordId }, columnsOf(input, v), { 事项编号: number, 层级: ["事项"] },
      statusColumns(input.status, input.urgent, null, now), { 创建时间: now, archived: false });
    doc.records.push(rec);
    draft.touch("pending");
    markIfAbbrOnly(draft, recordId, input.short, input.work);
    created.push(recordId);
  }
  const batch = draft.batch({
    type: "create",
    before: {},
    after: { count: created.length },
    extra: { action: "excel.import", item_ids: created },
  });
  return { ok: true, batch, extras: { imported: created, created: { recordId: created[0]! } } };
}

