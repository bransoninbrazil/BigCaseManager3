import { useState, type ReactElement } from "react";
import type { ExcelCol } from "./excel-port";
import type { ExcelFreeze } from "./excel-columns";
import { CellPopover } from "./CellPopover";
import { CellOptions, type CellOption } from "./CellOptions";

export interface ExcelPickCellProps {
  col: ExcelCol;
  /** 冻结档（同表头 data-freeze）；null/缺省不写属性。 */
  freeze?: ExcelFreeze;
  text: string;
  label: string;
  open: boolean;
  writable: boolean;
  root: HTMLElement | null;
  error: string | null;
  /** 非 null = 不可改（如「请到大事项修改」），点开只显示此提示。 */
  locked: string | null;
  options: readonly CellOption[];
  selected: readonly string[];
  multi: boolean;
  newLabel?: string;
  createBlocked?: string | null;
  onCreate?(name: string): Promise<string | null>;
  onOpen(): void;
  onClose(): void;
  onPick(value: string): void;
}

export function ExcelPickCell(p: ExcelPickCellProps): ReactElement {
  /** 用 state 存锚点：首帧就 open 时也能在挂载后重渲染出弹层。 */
  const [anchor, setAnchor] = useState<HTMLTableCellElement | null>(null);
  const [lockedMsg, setLockedMsg] = useState<string | null>(null);

  const tryOpen = (): void => {
    if (!p.writable) return;
    if (p.locked) {
      setLockedMsg(p.locked);
      return;
    }
    setLockedMsg(null);
    p.onOpen();
  };

  const message = lockedMsg ?? p.error;

  return (
    <td
      ref={setAnchor}
      className="bcm2-xl-cell"
      data-col={p.col}
      data-freeze={p.freeze ?? undefined}
      data-kind="pick"
      data-open={p.open ? "true" : undefined}
      data-locked={p.locked ? "true" : undefined}
      data-invalid={message ? "true" : undefined}
      tabIndex={-1}
      onDoubleClick={tryOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !p.open) {
          e.preventDefault();
          tryOpen();
        }
      }}
    >
      <span className="bcm2-xl-text">{p.text}</span>
      {message ? (
        <p className="bcm2-xl-cell-error" role="alert">
          {message}
        </p>
      ) : null}
      {p.open ? (
        <CellPopover
          root={p.root}
          anchor={anchor}
          label={p.label}
          onClose={p.onClose}
        >
          <CellOptions
            options={p.options}
            selected={p.selected}
            multi={p.multi}
            onPick={p.onPick}
            {...(p.newLabel !== undefined ? { newLabel: p.newLabel } : {})}
            {...(p.createBlocked !== undefined ? { createBlocked: p.createBlocked } : {})}
            {...(p.onCreate !== undefined ? { onCreate: p.onCreate } : {})}
          />
        </CellPopover>
      ) : null}
    </td>
  );
}
