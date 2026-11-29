import { useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent, ReactElement } from "react";
import type { RoutineCycle } from "./routine-port";
import { CYCLE_PRESETS, UNIT_LABEL, WEEKDAY_LABEL, cycleLabel, draftFromRule, ruleFromDraft, validateCycle } from "./cycle-model";
import type { CycleDraft, CycleUnit } from "./cycle-model";

/** 浮层超出可视区时的限高（px）；不超出返回 null。向上展开时底边不动、向下展开时顶边不动。 */
export function clampPopHeight(pop: { top: number; bottom: number }, vis: { top: number; bottom: number }): number | null {
  if (pop.top < vis.top) return Math.max(0, Math.floor(pop.bottom - vis.top));
  if (pop.bottom > vis.bottom) return Math.max(0, Math.floor(vis.bottom - pop.top));
  return null;
}

/** 根容器可视区：.bcm2-root 与视口的交集；上沿再让出插件顶栏 .bcm2-head；两边各留 8px。 */
export function visibleArea(el: HTMLElement): { top: number; bottom: number } {
  const root = el.closest<HTMLElement>(".bcm2-root");
  const r = root?.getBoundingClientRect();
  const head = root?.querySelector<HTMLElement>(".bcm2-head")?.getBoundingClientRect();
  const top = Math.max(r?.top ?? 0, head?.bottom ?? 0, 0) + 8;
  const bottom = Math.min(r?.bottom ?? window.innerHeight, window.innerHeight) - 8;
  return { top, bottom };
}

export interface CyclePopoverProps {
  rule: RoutineCycle;
  /** 旧格式周期：只显示不改。 */
  readOnly?: boolean;
  /** 只读时按钮文字（数据层 ruleText）。 */
  readOnlyText?: string;
  disabled?: boolean;
  onChange(rule: RoutineCycle): void;
}

export function CyclePopover(props: CyclePopoverProps): ReactElement {
  const { rule, readOnly, readOnlyText, disabled, onChange } = props;
  const [open, setOpen] = useState(false);
  const popRef = useRef<HTMLDivElement | null>(null);
  const [maxH, setMaxH] = useState<number | null>(null);

  useLayoutEffect(() => {
    const pop = popRef.current;
    if (!open || !pop) {
      setMaxH(null);
      return;
    }
    const r = pop.getBoundingClientRect();
    const vis = visibleArea(pop);
    if (r.height <= 0 || vis.bottom <= vis.top) return;
    setMaxH(clampPopHeight(r, vis));
  }, [open]);
  const [draft, setDraft] = useState<CycleDraft>(() => draftFromRule(rule));
  const error = validateCycle(draft);

  const toggleWd = (wd: number): void => {
    setDraft((prev) => {
      const has = prev.weekdays.includes(wd);
      const weekdays = has ? prev.weekdays.filter((x) => x !== wd) : [...prev.weekdays, wd];
      return { ...prev, weekdays };
    });
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === "Escape") {
      e.stopPropagation();
      e.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div className="bcm2-cycle" data-open={open ? "true" : undefined}>
      <button
        type="button"
        className="bcm2-cycle-btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled || readOnly}
        title={readOnly ? "旧格式周期，只读" : undefined}
        onClick={() => {
          setDraft(draftFromRule(rule));
          setOpen(!open);
        }}
      >
        {readOnly ? (readOnlyText ?? cycleLabel(rule)) : cycleLabel(rule)}
      </button>
      {open ? (
        <div
          ref={popRef}
          className="bcm2-cycle-pop"
          role="dialog"
          aria-label="周期"
          data-clamped={maxH !== null ? "true" : undefined}
          style={maxH !== null ? { maxHeight: `${maxH}px` } : undefined}
          onKeyDown={onKey}
        >
          <div className="bcm2-cycle-presets" role="radiogroup" aria-label="快捷周期">
            {CYCLE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                className="bcm2-cycle-preset"
                data-preset={p.id}
                aria-checked={draft.preset === p.id}
                onClick={() => setDraft({ ...draft, preset: p.id })}
              >
                {p.label}
              </button>
            ))}
          </div>
          {draft.preset === "every" ? (
            <div className="bcm2-cycle-every">
              每
              <input
                type="number"
                className="bcm2-cycle-n"
                aria-label="间隔"
                min={1}
                max={999}
                value={draft.n}
                onChange={(e) => setDraft({ ...draft, n: Number(e.target.value) })}
              />
              <select
                className="bcm2-cycle-unit"
                aria-label="单位"
                value={draft.unit}
                onChange={(e) => setDraft({ ...draft, unit: e.target.value as CycleUnit })}
              >
                <option value="day">{UNIT_LABEL.day}</option>
                <option value="week">{UNIT_LABEL.week}</option>
                <option value="month">{UNIT_LABEL.month}</option>
                <option value="year">{UNIT_LABEL.year}</option>
              </select>
              {draft.unit === "week" ? (
                <div className="bcm2-cycle-weekdays" role="group" aria-label="星期">
                  {WEEKDAY_LABEL.map((label, i) => (
                    <button
                      key={i}
                      type="button"
                      className="bcm2-cycle-wd"
                      data-wd={i + 1}
                      aria-pressed={draft.weekdays.includes(i + 1)}
                      onClick={() => toggleWd(i + 1)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
          {draft.preset === "nthWorkday" ? (
            <label className="bcm2-cycle-nth">
              每月第
              <input
                type="number"
                className="bcm2-cycle-n"
                aria-label="第几个工作日"
                min={1}
                max={23}
                value={draft.n}
                onChange={(e) => setDraft({ ...draft, n: Number(e.target.value) })}
              />
              个工作日
            </label>
          ) : null}
          {error !== null ? (
            <p className="bcm2-field-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="bcm2-cycle-actions">
            <button type="button" className="bcm2-cycle-cancel" onClick={() => setOpen(false)}>
              取消
            </button>
            <button
              type="button"
              className="bcm2-cycle-ok mod-cta"
              disabled={error !== null}
              onClick={() => {
                onChange(ruleFromDraft(draft));
                setOpen(false);
              }}
            >
              确定
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
