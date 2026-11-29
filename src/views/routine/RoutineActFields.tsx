import type { ReactElement } from "react";
import type { RoutineActDraft, ZonePref } from "./routine-port";
import { CyclePopover } from "./CyclePopover";
import { ZONE_PREFS } from "./cycle-model";
import { PeoplePicker } from "../shared/PeoplePicker";
import type { PickerGroup, PickerPerson } from "../shared/PeoplePicker";

export interface RoutineActFieldsProps {
  act: RoutineActDraft;
  /** 0 起；用于标题「动作 N」。 */
  index: number;
  people: readonly PickerPerson[];
  groups: readonly PickerGroup[];
  disabled?: boolean;
  cycleReadOnly?: boolean;
  cycleText?: string;
  /** 字段名 → 错误文案（action / startDay / cycle）。 */
  errors?: Readonly<Record<string, string>>;
  onChange(act: RoutineActDraft): void;
  /** 有则显示「删除此动作」。 */
  onRemove?: () => void;
}

export function RoutineActFields(props: RoutineActFieldsProps): ReactElement {
  const { act, index, people, groups, disabled, cycleReadOnly, cycleText, errors, onChange, onRemove } = props;

  const set = (patch: Partial<RoutineActDraft>): void => onChange({ ...act, ...patch });
  const names = (ids: readonly string[]): string[] =>
    ids.map((id) => people.find((p) => p.id === id)?.name ?? id);

  return (
    <fieldset className="bcm2-act-fields" data-index={index} disabled={disabled}>
      <legend className="bcm2-act-legend">动作 {index + 1}</legend>
      <label
        className="bcm2-field"
        data-field="action"
        data-invalid={errors?.action ? "true" : undefined}
      >
        <span className="bcm2-label">动作内容</span>
        <input
          className="bcm2-act-action"
          value={act.action}
          onChange={(e) => set({ action: e.target.value })}
        />
        {errors?.action ? <p className="bcm2-field-error">{errors.action}</p> : null}
      </label>
      <div
        className="bcm2-field"
        data-field="cycle"
        data-invalid={errors?.cycle ? "true" : undefined}
      >
        <span className="bcm2-label">周期</span>
        <CyclePopover
          rule={act.rule}
          readOnly={cycleReadOnly}
          readOnlyText={cycleText}
          disabled={disabled}
          onChange={(rule) => set({ rule })}
        />
        {errors?.cycle ? <p className="bcm2-field-error">{errors.cycle}</p> : null}
      </div>
      <label className="bcm2-field" data-field="time">
        <span className="bcm2-label">时间</span>
        <input
          type="time"
          className="bcm2-act-time"
          value={act.time ?? ""}
          onChange={(e) => set({ time: e.target.value === "" ? null : e.target.value })}
        />
      </label>
      <label className="bcm2-field" data-field="tz">
        <span className="bcm2-label">时区</span>
        <select
          className="bcm2-act-tz"
          value={act.tz}
          onChange={(e) => set({ tz: e.target.value as ZonePref })}
        >
          {ZONE_PREFS.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </select>
      </label>
      <label
        className="bcm2-field"
        data-field="startDay"
        data-invalid={errors?.startDay ? "true" : undefined}
      >
        <span className="bcm2-label">开始日期</span>
        <input
          type="date"
          className="bcm2-act-start"
          value={act.startDay}
          onChange={(e) => set({ startDay: e.target.value })}
        />
        {errors?.startDay ? <p className="bcm2-field-error">{errors.startDay}</p> : null}
      </label>
      <PeoplePicker
        field="owners"
        label="负责人"
        people={people}
        groups={groups}
        value={act.ownerIds ?? []}
        disabled={disabled}
        onChange={(ids) => set({ ownerIds: ids, owners: names(ids) })}
      />
      <PeoplePicker
        field="helpers"
        label="协助人"
        people={people}
        groups={groups}
        value={act.helperIds ?? []}
        disabled={disabled}
        onChange={(ids) => set({ helperIds: ids, helpers: names(ids) })}
      />
      {onRemove ? (
        <button type="button" className="bcm2-act-remove" onClick={onRemove} disabled={disabled}>
          删除此动作
        </button>
      ) : null}
    </fieldset>
  );
}
