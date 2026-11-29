import type { ReactElement } from "react";
import type { TodayFilter, TodayWho } from "../today-layout";
import { primaryColorStyle } from "../../shared/color-style";

const WHO_ITEMS: readonly { value: TodayWho; label: string }[] = [
  { value: "mine", label: "我的" },
  { value: "others", label: "其他人的" },
  { value: "all", label: "全部" },
];

export interface TodayFilterBarProps {
  filter: TodayFilter;
  primaries: readonly string[];
  primaryColors: Readonly<Record<string, string>>;
  priorityColorKey: string;
  /** 不给则不显示计数。 */
  counts?: { mine: number; others: number; all: number };
  onChange(patch: Partial<TodayFilter>): void;
}

export function TodayFilterBar(props: TodayFilterBarProps): ReactElement {
  const { filter, primaries, primaryColors, priorityColorKey, counts, onChange } = props;
  return (
    <div className="bcm2-today-filters">
      <div className="bcm2-seg" data-role="who">
        {WHO_ITEMS.map((it) => (
          <button
            key={it.value}
            type="button"
            className="bcm2-seg-btn"
            data-value={it.value}
            aria-pressed={filter.who === it.value}
            onClick={() => onChange({ who: it.value })}
          >
            {it.label}
            {counts ? <span className="bcm2-count">{counts[it.value]}</span> : null}
          </button>
        ))}
      </div>
      <div className="bcm2-chips" data-role="primary">
        <button
          type="button"
          className="bcm2-chip"
          data-value=""
          aria-pressed={filter.primary === null && !filter.priority}
          onClick={() => onChange({ primary: null, priority: false })}
        >
          全部
        </button>
        {primaries.map((p) => (
          <button
            key={p}
            type="button"
            className="bcm2-chip"
            data-value={p}
            aria-pressed={!filter.priority && filter.primary === p}
            {...(primaryColorStyle(primaryColors[p] ?? "") ?? {})}
            onClick={() => onChange({ primary: p, priority: false })}
          >
            {p}
          </button>
        ))}
        {priorityColorKey && <button
          type="button"
          className="bcm2-chip"
          data-value="priority"
          aria-pressed={filter.priority}
          {...(primaryColorStyle(priorityColorKey) ?? {})}
          onClick={() => onChange({ priority: true, primary: null })}
        >
          重点
        </button>}
      </div>
    </div>
  );
}
