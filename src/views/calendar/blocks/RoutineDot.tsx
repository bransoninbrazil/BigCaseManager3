import { useEffect, useId, useRef, useState, type ReactElement } from "react";
import type { CalendarRoutineVM } from "../calendar-port";

export const ROUTINE_HOVER_MS = 150;
export const ROUTINE_LEAVE_MS = 120;

export interface RoutineDotProps {
  routines: readonly CalendarRoutineVM[];
  /** 动作时区与页头不同时的当地时刻（HH:mm），否则 null；页面算好传进来。 */
  localTimeOf(r: CalendarRoutineVM): string | null;
  zoneLabel(tz: string): string;
  /** 点圆点（第一条）或卡里标题：跳例行页定位。 */
  onOpen(r: CalendarRoutineVM): void;
}

export function RoutineDot(props: RoutineDotProps): ReactElement | null {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 触屏：第一下点开卡片后置 true，第二下才跳转；卡片关时复位。 */
  const armed = useRef(false);
  const cardId = useId();

  const clear = (): void => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clear();
    };
  }, []);

  if (props.routines.length === 0) {
    return null;
  }

  return (
    <span
      className="bcm2-cal-dot-zone"
      onPointerEnter={() => {
        clear();
        timer.current = setTimeout(() => setOpen(true), ROUTINE_HOVER_MS);
      }}
      onPointerLeave={() => {
        clear();
        timer.current = setTimeout(() => {
          armed.current = false;
          setOpen(false);
        }, ROUTINE_LEAVE_MS);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          clear();
          armed.current = false;
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        className="bcm2-cal-dot"
        aria-label={`例行 ${props.routines.length} 项`}
        aria-expanded={open ? "true" : "false"}
        aria-controls={cardId}
        onFocus={() => {
          clear();
          setOpen(true);
        }}
        onBlur={() => {
          clear();
          armed.current = false;
          setOpen(false);
        }}
        onClick={(e) => {
          e.stopPropagation();
          const coarse = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
          if (coarse && !armed.current) {
            armed.current = true;
            clear();
            setOpen(true);
            return;
          }
          const first = props.routines[0];
          if (first) {
            props.onOpen(first);
          }
        }}
      />
      {open ? (
        <div
          className="bcm2-cal-card"
          role="tooltip"
          id={cardId}
          onMouseDown={(e) => {
            e.preventDefault();
          }}
        >
          {props.routines.map((r) => {
            const local = props.localTimeOf(r);
            return (
              <div className="bcm2-cal-card-row" key={r.rowId} data-act-id={r.actId ?? undefined}>
                <button
                  type="button"
                  className="bcm2-cal-card-title"
                  onClick={(e) => {
                    e.stopPropagation();
                    props.onOpen(r);
                  }}
                >
                  {r.title}
                </button>
                <span className="bcm2-cal-card-rule">{r.rule}</span>
                <span className="bcm2-cal-card-time">
                  {r.time ?? "全天"}
                  {r.zone ? ` ${props.zoneLabel(r.zone)}` : ""}
                </span>
                {local !== null ? <small className="bcm2-cal-card-local">当地 {local}</small> : null}
                {r.owners.length > 0 ? (
                  <span className="bcm2-cal-card-owners">{r.owners.join("、")}</span>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </span>
  );
}
