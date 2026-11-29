import { useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from "react";
import { isImeKey } from "../../vendor/inline-edit";
import type { ExcelCol, ExcelDate } from "./excel-port";
import type { ExcelFreeze } from "./excel-columns";
import { formatExcelDate } from "./excel-format";
import { CellPopover } from "./CellPopover";

export interface ExcelDateCellProps {
  col: ExcelCol;
  /** 冻结档（同表头 data-freeze）；null/缺省不写属性。 */
  freeze?: ExcelFreeze;
  value: ExcelDate | null;
  withTime: boolean;
  open: boolean;
  writable: boolean;
  root: HTMLElement | null;
  error: string | null;
  onOpen(): void;
  onClose(): void;
  /** 返回 null = 已接受（父层写入并关闭）；否则格内红字，弹层不关。 */
  onCommit(date: string, time: string): string | null;
}

export function ExcelDateCell(p: ExcelDateCellProps): ReactElement {
  /** 用 state 存锚点：首帧就 open 时也能在挂载后重渲染出弹层。 */
  const [anchor, setAnchor] = useState<HTMLTableCellElement | null>(null);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const composing = useRef(false);

  useEffect(() => {
    if (p.open) {
      setDate(p.value?.date ?? "");
      setTime(p.value?.time ?? "");
      setMsg(null);
    }
  }, [p.open]);

  const submit = (d: string, t: string): void => {
    const err = p.onCommit(d, t);
    setMsg(err);
  };

  const onInputKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (isImeKey(e, composing.current)) return;
    if (e.key === "Enter") {
      e.preventDefault();
      submit(date, time);
    }
  };

  const errText = msg ?? p.error;

  return (
    <td
      ref={setAnchor}
      className="bcm2-xl-cell"
      data-col={p.col}
      data-freeze={p.freeze ?? undefined}
      data-kind="date"
      data-open={p.open ? "true" : undefined}
      data-invalid={errText ? "true" : undefined}
      tabIndex={-1}
      onDoubleClick={() => {
        if (p.writable) p.onOpen();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !p.open && p.writable) {
          e.preventDefault();
          p.onOpen();
        }
      }}
    >
      <span className="bcm2-xl-text">{formatExcelDate(p.value)}</span>
      {errText ? (
        <p className="bcm2-xl-cell-error" role="alert">
          {errText}
        </p>
      ) : null}
      {p.open ? (
        <CellPopover
          root={p.root}
          anchor={anchor}
          label={p.withTime ? "计划完成" : "目标完成"}
          onClose={p.onClose}
        >
          <div className="bcm2-xl-datepop">
            <input
              type="date"
              className="bcm2-xl-date"
              aria-label="日期"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              onKeyDown={onInputKeyDown}
            />
            {p.withTime ? (
              <input
                type="text"
                className="bcm2-xl-time"
                aria-label="时刻"
                placeholder="HH:mm"
                inputMode="numeric"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                onCompositionStart={() => {
                  composing.current = true;
                }}
                onCompositionEnd={() => {
                  composing.current = false;
                }}
                onKeyDown={onInputKeyDown}
              />
            ) : null}
            <button
              type="button"
              className="bcm2-xl-date-clear"
              onClick={() => submit("", "")}
            >
              清除
            </button>
            <button
              type="button"
              className="bcm2-xl-date-ok mod-cta"
              onClick={() => submit(date, time)}
            >
              确定
            </button>
          </div>
        </CellPopover>
      ) : null}
    </td>
  );
}
