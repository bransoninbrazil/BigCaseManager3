import type { ReactElement, ReactNode } from "react";
import type { ExcelCol, ExcelPatch, ExcelRowVM } from "./excel-port";
import { EXCEL_COLUMNS } from "./excel-columns";
import { MOBILE_PENDING_TAG, useMobilePending } from "../shared/pending-marks";
import {
  CASE_LOCKED_TEXT,
  cellText,
  commitCell,
  commitDue,
  commitPeople,
  labelsLocked,
  rhythmHintOf,
} from "./excel-cell-model";
import { ExcelTextCell, type CellNav } from "./ExcelTextCell";
import { ExcelPickCell } from "./ExcelPickCell";
import { ExcelDateCell } from "./ExcelDateCell";
import type { CellOption } from "./CellOptions";
import { primaryColorStyle } from "../shared/color-style";

type PlainCol = Exclude<ExcelCol, "due" | "owners" | "helpers">;
function isPlainCol(c: ExcelCol): c is PlainCol {
  return c !== "due" && c !== "owners" && c !== "helpers";
}

export interface PickSource {
  options: readonly CellOption[];
  selected: readonly string[];
  newLabel?: string;
  createBlocked?: string | null;
  onCreate?(name: string): Promise<string | null>;
  /** 选人格：点选后的新名单（人员切换、分组展开成员）。 */
  toggle?(value: string): string[];
}

export interface ExcelRowViewProps {
  row: ExcelRowVM;
  isNew: boolean;
  writable: boolean;
  root: HTMLElement | null;
  active: ExcelCol | null;
  busy: boolean;
  failed: string | null;
  cellError(col: ExcelCol): string | null;
  /** 只对当前打开的下拉格调用。 */
  pickSource(col: ExcelCol): PickSource;
  onActivate(col: ExcelCol | null): void;
  onNav(col: ExcelCol, dir: CellNav): void;
  onCommit(col: ExcelCol, patch: ExcelPatch): void;
  onDelete(): void;
  onRetry(): void;
}

export function ExcelRowView(p: ExcelRowViewProps): ReactElement {
  const { row } = p;
  // 0.0.8：手机已排单、写入设备尚未处理
  const pendingMobile = useMobilePending(row.recordId);
  const close = (): void => p.onActivate(null);

  const extra: ReactNode =
    p.busy ? (
      <span className="bcm2-xl-state" data-state="saving">
        保存中
      </span>
    ) : p.failed ? (
      <>
        <span className="bcm2-xl-state" data-state="failed" title={p.failed}>
          失败
        </span>
        <button type="button" className="bcm2-xl-retry" onClick={p.onRetry}>
          重试
        </button>
      </>
    ) : null;

  const renderCell = (c: (typeof EXCEL_COLUMNS)[number]): ReactElement => {
    const col = c.col;
    const open = p.active === col;
    const err = p.cellError(col);

    if (c.editor === "text" || c.editor === "note") {
      return (
        <ExcelTextCell
          key={col}
          col={col}
          freeze={c.freeze}
          value={cellText(row, col)}
          multiline={c.editor === "note"}
          hint={col === "rhythm" ? rhythmHintOf(row) : null}
          editing={open}
          writable={p.writable}
          error={err}
          validate={(v: string): string | null => {
            const r = isPlainCol(col) ? commitCell(col, v) : null;
            return !r || r.ok ? null : r.message;
          }}
          onStart={() => p.onActivate(col)}
          onExit={close}
          onCommit={(v: string) => {
            const r = isPlainCol(col) ? commitCell(col, v) : null;
            if (r?.ok) p.onCommit(col, r.patch);
          }}
          onNav={(d: CellNav) => p.onNav(col, d)}
          extra={col === "work" ? extra : undefined}
        />
      );
    }

    if (c.editor === "date" || c.editor === "dateTime") {
      return (
        <ExcelDateCell
          key={col}
          col={col}
          freeze={c.freeze}
          value={col === "target" ? row.target : row.due}
          withTime={c.editor === "dateTime"}
          open={open}
          writable={p.writable}
          root={p.root}
          error={err}
          onOpen={() => p.onActivate(col)}
          onClose={close}
          onCommit={(d, t): string | null => {
            const r = col === "due" ? commitDue(d, t) : commitCell("target", d);
            if (!r.ok) return r.message;
            p.onCommit(col, r.patch);
            close();
            return null;
          }}
        />
      );
    }

    const src: PickSource = open ? p.pickSource(col) : { options: [], selected: [] };
    return (
      <ExcelPickCell
        key={col}
        col={col}
        freeze={c.freeze}
        text={cellText(row, col)}
        label={c.label}
        open={open}
        writable={p.writable}
        root={p.root}
        error={err}
        locked={labelsLocked(row, col) ? CASE_LOCKED_TEXT : null}
        options={src.options}
        selected={src.selected}
        multi={c.editor === "helpers" || c.editor === "owner"}
        newLabel={src.newLabel}
        createBlocked={src.createBlocked}
        onCreate={src.onCreate}
        onOpen={() => p.onActivate(col)}
        onClose={close}
        onPick={(v: string) => {
          if (col === "owners" || col === "helpers") {
            const r = commitPeople(col, src.toggle ? src.toggle(v) : [...row[col], v]);
            if (r.ok) p.onCommit(col, r.patch);
            return;
          }
          const r = isPlainCol(col) ? commitCell(col, v) : null;
          if (r?.ok) p.onCommit(col, r.patch);
          close();
        }}
      />
    );
  };

  return (
    <tr
      className="bcm2-xl-row"
      data-record-id={row.recordId}
      data-kind={row.kind}
      data-new={p.isNew ? "true" : undefined}
      data-faded={row.faded ? "true" : undefined}
      data-cancelled={row.cancelled ? "true" : undefined}
      data-state={p.busy ? "saving" : p.failed ? "failed" : undefined}
      data-pending={pendingMobile ? "mobile" : undefined}
      {...(primaryColorStyle(row.colorKey) ?? {})}
    >
      <th scope="row" className="bcm2-xl-rowhead" data-freeze="both">
        <i className="bcm2-bar" aria-hidden="true" />
        {p.isNew ? (
          <button type="button" className="bcm2-xl-discard" onClick={p.onDelete}>
            丢弃
          </button>
        ) : (
          <button
            type="button"
            className="bcm2-xl-del"
            aria-label="删除此行"
            disabled={!p.writable || p.busy}
            onClick={p.onDelete}
          >
            删除
          </button>
        )}
        {pendingMobile ? <span className="bcm2-pending-tag" data-source="mobile">{MOBILE_PENDING_TAG}</span> : null}
      </th>
      {EXCEL_COLUMNS.map(renderCell)}
    </tr>
  );
}
