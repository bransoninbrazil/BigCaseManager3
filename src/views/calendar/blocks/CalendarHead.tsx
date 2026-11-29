import type { ReactElement } from "react";
import type { CalendarMode } from "../../../ui/calendar-view/contract";
import type { CalendarWho } from "../calendar-port";
import { CAL_WHO_ITEMS } from "../calendar-layout";
import { primaryColorStyle } from "../../shared/color-style";

export interface CalendarHeadProps {
  mode: CalendarMode;
  title: string;
  who: CalendarWho;
  legend: readonly { label: string; colorKey: string }[];
  onPrev(): void;
  onNext(): void;
  onToday(): void;
  onMode(mode: CalendarMode): void;
  onWho(who: CalendarWho): void;
}

export function CalendarHead(props: CalendarHeadProps): ReactElement {
  const { mode } = props;
  return (
    <div className="bcm2-cal-head">
      <div className="bcm2-cal-nav">
        <button type="button" className="bcm2-btn" data-role="prev" onClick={props.onPrev}>{mode === "month" ? "上月" : "上周"}</button>
        <button type="button" className="bcm2-btn" data-role="today" onClick={props.onToday}>今天</button>
        <button type="button" className="bcm2-btn" data-role="next" onClick={props.onNext}>{mode === "month" ? "下月" : "下周"}</button>
      </div>
      <h2 className="bcm2-cal-title">{props.title}</h2>
      <ul className="bcm2-cal-legend" aria-label="一级颜色图例">
        {props.legend.map((l) => (
          <li className="bcm2-cal-legend-item" key={l.label} {...(primaryColorStyle(l.colorKey) ?? {})}>
            <i className="bcm2-bar" />
            <span>{l.label}</span>
          </li>
        ))}
      </ul>
      <div className="bcm2-seg" data-role="mode" role="group" aria-label="月/周">
        {([["month", "月"], ["week", "周"]] as const).map(([v, label]) => (
          <button key={v} type="button" className="bcm2-seg-btn" data-value={v} aria-pressed={mode === v} onClick={() => props.onMode(v)}>{label}</button>
        ))}
      </div>
      <div className="bcm2-seg" data-role="who" role="group" aria-label="负责人">
        {CAL_WHO_ITEMS.map((it) => (
          <button key={it.value} type="button" className="bcm2-seg-btn" data-value={it.value} aria-pressed={props.who === it.value} onClick={() => props.onWho(it.value)}>{it.label}</button>
        ))}
      </div>
    </div>
  );
}
