import type { ReactElement, ReactNode } from "react";
import type { ItemRow } from "../../../modules/store/contract";
import type { TimezonePort } from "../../../modules/timezone/contract";
import type { TodayUndatedVM } from "../today-port";
import { TodayGroup } from "./TodayGroup";
import { ItemRow as ItemRowView } from "../../flow/blocks/ItemRow";
import { writeControlProps } from "../../shared/services";

export const UNDATED_TITLE = "全部（无完成时间预期）";

export interface TodayUndatedProps {
  undated: TodayUndatedVM;
  clock: TimezonePort;
  tz: string;
  writable: boolean;
  leavingIds: ReadonlySet<string>;
  savingIds: ReadonlySet<string>;
  editingId: string | null;
  onToggleItem(row: ItemRow): void;
  onEditItem(row: ItemRow): void;
  renderEdit(row: ItemRow): ReactNode;
}

export function TodayUndated(props: TodayUndatedProps): ReactElement {
  const { undated, clock, tz, writable, leavingIds, savingIds, editingId, onToggleItem, onEditItem, renderEdit } = props;
  const write = writeControlProps(writable);
  return (
    <section className="bcm2-today-undated" aria-labelledby="bcm2-today-undated-title">
      <header className="bcm2-today-card-head">
        <h3 className="bcm2-today-card-title" id="bcm2-today-undated-title">{UNDATED_TITLE}</h3>
        <span className="bcm2-count">{undated.count}</span>
      </header>
      <div className="bcm2-today-card-body">
        {undated.count === 0 ? <p className="bcm2-today-empty">暂无</p> : undated.groups.map((g) => (
          <TodayGroup key={g.key} primary={g.primary} secondary={g.secondary} colorKey={g.colorKey} count={g.rows.length}>
            {g.rows.map((row) => (
              <div className="bcm2-row-wrap" key={row.recordId}>
                <ItemRowView row={row} clock={clock} tz={tz} saving={savingIds.has(row.recordId)} failed={false}
                  leaving={leavingIds.has(row.recordId)} writable={writable} errorMessage={null}
                  expanded={editingId === row.recordId} onToggle={() => onToggleItem(row)} onRetry={() => {}} onEdit={() => onEditItem(row)} />
                <div className="bcm2-today-row-tools">
                  <button type="button" className="bcm2-icon" data-role="edit" aria-label="编辑" {...write} onClick={() => onEditItem(row)} />
                </div>
                {editingId === row.recordId ? renderEdit(row) : null}
              </div>
            ))}
          </TodayGroup>
        ))}
      </div>
    </section>
  );
}
