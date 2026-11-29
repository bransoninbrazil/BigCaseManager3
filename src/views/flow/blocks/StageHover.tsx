import type { ReactElement } from "react";
import type { ItemRow as ItemRowData } from "../../../modules/store/contract";
import type { TimezonePort } from "../../../modules/timezone/contract";
import { primaryColorStyle } from "../../shared/color-style";

export interface StageHoverProps {
  recordId: string;
  short: string;
  colorKey: string;
  open: boolean;
  onOpen(): void;
  onClose(): void;
  rows: readonly ItemRowData[];
  clock: TimezonePort;
  tz: string;
  currentId: string;
  variant: "hover" | "tap";
}

export function StageHover(props: StageHoverProps): ReactElement | null {
  const { recordId, short, colorKey, open, onOpen, onClose, rows, clock, tz, currentId, variant } = props;
  if (!open) return null;
  const color = primaryColorStyle(colorKey);
  const hoverProps =
    variant === "hover"
      ? { onPointerEnter: () => onOpen(), onPointerLeave: () => onClose() }
      : {};
  return (
    <div
      className="bcm2-chain"
      role="dialog"
      data-state="open"
      data-side="bottom"
      id={`bcm2-chain-${recordId}`}
      {...hoverProps}
    >
      <header className="bcm2-chain-head">
        <i className="bcm2-bar" {...(color ? { style: color.style, "data-color": color["data-color"] } : {})} />
        <span className="bcm2-abbr">{short}</span>
        <span className="bcm2-count">{`${rows.length} 个环节`}</span>
      </header>
      <ol className="bcm2-chain-list">
        {rows.map((row) => (
          <li
            key={row.recordId}
            className="bcm2-chain-node"
            data-status={row.status}
            data-current={row.recordId === currentId ? "true" : undefined}
            data-record-id={row.recordId}
          >
            <i className="bcm2-chain-dot" />
            <time className="bcm2-chain-date">{row.due ? clock.formatLocal(row.due, tz, "date") : ""}</time>
            <span className="bcm2-chain-text">
              <span className="bcm2-chain-rhythm">{row.rhythm ?? ""}</span>
              <span className="bcm2-work">{row.work}</span>
            </span>
            <span className="bcm2-pill" data-status={row.status}>
              {row.status}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
