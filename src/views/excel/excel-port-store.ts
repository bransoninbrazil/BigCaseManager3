import type { ApplyResult, Op, Options, Store } from "../../modules/store/contract";
import type { ErrorTextCode } from "../shared/services";
import type { ExcelInput, ExcelPatch, ExcelPort, ExcelQuery, ExcelVM, ExcelWrite } from "./excel-port";

type OmitRev<T> = T extends unknown ? Omit<T, "expectRevision"> : never;
type OpInput = OmitRev<Op>;

/** 校验类错误：数据层没给 field 时也落在正在编辑的格上（如清空节奏且 due 空 → due_required）。 */
const CELL_CODES: ReadonlySet<string> = new Set(["due_required", "invalid_time", "invalid_abbr", "case_labels_locked"]);

export function createStoreExcelPort(store: Store, errorText: (e: { code: ErrorTextCode }) => string): ExcelPort {
  let revision = 0;
  const run = (op: OpInput): Promise<ApplyResult> => store.apply({ ...op, expectRevision: revision } as Op);

  const toWrite = (res: ApplyResult, recordId?: string, undo?: () => Promise<ExcelWrite>): ExcelWrite => {
    if (!res.ok) {
      const field = res.error.field ?? (CELL_CODES.has(res.error.code) ? res.error.code : null);
      return { ok: false, message: errorText(res.error), field };
    }
    const notices = (res.notices ?? []).map((n) => n.code);
    const out: ExcelWrite = { ok: true, notices };
    if (recordId !== undefined) out.recordId = recordId;
    if (undo !== undefined) out.undo = undo;
    return out;
  };

  const load = (q: ExcelQuery): ExcelVM => {
    const r = store.query({ view: "excel", ...q });
    revision = r.revision;
    return { rows: r.rows, counts: r.counts, facets: r.facets, options: r.options, revision: r.revision };
  };

  const subscribe = (listener: () => void): (() => void) => store.subscribe(() => listener());

  const create = async (input: ExcelInput): Promise<ExcelWrite> => {
    const res = await run({ kind: "item.create", input });
    const recordId = res.ok ? res.created?.recordId : undefined;
    const undo = recordId !== undefined ? () => remove(recordId) : undefined;
    return toWrite(res, recordId, undo);
  };

  const doUpdate = async (recordId: string, patch: ExcelPatch, isUndo: boolean): Promise<ExcelWrite> => {
    const res = await run({ kind: "item.update", ref: { recordId }, patch });
    if (isUndo && !res.ok && res.error.code === "unchanged") return { ok: true, notices: [] };
    let undo: (() => Promise<ExcelWrite>) | undefined;
    if (res.ok && res.previous?.item) {
      const { recordId: _r, ...full } = res.previous.item;
      let prev: ExcelPatch = full;
      const caseChanged = patch.caseId !== undefined && patch.caseId !== full.caseId;
      if (full.caseId !== null && !caseChanged) {
        const { primary: _p, secondary: _s, ...rest } = full;
        prev = rest;
      }
      undo = () => doUpdate(recordId, prev, true);
    }
    return toWrite(res, undefined, undo);
  };

  const update = (recordId: string, patch: ExcelPatch): Promise<ExcelWrite> => doUpdate(recordId, patch, false);

  const remove = async (recordId: string): Promise<ExcelWrite> => {
    const res = await run({ kind: "item.delete", ref: { recordId } });
    const trashId = res.ok ? res.trashId : undefined;
    const undo =
      trashId !== undefined
        ? async (): Promise<ExcelWrite> => {
            const restored = await run({ kind: "trash.restore", trashId });
            return toWrite(restored);
          }
        : undefined;
    return toWrite(res, undefined, undo);
  };

  const createCase = async (name: string, primary: string, secondary: string): Promise<ExcelWrite> => {
    const res = await run({ kind: "case.create", input: { name, primary, secondary } });
    const recordId = res.ok ? res.created?.caseId : undefined;
    return toWrite(res, recordId);
  };

  const createSecondary = async (primary: string, name: string): Promise<ExcelWrite> => {
    const res = await run({ kind: "catalog.secondary.create", primary, name });
    return toWrite(res, name);
  };

  const createAbbr = async (caseId: string | null, name: string): Promise<ExcelWrite> => {
    const res = await run({ kind: "catalog.abbr.create", caseId, name });
    return toWrite(res, name);
  };

  const abbrsOf = (caseId: string | null): readonly string[] =>
    store.query({ view: "options", caseId }).options.abbrs;

  const optionsFor = (primary: string | null, secondary: string | null): Options =>
    store.query({ view: "options", primary, secondary }).options;

  return {
    optionsFor,
    load,
    subscribe,
    create,
    update,
    remove,
    createCase,
    createSecondary,
    createAbbr,
    abbrsOf,
  };
}
