import type { CellNav } from "./ExcelTextCell";
import { useEffect, useState, type ReactElement } from "react";
import type { ExcelCol, ExcelFilters, ExcelInput, ExcelPatch, ExcelPort, ExcelSort, ExcelVM, ExcelWrite } from "./excel-port";
import { EXCEL_COLUMNS } from "./excel-columns";
import { ExcelHeader } from "./ExcelHeader";
import { ExcelRowView } from "./ExcelRowView";
import type { ExcelWrites } from "./useExcelWrites";
import { cellKey } from "./useExcelWrites";
import { navTarget, type CellPos } from "./excel-nav";
import { pickSourceFor } from "./excel-pick";
import { EMPTY_DRAFT, NEW_ROW_ID, applyPatch, draftInput, draftRow, isEmptyDraft, missingOf, parseStored, type NewRowDraft } from "./new-row-model";
import { formatExcelDate } from "./excel-format";
import { writeControlProps } from "../shared/services";

export interface ExcelTableProps {
  vm: ExcelVM;
  sort: ExcelSort;
  filters: ExcelFilters;
  root: HTMLElement | null;
  writable: boolean;
  port: ExcelPort;
  writes: ExcelWrites;
  refresh(): void;
  /** 每次 +1 = 工具条「＋新建事项」要加新行。 */
  addSignal: number;
  onSort(s: ExcelSort): void;
  onFilter(col: ExcelCol, values: readonly string[] | null): void;
  onCreate(input: ExcelInput): Promise<ExcelWrite>;
}

export function ExcelTable(p: ExcelTableProps): ReactElement {
  const [active, setActive] = useState<CellPos | null>(null);
  const [draft, setDraft] = useState<NewRowDraft | null>(null);
  const [draftFailed, setDraftFailed] = useState<string | null>(null);
  /** 写入失败后要拿回焦点的原格；在失败那次渲染提交之后再聚焦（不在 promise 回调里直接 focus）。 */
  const [refocus, setRefocus] = useState<{ rowId: string; col: ExcelCol; seq: number } | null>(null);

  useEffect(() => {
    if (!refocus) return;
    const scope: ParentNode = p.root ?? document;
    const tr = Array.from(scope.querySelectorAll<HTMLElement>("tr.bcm2-xl-row")).find((el) => el.dataset.recordId === refocus.rowId);
    tr?.querySelector<HTMLElement>(`td[data-col="${refocus.col}"]`)?.focus();
  }, [refocus, p.root]);

  const addRow = (): void => {
    if (draft === null) setDraft(EMPTY_DRAFT);
    setActive({ rowId: NEW_ROW_ID, col: "short" });
  };

  useEffect(() => {
    if (p.addSignal > 0) addRow();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only p.addSignal should add a row; addRow identity must not retrigger
  }, [p.addSignal]);

  const commit = (rowId: string, col: ExcelCol, patch: ExcelPatch): void => {
    if (rowId === NEW_ROW_ID) {
      const next = applyPatch(draft ?? EMPTY_DRAFT, patch, p.vm.options.cases);
      setDraft(next);
      if (Object.keys(missingOf(next)).length === 0) {
        void p.onCreate(draftInput(next)).then((w) => {
          if (w.ok) {
            setDraft(null);
            setDraftFailed(null);
            setActive(null);
          } else {
            setDraftFailed(w.message);
          }
        });
      }
    } else {
      void p.writes.write(rowId, col, patch).then((ok) => {
        if (ok) return;
        // 0.0.7：写入失败 → 焦点回到原格（不跳到下一格/下一行），失败标记留在该行；0.0.8：提交后再聚焦
        setActive(null);
        setRefocus((cur) => ({ rowId, col, seq: (cur?.seq ?? 0) + 1 }));
      });
    }
  };

  const activate = (rowId: string, col: ExcelCol | null): void => {
    if (col === null) {
      if (rowId === NEW_ROW_ID && draft && isEmptyDraft(draft)) setDraft(null);
      setActive((cur) => (cur && cur.rowId === rowId ? null : cur));
    } else {
      setActive({ rowId, col });
    }
  };

  const rows = p.vm.rows;
  const rowIds = [...rows.map((r) => r.recordId), ...(draft ? [NEW_ROW_ID] : [])];
  const cols = EXCEL_COLUMNS.map((c) => c.col);

  const onNav = (rowId: string, col: ExcelCol, dir: CellNav): void => {
    setActive(navTarget(rowIds, cols, { rowId, col }, dir));
  };

  const pickPatch = (col: ExcelCol, v: string): ExcelPatch => {
    if (col === "caseName") return { caseId: v || null };
    if (col === "secondary") return { secondary: v };
    if (col === "short") return { short: v };
    return {};
  };

  const labelOf = (col: ExcelCol, v: string): string => {
    if (col === "target" || col === "due") return formatExcelDate(parseStored(v.replace(" ", "T")));
    return v;
  };

  const filtered = Object.values(p.filters).some((v) => (v?.length ?? 0) > 0);
  const { total, visible, botsHidden } = p.vm.counts;

  return (
    <>
      <div className="bcm2-xl-scroll">
        <table className="bcm2-xl-table">
          <ExcelHeader
            sort={p.sort}
            filters={p.filters}
            facets={p.vm.facets}
            root={p.root}
            labelOf={labelOf}
            onSort={p.onSort}
            onFilter={p.onFilter}
          />
          <tbody>
            {rows.map((row) => {
              const id = row.recordId;
              return (
                <ExcelRowView
                  key={id}
                  row={row}
                  isNew={false}
                  writable={p.writable}
                  root={p.root}
                  active={active?.rowId === id ? active.col : null}
                  busy={p.writes.busyIds.has(id)}
                  failed={p.writes.failed.get(id) ?? null}
                  cellError={(col) => p.writes.cellErrors.get(cellKey(id, col)) ?? null}
                  pickSource={(col) =>
                    pickSourceFor(row, col, {
                      port: p.port,
                      options: p.vm.options,
                      refresh: p.refresh,
                      pick: (c, v) => commit(id, c, pickPatch(c, v)),
                    })
                  }
                  onActivate={(col) => activate(id, col)}
                  onNav={(col, dir) => onNav(id, col, dir)}
                  onCommit={(col, patch) => commit(id, col, patch)}
                  onDelete={() => void p.writes.remove(id)}
                  onRetry={() => p.writes.retry(id)}
                />
              );
            })}
            {draft ? (
              <ExcelRowView
                key={NEW_ROW_ID}
                row={draftRow(draft, p.vm.options.cases)}
                isNew={true}
                writable={p.writable}
                root={p.root}
                active={active?.rowId === NEW_ROW_ID ? active.col : null}
                busy={false}
                failed={draftFailed}
                cellError={(col) => (draft ? missingOf(draft)[col] ?? null : null)}
                pickSource={(col) =>
                  pickSourceFor(draftRow(draft, p.vm.options.cases), col, {
                    port: p.port,
                    options: p.vm.options,
                    refresh: p.refresh,
                    pick: (c, v) => commit(NEW_ROW_ID, c, pickPatch(c, v)),
                  })
                }
                onActivate={(col) => activate(NEW_ROW_ID, col)}
                onNav={(col, dir) => onNav(NEW_ROW_ID, col, dir)}
                onCommit={(col, patch) => commit(NEW_ROW_ID, col, patch)}
                onDelete={() => setDraft(null)}
                onRetry={() => {
                  if (!draft) return;
                  void p.onCreate(draftInput(draft)).then((w) => {
                    if (w.ok) {
                      setDraft(null);
                      setDraftFailed(null);
                      setActive(null);
                    } else {
                      setDraftFailed(w.message);
                    }
                  });
                }}
              />
            ) : null}
            {rows.length === 0 && !draft ? (
              <tr className="bcm2-xl-empty">
                <td colSpan={14}>没有符合条件的事项</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className="bcm2-xl-foot">
        <button type="button" className="bcm2-xl-add" {...writeControlProps(p.writable)} onClick={addRow}>
          ＋添加一行
        </button>
        <span className="bcm2-xl-count">{filtered ? `已筛选 ${visible} / ${total} 条` : `${visible} 条`}</span>
        {botsHidden > 0 ? <span className="bcm2-xl-bots">{`另有 ${botsHidden} 条仅机器人负责，未列出`}</span> : null}
      </div>
    </>
  );
}
