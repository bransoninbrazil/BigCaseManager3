import { useState, type ReactElement, type ReactNode } from "react";
import type { ItemRow } from "../../../modules/store/contract";
import type { TimezonePort } from "../../../modules/timezone/contract";
import { TODAY_BUCKETS, dropHint, dropMessage } from "../today-layout";
import type { TodayDropTarget } from "../today-layout";
import type { TodayCardVM } from "../today-port";
import { TodayCard, ITEM_DRAG_TYPE } from "./TodayCard";
import { TodayGroup } from "./TodayGroup";
import { ItemRow as ItemRowView } from "../../flow/blocks/ItemRow";
import { useServices, writeControlProps, READONLY_WRITE_TITLE } from "../../shared/services";

export interface TodayCardsProps {
  cards: readonly TodayCardVM[];
  clock: TimezonePort;
  tz: string;
  writable: boolean;
  dragEnabled: boolean;
  leavingIds: ReadonlySet<string>;
  savingIds: ReadonlySet<string>;
  editingId: string | null;
  onToggleItem(row: ItemRow): void;
  onEditItem(row: ItemRow): void;
  onDrop(target: TodayDropTarget, recordId: string): void;
  renderEdit(row: ItemRow): ReactNode;
}

export function TodayCards(props: TodayCardsProps): ReactElement {
  const { cards, clock, tz, writable, dragEnabled, leavingIds, savingIds, editingId, onToggleItem, onEditItem, onDrop, renderEdit } = props;
  const { errorText } = useServices();
  const write = writeControlProps(writable);
  // 正在拖的「未完事项」的源组；拖到别的二级要解挂，会 case_required，拖放时就拒
  const [needsCase, setNeedsCase] = useState<{ primary: string; secondary: string } | null>(null);
  return (
    <div className="bcm2-today-cards">
      {TODAY_BUCKETS.map((meta) => {
        const card = cards.find((c) => c.bucket === meta.key);
        const groups = card?.groups ?? [];
        const denied = meta.key === "overdue" || !writable;
        return (
          <TodayCard
            key={meta.key}
            bucket={meta.key}
            title={meta.title}
            count={card?.count ?? 0}
            dropDenied={denied}
            denyHint={meta.key === "overdue" ? dropHint("overdue") : !writable ? READONLY_WRITE_TITLE : undefined}
            denyTitle={meta.key === "overdue" ? errorText({ code: "overdue_drop" }) : undefined}
            onDropItem={(id) => onDrop({ type: "bucket", bucket: meta.key }, id)}
          >
            {groups.map((g) => (
              <TodayGroup
                key={g.key}
                primary={g.primary}
                secondary={g.secondary}
                colorKey={g.colorKey}
                count={g.rows.length}
                dropDenied={denied || (needsCase !== null && (needsCase.primary !== g.primary || needsCase.secondary !== g.secondary))}
                denyHint={meta.key === "overdue" ? dropHint("overdue") : !writable ? READONLY_WRITE_TITLE : dropHint("case_required")}
                denyTitle={meta.key === "overdue" ? errorText({ code: "overdue_drop" }) : !writable ? READONLY_WRITE_TITLE : dropMessage("case_required")}
                onDropItem={(id) => onDrop({ type: "group", bucket: meta.key, primary: g.primary, secondary: g.secondary }, id)}
              >
                {g.rows.map((row) => (
                  <div className="bcm2-row-wrap" key={row.recordId}>
                    <ItemRowView
                      row={row}
                      clock={clock}
                      tz={tz}
                      saving={savingIds.has(row.recordId)}
                      failed={false}
                      leaving={leavingIds.has(row.recordId)}
                      writable={writable}
                      errorMessage={null}
                      expanded={editingId === row.recordId}
                      onToggle={() => onToggleItem(row)}
                      onRetry={() => {}}
                      onEdit={() => onEditItem(row)}
                    />
                    <div className="bcm2-today-row-tools">
                      <button type="button" className="bcm2-icon" data-role="edit" aria-label="编辑" {...write} onClick={() => onEditItem(row)} />
                      {dragEnabled ? (
                        <button
                          type="button"
                          className="bcm2-icon"
                          data-role="drag"
                          aria-label="拖动改期或改分组"
                          {...write}
                          draggable={!write.disabled}
                          onDragStart={(e) => {
                            e.dataTransfer.setData(ITEM_DRAG_TYPE, row.recordId);
                            e.dataTransfer.effectAllowed = "move";
                            e.currentTarget.closest(".bcm2-row-wrap")?.querySelector(":scope > article.bcm2-row")?.setAttribute("data-dragging", "source");
                            setNeedsCase(row.kind === "未完事项" ? { primary: g.primary, secondary: g.secondary } : null);
                          }}
                          onDragEnd={(e) => {
                            e.currentTarget.closest(".bcm2-row-wrap")?.querySelector(":scope > article.bcm2-row")?.removeAttribute("data-dragging");
                            setNeedsCase(null);
                          }}
                        />
                      ) : null}
                    </div>
                    {editingId === row.recordId ? renderEdit(row) : null}
                  </div>
                ))}
              </TodayGroup>
            ))}
          </TodayCard>
        );
      })}
    </div>
  );
}
