import type { ReactElement } from "react";
import type { CalendarEntryVM } from "../calendar-port";
import { primaryColorStyle } from "../../shared/color-style";
import { ITEM_DRAG_TYPE } from "../../today/blocks/TodayCard";

export interface CalendarEntryProps {
  entry: CalendarEntryVM;
  /** 设备时区 HH:mm；无时刻 null。 */
  timeText: string | null;
  /** 可写且非触屏/窄屏。 */
  dragEnabled: boolean;
  saving: boolean;
  /** 拖到某天失败：行上显示「失败 + 重试」（bug 16）。 */
  failed: boolean;
  onRetry(): void;
}

export function CalendarEntry(props: CalendarEntryProps): ReactElement {
  const { entry, timeText, dragEnabled, saving, failed } = props;
  const canDrag = dragEnabled && entry.draggable && !entry.done && !saving;

  const onDragStart = canDrag
    ? (e: React.DragEvent<HTMLDivElement>): void => {
        e.dataTransfer.setData(ITEM_DRAG_TYPE, entry.recordId);
        e.dataTransfer.effectAllowed = "move";
        e.currentTarget.setAttribute("data-dragging", "source");
      }
    : undefined;

  const onDragEnd = canDrag
    ? (e: React.DragEvent<HTMLDivElement>): void => {
        e.currentTarget.removeAttribute("data-dragging");
      }
    : undefined;

  return (
    <div
      className="bcm2-cal-entry"
      data-record-id={entry.recordId}
      data-source={entry.source}
      data-done={entry.done ? "true" : undefined}
      data-state={saving ? "saving" : failed ? "failed" : undefined}
      title={entry.title}
      draggable={canDrag}
      tabIndex={0}
      onKeyDown={(e): void => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.currentTarget.click();
        }
      }}
      {...(primaryColorStyle(entry.colorKey) ?? {})}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
    >
      <i className="bcm2-bar" />
      {timeText ? <time className="bcm2-cal-entry-time">{timeText}</time> : null}
      <span className="bcm2-cal-entry-title">{entry.title}</span>
      {failed ? (
        <span className="bcm2-failed">
          失败
          <button
            type="button"
            className="bcm2-retry"
            onClick={(e): void => {
              e.stopPropagation();
              props.onRetry();
            }}
            onDoubleClick={(e): void => {
              e.stopPropagation();
            }}
          >
            重试
          </button>
        </span>
      ) : null}
    </div>
  );
}
