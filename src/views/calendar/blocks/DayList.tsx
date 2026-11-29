import type { ReactElement, ReactNode } from "react";
import type { CaseRow, ItemRow } from "../../../modules/store/contract";
import type { TimezonePort } from "../../../modules/timezone/contract";
import type { ZoneLocal } from "../../shared/zone-local";
import type { CalendarDayListVM, CalendarFixedVM } from "../calendar-port";
import { UPPER_TITLE, NOT_TODAY_TITLE, bottomTitle } from "../calendar-layout";
import { ItemRow as ItemRowView } from "../../flow/blocks/ItemRow";
import { BottomSection } from "../../today/blocks/BottomSection";
import { FixedRow } from "../../today/blocks/FixedRow";
import { ITEM_DRAG_TYPE } from "../../today/blocks/TodayCard";
import { writeControlProps } from "../../shared/services";
import { primaryColorStyle } from "../../shared/color-style";

export type DayListTab = "open" | "done";

export interface DayListProps {
  list: CalendarDayListVM;
  isToday: boolean;
  tab: DayListTab;
  onTab(tab: DayListTab): void;
  collapsed: boolean;
  onToggleBottom(): void;
  /** 下区收起时显示的「下一个 HH:mm」。 */
  nextTime: string | null;
  /** 动作时区与页头不同时：地名 + 设备当地时刻，否则 null（交给 FixedRow 时区列）。 */
  zoneOf(r: { time: string | null; zone: string | null }): ZoneLocal | null;
  clock: TimezonePort;
  tz: string;
  writable: boolean;
  dragEnabled: boolean;
  busyIds: ReadonlySet<string>;
  leavingIds: ReadonlySet<string>;
  failedIds: ReadonlySet<string>;
  errorOf(recordId: string): string | null;
  editingId: string | null;
  onToggleItem(row: ItemRow): void;
  onEditItem(row: ItemRow): void;
  onDeleteItem(row: ItemRow): void;
  onRetryItem(row: ItemRow): void;
  onRetryCase(caseId: string): void;
  onCheckFixed(row: CalendarFixedVM): void;
  onSkipFixed(row: CalendarFixedVM): void;
  onOpenRoutine(row: CalendarFixedVM): void;
  renderEdit(row: ItemRow): ReactNode;
}

export function DayList(props: DayListProps): ReactElement {
  const {
    list,
    isToday,
    tab,
    onTab,
    collapsed,
    onToggleBottom,
    nextTime,
    zoneOf,
    clock,
    tz,
    writable,
    dragEnabled,
    busyIds,
    leavingIds,
    failedIds,
    errorOf,
    editingId,
    onToggleItem,
    onEditItem,
    onDeleteItem,
    onRetryItem,
    onRetryCase,
    onCheckFixed,
    onSkipFixed,
    onOpenRoutine,
    renderEdit,
  } = props;

  const part = tab === "open" ? list.open : list.done;
  const write = writeControlProps(writable);

  const renderItem = (row: ItemRow): ReactElement => (
    <div className="bcm2-row-wrap" key={row.recordId}>
      <ItemRowView
        row={row}
        clock={clock}
        tz={tz}
        saving={busyIds.has(row.recordId)}
        failed={failedIds.has(row.recordId)}
        leaving={leavingIds.has(row.recordId)}
        writable={writable}
        errorMessage={errorOf(row.recordId)}
        expanded={editingId === row.recordId}
        onToggle={() => onToggleItem(row)}
        onRetry={() => onRetryItem(row)}
        onEdit={() => onEditItem(row)}
      />
      <div className="bcm2-cal-row-tools">
        <span className="bcm2-cal-src" data-src={row.kind === "临时追加" ? "temp" : "item"}>
          {row.kind}
        </span>
        <button
          type="button"
          className="bcm2-icon"
          data-role="edit"
          aria-label="编辑"
          {...write}
          onClick={() => onEditItem(row)}
        />
        {tab === "open" ? (
          <button
            type="button"
            className="bcm2-icon"
            data-role="delete"
            aria-label="删除（进回收站）"
            {...write}
            onClick={() => onDeleteItem(row)}
          />
        ) : null}
        {tab === "open" && dragEnabled ? (
          <button
            type="button"
            className="bcm2-icon"
            data-role="drag"
            aria-label="拖到某天改日期"
            {...write}
            draggable={!write.disabled}
            onDragStart={(e) => {
              e.dataTransfer.setData(ITEM_DRAG_TYPE, row.recordId);
              e.dataTransfer.effectAllowed = "move";
            }}
          />
        ) : null}
      </div>
      {editingId === row.recordId ? renderEdit(row) : null}
    </div>
  );

  const renderCase = (c: CaseRow): ReactElement => {
    const err = errorOf(c.caseId);
    return (
      <div className="bcm2-row-wrap" key={`case-${c.caseId}`}>
        <article
          className="bcm2-row bcm2-cal-case"
          data-case-id={c.caseId}
          data-state={busyIds.has(c.caseId) ? "saving" : failedIds.has(c.caseId) ? "failed" : "open"}
          data-color-key={c.colorKey || undefined}
          {...(primaryColorStyle(c.colorKey) ?? {})}
        >
          <span className="bcm2-cal-src" data-src="case">
            大事项
          </span>
          <span className="bcm2-cal-case-title">{c.name}</span>
          {c.due && c.due.includes("T") ? (
            <time className="bcm2-cal-case-time">{clock.formatLocal(c.due, tz, "time")}</time>
          ) : null}
          {failedIds.has(c.caseId) ? (
            <span className="bcm2-failed">
              {err ?? "失败"}
              <button type="button" className="bcm2-retry" onClick={() => onRetryCase(c.caseId)}>
                重试
              </button>
            </span>
          ) : null}
        </article>
        {tab === "open" && dragEnabled ? (
          <div className="bcm2-cal-row-tools">
            <button
              type="button"
              className="bcm2-icon"
              data-role="drag"
              aria-label="拖到某天改日期"
              {...write}
              draggable={!write.disabled}
              onDragStart={(e) => {
                e.dataTransfer.setData(ITEM_DRAG_TYPE, c.caseId);
                e.dataTransfer.effectAllowed = "move";
              }}
            />
          </div>
        ) : null}
      </div>
    );
  };

  const renderFixed = (row: CalendarFixedVM): ReactElement => (
    <div className="bcm2-row-wrap" key={row.rowId}>
      <FixedRow
        row={row}
        writable={writable}
        busy={busyIds.has(row.rowId)}
        onCheck={() => onCheckFixed(row)}
        onSkip={tab === "open" ? () => onSkipFixed(row) : undefined}
        lockedTitle={(row.checkable ?? isToday) ? undefined : NOT_TODAY_TITLE}
        zoneLocal={zoneOf(row)}
        onEdit={() => onOpenRoutine(row)}
      />
      <div className="bcm2-cal-fixed-meta">
        <span className="bcm2-cal-src" data-src={row.kind}>
          {row.kind === "routine" ? "例行" : "日常"}
        </span>
        {row.rule ? <span className="bcm2-cal-fixed-rule">{row.rule}</span> : null}
        {row.startDay ? <span className="bcm2-cal-fixed-start">起 {row.startDay}</span> : null}
        {row.kind === "routine" ? (
          <button type="button" className="bcm2-cal-goto" onClick={() => onOpenRoutine(row)}>
            去例行页
          </button>
        ) : null}
      </div>
    </div>
  );

  return (
    <section
      className="bcm2-cal-list"
      data-day={list.day}
      data-tab={tab}
      aria-label={`${list.day} 当天列表`}
    >
      <header className="bcm2-cal-list-head">
        <h3 className="bcm2-cal-list-day">{list.day}</h3>
        <div className="bcm2-seg" data-role="list-tab" role="group" aria-label="未完成/已完成">
          <button
            type="button"
            className="bcm2-seg-btn"
            data-value="open"
            aria-pressed={tab === "open"}
            onClick={() => onTab("open")}
          >
            未完成
            <span className="bcm2-count">{list.counts ? list.counts.open : list.open.items.length + list.open.fixed.length}</span>
          </button>
          <button
            type="button"
            className="bcm2-seg-btn"
            data-value="done"
            aria-pressed={tab === "done"}
            onClick={() => onTab("done")}
          >
            已完成
            <span className="bcm2-count">{list.counts ? list.counts.done : list.done.items.length + list.done.fixed.length}</span>
          </button>
        </div>
      </header>
      <section className="bcm2-cal-upper">
        <h4 className="bcm2-cal-upper-title">
          {UPPER_TITLE}
          <span className="bcm2-count">{part.items.length + (part.cases?.length ?? 0)}</span>
        </h4>
        <div className="bcm2-rows">
          {part.items.length === 0 && (part.cases?.length ?? 0) === 0 ? (
            <p className="bcm2-placeholder">没有事项</p>
          ) : (
            part.items.map(renderItem)
          )}
        </div>
        {(part.cases?.length ?? 0) > 0 ? (
          <div className="bcm2-rows bcm2-cal-cases" data-part="cases" aria-label="大事项">
            {(part.cases ?? []).map(renderCase)}
          </div>
        ) : null}
      </section>
      <BottomSection
        title={bottomTitle(collapsed, nextTime)}
        count={part.fixed.length}
        collapsed={collapsed}
        onToggle={onToggleBottom}
      >
        {part.fixed.map(renderFixed)}
      </BottomSection>
    </section>
  );
}
