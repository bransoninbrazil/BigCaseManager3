import { useEffect, useState, type CSSProperties, type DragEvent, type ReactElement, type ReactNode } from "react";
import type { CalendarDay, CalendarMode, CalendarScale } from "../contract";
import { CALENDAR_FOLD_AT, CALENDAR_SCROLL_AT, WEEKDAY_LABELS } from "./constants";

export interface CalendarGridProps {
  mode: CalendarMode;
  scale: CalendarScale;
  weeks: readonly (readonly CalendarDay[])[];
  /** 当前拉长的那一格（同一时间只一格），null = 都没拉长。 */
  expandedDay: string | null;
  /** 当天列表正在显示的那天（高亮）。 */
  selectedDay: string | null;
  /** 该格要显示的条目（已带 key 的节点，顺序即显示顺序）。 */
  itemsOf(day: string): readonly ReactNode[];
  /** 格子右上角（例行圆点），无则 null。 */
  cornerOf?(day: string): ReactNode;
  onExpand(day: string | null): void;
  onSelect(day: string): void;
  /** 接受拖放的 dataTransfer 类型（如 "text/bcm2-item"）；不给 = 不接拖放。 */
  dropType?: string;
  onDropData?(day: string, data: string): void;
  /** 窄屏周视图竖排：每天一行（rowheader 星期 + gridcell），不靠 display:contents。 */
  stacked?: boolean;
}

export function CalendarGrid(props: CalendarGridProps): ReactElement {
  const { mode, scale, weeks, expandedDay, selectedDay, itemsOf, cornerOf, onExpand, onSelect, dropType, onDropData, stacked } = props;
  const [dropOver, setDropOver] = useState<string | null>(null);
  const dragEnabled = dropType !== undefined && onDropData !== undefined;

  useEffect(() => {
    if (dropOver === null) {
      return;
    }
    const clear = (): void => setDropOver(null);
    document.addEventListener("dragend", clear, true);
    document.addEventListener("drop", clear, true);
    return () => {
      document.removeEventListener("dragend", clear, true);
      document.removeEventListener("drop", clear, true);
    };
  }, [dropOver]);

  const handleCellClick = (day: string, items: readonly ReactNode[]): void => {
    if (items.length > CALENDAR_FOLD_AT) {
      onExpand(day);
    } else if (expandedDay !== null && expandedDay !== day) {
      onExpand(null);
    }
  };

  const handleDragOver = (day: string, e: DragEvent<HTMLDivElement>): void => {
    if (!dragEnabled || dropType === undefined) {
      return;
    }
    if (Array.from(e.dataTransfer.types).includes(dropType)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setDropOver(day);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>): void => {
    if (!dragEnabled) {
      return;
    }
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) {
      return;
    }
    setDropOver(null);
  };

  const handleDrop = (day: string, e: DragEvent<HTMLDivElement>): void => {
    if (!dragEnabled || dropType === undefined || onDropData === undefined) {
      return;
    }
    e.preventDefault();
    setDropOver(null);
    const data = e.dataTransfer.getData(dropType);
    if (data !== "") {
      onDropData(day, data);
    }
  };

  const renderCell = (cell: CalendarDay): ReactElement => {
    const day = cell.day;
    const items = itemsOf(day);
    const corner = cornerOf?.(day);
    const expanded = day === expandedDay;
    const scroll = expanded && items.length >= CALENDAR_SCROLL_AT;
    const more = items.length - CALENDAR_FOLD_AT;
    return (
    <div
      className="bcm2-cal-cell"
      role="gridcell"
      key={day}
      data-day={day}
      data-in-month={cell.inMonth ? "true" : "false"}
      data-today={cell.isToday ? "true" : undefined}
      data-selected={day === selectedDay ? "true" : undefined}
      data-expanded={expanded ? "true" : undefined}
      data-scroll={scroll ? "true" : undefined}
      data-drop={dropOver === day ? "over" : undefined}
      onClick={() => handleCellClick(day, items)}
      onDoubleClick={() => onSelect(day)}
      onDragOver={(e) => handleDragOver(day, e)}
      onDragLeave={handleDragLeave}
      onDrop={(e) => handleDrop(day, e)}
    >
      <div className="bcm2-cal-cell-head">
        <span className="bcm2-cal-daynum">{Number(day.slice(8, 10))}</span>
        {corner !== null && corner !== undefined ? <span className="bcm2-cal-corner">{corner}</span> : null}
      </div>
      <div className="bcm2-cal-items">{expanded ? items : items.slice(0, CALENDAR_FOLD_AT)}</div>
      {!expanded && items.length > CALENDAR_FOLD_AT ? (
        <button
          type="button"
          className="bcm2-cal-more"
          aria-label={`还有 ${more} 条`}
          onClick={(e) => {
            e.stopPropagation();
            onExpand(day);
          }}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          +{more}
        </button>
      ) : null}
      {expanded ? (
        <button
          type="button"
          className="bcm2-cal-collapse"
          onClick={(e) => {
            e.stopPropagation();
            onExpand(null);
          }}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          收起
        </button>
      ) : null}
    </div>
    );
  };

  if (stacked === true && mode === "week") {
    const week = weeks[0] ?? [];
    return (
      <div
        className="bcm2-cal-grid"
        data-mode={mode}
        data-scale={scale}
        data-stacked="true"
        data-rows={week.length}
        style={{ ["--bcm2-cal-rows"]: String(week.length) } as CSSProperties}
        role="grid"
        aria-label="日历"
      >
        {week.map((cell) => (
          <div className="bcm2-cal-dayrow" role="row" key={cell.day}>
            <span className="bcm2-cal-weekday" role="rowheader">
              {WEEKDAY_LABELS[cell.weekday] ?? ""}
            </span>
            {renderCell(cell)}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className="bcm2-cal-grid"
      data-mode={mode}
      data-scale={scale}
      data-rows={weeks.length}
      style={{ ["--bcm2-cal-rows"]: String(weeks.length) } as CSSProperties}
      role="grid"
      aria-label="日历"
    >
      <div className="bcm2-cal-weekdays" role="row">
        {WEEKDAY_LABELS.map((label, i) => (
          <span className="bcm2-cal-weekday" role="columnheader" key={i}>
            {label}
          </span>
        ))}
      </div>
      {weeks.map((week) => {
        const first = week[0];
        const weekKey = first !== undefined ? first.day : "";
        return (
          <div className="bcm2-cal-week" role="row" key={weekKey}>
            {week.map(renderCell)}
          </div>
        );
      })}
    </div>
  );
}
