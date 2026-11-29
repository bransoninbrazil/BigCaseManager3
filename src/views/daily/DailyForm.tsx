import { useCallback, useState } from "react";
import type { KeyboardEvent, ReactElement } from "react";
import type { CaseRow, Options } from "../../modules/store/contract";
import type { TodayWrite } from "../today/today-port";
import type { DailyPort, DailyRowVM, DailyStatus } from "./daily-port";
import { writeControlProps } from "../shared/services";
import { Confirm } from "../../ui/confirm/Confirm";
import { useDirtyGuard } from "../flow/forms/useDirtyGuard";
import { blockImeNavKey } from "../../vendor/inline-edit";
import { PeoplePicker } from "../shared/PeoplePicker";
import { DAILY_STATUSES, dailyDraftOf, dailyPatch, newDailyDraft, validateDaily, withCase, type DailyFormDraft } from "./daily-form-model";

export type DailyFormMode = { kind: "new"; caseId: string | null } | { kind: "edit"; row: DailyRowVM };

export interface DailyFormProps {
  mode: DailyFormMode;
  options: Options;
  port: DailyPort;
  writable: boolean;
  defaultPrimary: string | null;
  onClose(): void;
  onSaved(res: Extract<TodayWrite, { ok: true }>, label: string): void;
}

export function DailyForm(props: DailyFormProps): ReactElement {
  const { mode, options, port, writable, defaultPrimary, onClose, onSaved } = props;
  const guard = useDirtyGuard();
  const write = writeControlProps(writable);

  const [draft, setDraft] = useState<DailyFormDraft>(() => {
    if (mode.kind === "edit") return dailyDraftOf(mode.row);
    const c = options.cases.find((x) => x.caseId === mode.caseId) ?? null;
    return newDailyDraft(c, defaultPrimary ?? options.primaries[0] ?? "");
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = useCallback(
    (patch: Partial<DailyFormDraft>): void => {
      setDraft((d) => ({ ...d, ...patch }));
      guard.markDirty();
    },
    [guard],
  );

  const names = (ids: readonly string[]): string[] =>
    ids.map((id) => options.people.find((p) => p.id === id)?.name ?? id);

  const submit = useCallback(async (): Promise<void> => {
    if (busy) return;
    setErrors({});
    setFormError(null);
    const e = validateDaily(draft);
    if (Object.keys(e).length > 0) {
      setErrors(e);
      return;
    }
    setBusy(true);
    try {
      let res: TodayWrite;
      if (mode.kind === "new") {
        res = await port.create(draft);
      } else {
        const p = dailyPatch(mode.row, draft);
        if (Object.keys(p).length === 0) {
          onClose();
          return;
        }
        res = await port.update(mode.row.recordId, p);
      }
      if (res.ok) {
        onSaved(res, draft.name);
      } else {
        setFormError(res.message);
      }
    } finally {
      setBusy(false);
    }
  }, [busy, draft, mode, port, onClose, onSaved]);

  const onKey = useCallback(
    (e: KeyboardEvent<HTMLElement>): void => {
      if (blockImeNavKey(e)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        guard.requestClose(onClose);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        void submit();
      }
    },
    [guard, onClose, submit],
  );

  const onCaseChange = (value: string): void => {
    const c: CaseRow | undefined = options.cases.find((x) => x.caseId === value);
    if (c) {
      setDraft((d) => withCase(d, c));
      guard.markDirty();
    } else {
      set({ caseId: "" });
    }
  };

  return (
    <section
      className="bcm2-form bcm2-daily-form"
      data-kind="daily"
      data-mode={mode.kind}
      data-dirty={guard.dirty ? "true" : "false"}
      onKeyDown={onKey}
    >
      <header className="bcm2-form-head">
        <h4>{mode.kind === "new" ? "新建日常" : "编辑日常"}</h4>
      </header>

      <div className="bcm2-field" data-field="caseId" data-invalid={errors.caseId ? "true" : undefined}>
        <span className="bcm2-label">大事项</span>
        <select value={draft.caseId} onChange={(e) => onCaseChange(e.target.value)}>
          <option value="">请选择</option>
          {options.cases.map((c) => (
            <option key={c.caseId} value={c.caseId}>
              {c.name}
            </option>
          ))}
        </select>
        {errors.caseId ? <p className="bcm2-field-error">{errors.caseId}</p> : null}
      </div>

      <div className="bcm2-field" data-field="itemNumber" data-invalid={errors.itemNumber ? "true" : undefined}>
        <span className="bcm2-label">未完编号</span>
        <input
          type="text"
          value={draft.itemNumber ?? ""}
          onChange={(e) => set({ itemNumber: e.target.value === "" ? null : e.target.value })}
        />
        {errors.itemNumber ? <p className="bcm2-field-error">{errors.itemNumber}</p> : null}
      </div>

      <div className="bcm2-field" data-field="name" data-invalid={errors.name ? "true" : undefined}>
        <span className="bcm2-label">小事项</span>
        <input type="text" value={draft.name} onChange={(e) => set({ name: e.target.value })} />
        {errors.name ? <p className="bcm2-field-error">{errors.name}</p> : null}
      </div>

      <PeoplePicker
        field="owners"
        label="负责人"
        people={options.people}
        groups={options.peopleGroups ?? []}
        value={draft.ownerIds}
        disabled={write.disabled}
        error={errors.owners ?? null}
        onChange={(ids) => set({ ownerIds: ids, owners: names(ids) })}
      />

      <PeoplePicker
        field="helpers"
        label="协助人"
        people={options.people}
        groups={options.peopleGroups ?? []}
        value={draft.helperIds}
        disabled={write.disabled}
        error={errors.helpers ?? null}
        onChange={(ids) => set({ helperIds: ids, helpers: names(ids) })}
      />

      <div className="bcm2-field" data-field="status" data-invalid={errors.status ? "true" : undefined}>
        <span className="bcm2-label">当前状态</span>
        <select
          value={draft.status ?? ""}
          onChange={(e) => set({ status: e.target.value === "" ? null : (e.target.value as DailyStatus) })}
        >
          <option value="">（无）</option>
          {DAILY_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        {errors.status ? <p className="bcm2-field-error">{errors.status}</p> : null}
      </div>

      <div className="bcm2-field" data-field="due" data-invalid={errors.due ? "true" : undefined}>
        <span className="bcm2-label">计划完成日</span>
        <input
          type="date"
          value={draft.due?.slice(0, 10) ?? ""}
          onChange={(e) => set({ due: e.target.value === "" ? null : e.target.value })}
        />
        {errors.due ? <p className="bcm2-field-error">{errors.due}</p> : null}
      </div>

      <div className="bcm2-field" data-field="feedbackAt" data-invalid={errors.feedbackAt ? "true" : undefined}>
        <span className="bcm2-label">反馈日期</span>
        <input
          type="date"
          value={draft.feedbackAt?.slice(0, 10) ?? ""}
          onChange={(e) => set({ feedbackAt: e.target.value === "" ? null : e.target.value })}
        />
        {errors.feedbackAt ? <p className="bcm2-field-error">{errors.feedbackAt}</p> : null}
      </div>

      <div className="bcm2-field" data-field="percent" data-invalid={errors.percent ? "true" : undefined}>
        <span className="bcm2-label">完成%</span>
        <input
          type="number"
          min={0}
          max={100}
          value={draft.percent ?? ""}
          onChange={(e) => set({ percent: e.target.value === "" ? null : Number(e.target.value) })}
        />
        {errors.percent ? <p className="bcm2-field-error">{errors.percent}</p> : null}
      </div>

      <div className="bcm2-field" data-field="progress" data-invalid={errors.progress ? "true" : undefined}>
        <span className="bcm2-label">进度说明</span>
        <textarea
          value={draft.progress ?? ""}
          onChange={(e) => set({ progress: e.target.value === "" ? null : e.target.value })}
        />
        {errors.progress ? <p className="bcm2-field-error">{errors.progress}</p> : null}
      </div>

      <div className="bcm2-field" data-field="primary" data-invalid={errors.primary ? "true" : undefined}>
        <span className="bcm2-label">一级</span>
        <select value={draft.primary} onChange={(e) => set({ primary: e.target.value })}>
          {options.primaries.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        {errors.primary ? <p className="bcm2-field-error">{errors.primary}</p> : null}
      </div>

      <div className="bcm2-field" data-field="secondary" data-invalid={errors.secondary ? "true" : undefined}>
        <span className="bcm2-label">二级</span>
        <select value={draft.secondary} onChange={(e) => set({ secondary: e.target.value })}>
          <option value="">（无）</option>
          {options.secondaries.filter((s) => s !== "").map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        {errors.secondary ? <p className="bcm2-field-error">{errors.secondary}</p> : null}
      </div>

      {formError ? (
        <p className="bcm2-field-error" role="alert">
          {formError}
        </p>
      ) : null}

      <footer className="bcm2-form-foot">
        <button type="button" data-role="cancel" onClick={() => guard.requestClose(onClose)}>
          取消
        </button>
        <button
          type="button"
          data-role="submit"
          className="mod-cta"
          disabled={write.disabled || busy}
          title={write.title}
          onClick={() => void submit()}
        >
          保存
        </button>
      </footer>

      {guard.confirmOpen ? (
        <Confirm
          kind="discard"
          title="放弃未保存的修改？"
          cancelText="继续编辑"
          okText="放弃"
          onCancel={guard.keepEditing}
          onOk={guard.discard}
        />
      ) : null}
    </section>
  );
}
