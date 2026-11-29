import type { ReactElement } from "react";
import type { FlowResult, FlowSpec } from "../../../modules/store/contract";
import { primaryColorStyle } from "../../shared/color-style";

export interface FilterBarProps {
  result: FlowResult;
  spec: FlowSpec;
  onSpecChange(patch: Partial<FlowSpec>): void;
}

const STATUS_ITEMS: readonly { value: FlowSpec["status"]; label: string }[] = [
  { value: "open", label: "未完" },
  { value: "done", label: "已完成" },
  { value: "all", label: "全部" },
];

const WHO_ITEMS: readonly { value: FlowSpec["who"]; label: string }[] = [
  { value: "mine", label: "我的" },
  { value: "others", label: "其他人" },
  { value: "all", label: "全部" },
];

export function FilterBar({ result, onSpecChange, spec }: FilterBarProps): ReactElement {
  const { counts, options } = result;
  return (
    <div className="bcm2-flow-filters">
      <div className="bcm2-seg" data-role="status">
        {STATUS_ITEMS.map((it) => (
          <button
            key={it.value}
            type="button"
            className="bcm2-seg-btn"
            data-value={it.value}
            aria-pressed={spec.status === it.value}
            onClick={() => onSpecChange({ status: it.value })}
          >
            {it.label}
            <span className="bcm2-count">{counts.status[it.value]}</span>
          </button>
        ))}
      </div>
      <div className="bcm2-seg" data-role="who">
        {WHO_ITEMS.map((it) => (
          <button
            key={it.value}
            type="button"
            className="bcm2-seg-btn"
            data-value={it.value}
            aria-pressed={spec.who === it.value}
            onClick={() => onSpecChange({ who: it.value })}
          >
            {it.label}
            <span className="bcm2-count">{counts.who[it.value]}</span>
          </button>
        ))}
      </div>
      {counts.botsHidden > 0 ? (
        <span className="bcm2-bot-note">{`不含机器人 ${counts.botsHidden} 条`}</span>
      ) : null}
      <div className="bcm2-chips" data-role="primary">
        <button
          type="button"
          className="bcm2-chip"
          data-value=""
          aria-pressed={spec.primary === null && !spec.priority}
          onClick={() => onSpecChange({ primary: null, priority: false })}
        >
          全部
        </button>
        {spec.owner ? (
          <button
            type="button"
            className="bcm2-chip bcm2-owner-active"
            data-role="owner-clear"
            aria-label={`清除负责人筛选：${spec.owner}`}
            aria-pressed="true"
            onClick={() => onSpecChange({ owner: null })}
          >
            {`负责人 · ${spec.owner} ×`}
          </button>
        ) : null}
        {options.primaries.map((p) => {
          const color = primaryColorStyle(options.primaryColors[p] ?? "");
          return (
            <button
              key={p}
              type="button"
              className="bcm2-chip"
              data-value={p}
              aria-pressed={!spec.priority && spec.primary === p}
              {...(color ?? {})}
              onClick={() => onSpecChange({ primary: p, priority: false })}
            >
              {p}
            </button>
          );
        })}
        {options.priorityColorKey && <button
          type="button"
          className="bcm2-chip"
          data-value="priority"
          aria-pressed={spec.priority}
          {...(primaryColorStyle(options.priorityColorKey) ?? {})}
          onClick={() => onSpecChange({ priority: true, primary: null })}
        >
          重点
        </button>}
      </div>
    </div>
  );
}
