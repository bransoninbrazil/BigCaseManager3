import { useCallback, useState } from "react";
import type { KeyboardEvent, ReactElement } from "react";
import type { Options } from "../../modules/store/contract";
import type { TodayWrite } from "../today/today-port";
import type { RoutineActDraft, RoutineActVM, RoutineGroupDraft, RoutineGroupVM, RoutinePort } from "./routine-port";
import { writeControlProps } from "../shared/services";
import { Confirm } from "../../ui/confirm/Confirm";
import { useDirtyGuard } from "../flow/forms/useDirtyGuard";
import { blockImeNavKey } from "../../vendor/inline-edit";
import { RoutineActFields } from "./RoutineActFields";
import { actDraftOf, actPatch, emptyGroupDraft, groupDraftOf, groupPatch, newActDraft, validateAct, validateGroup } from "./routine-form-model";

export type RoutineFormMode =
  | { kind: "new" }
  | { kind: "group"; group: RoutineGroupVM }
  | { kind: "act"; group: RoutineGroupVM; act: RoutineActVM }
  | { kind: "addAct"; group: RoutineGroupVM };

export interface RoutineFormProps {
  mode: RoutineFormMode;
  options: Options;
  port: RoutinePort;
  writable: boolean;
  today: string;
  defaultPrimary: string | null;
  onClose(): void;
  /** 成功：res 为 ok 的写结果（可能带 undo），label 用于提示条。 */
  onSaved(res: Extract<TodayWrite, { ok: true }>, label: string): void;
}

export function RoutineForm(props: RoutineFormProps): ReactElement {
  const { mode, options, port, writable, today, defaultPrimary, onClose, onSaved } = props;
  const write = writeControlProps(writable);
  const guard = useDirtyGuard();

  const [group, setGroup] = useState<RoutineGroupDraft>(() => {
    if (mode.kind === "new") {
      return emptyGroupDraft(defaultPrimary ?? options.primaries[0] ?? "");
    }
    return groupDraftOf(mode.group);
  });
  const [acts, setActs] = useState<RoutineActDraft[]>(() => {
    if (mode.kind === "new" || mode.kind === "addAct") {
      return [newActDraft(today)];
    }
    if (mode.kind === "act") {
      return [actDraftOf(mode.act)];
    }
    return [];
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const showGroup = mode.kind === "new" || mode.kind === "group";
  const showActs = mode.kind !== "group";

  const setGroupField = useCallback(
    <K extends keyof RoutineGroupDraft>(key: K, value: RoutineGroupDraft[K]) => {
      setGroup((prev) => ({ ...prev, [key]: value }));
      guard.markDirty();
    },
    [guard],
  );

  const setAct = useCallback(
    (index: number, next: RoutineActDraft) => {
      setActs((prev) => prev.map((a, i) => (i === index ? next : a)));
      guard.markDirty();
    },
    [guard],
  );

  const removeAct = useCallback(
    (index: number) => {
      setActs((prev) => prev.filter((_, i) => i !== index));
      guard.markDirty();
    },
    [guard],
  );

  const actErrors = useCallback(
    (index: number): Record<string, string> => {
      const prefix = `${index}.`;
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(errors)) {
        if (k.startsWith(prefix)) {
          out[k.slice(prefix.length)] = v;
        }
      }
      return out;
    },
    [errors],
  );

  const submit = useCallback(async (): Promise<void> => {
    setErrors({});
    setFormError(null);
    const e: Record<string, string> = {};
    if (showGroup) {
      Object.assign(e, validateGroup(group));
    }
    if (showActs) {
      acts.forEach((a, i) => {
        const actErr = validateAct(a);
        for (const [k, v] of Object.entries(actErr)) {
          e[`${i}.${k}`] = v;
        }
      });
    }
    if (Object.keys(e).length > 0) {
      setErrors(e);
      return;
    }

    setBusy(true);
    try {
      if (mode.kind === "new") {
        const res = await port.createGroup(group, acts);
        if (res.ok) {
          onSaved(res, group.name);
        } else {
          setFormError(res.message);
        }
        return;
      }
      if (mode.kind === "group") {
        const p = groupPatch(mode.group, group);
        if (Object.keys(p).length === 0) {
          onClose();
          return;
        }
        const res = await port.updateGroup(mode.group.recordId, p);
        if (res.ok) {
          onSaved(res, group.name);
        } else {
          setFormError(res.message);
        }
        return;
      }
      if (mode.kind === "act") {
        const first = acts[0];
        if (!first) {
          return;
        }
        const p = actPatch(mode.act, first);
        if (Object.keys(p).length === 0) {
          onClose();
          return;
        }
        const res = await port.updateAct(mode.group.recordId, mode.act.actId, p);
        if (res.ok) {
          onSaved(res, first.action ?? "");
        } else {
          setFormError(res.message);
        }
        return;
      }
      if (mode.kind === "addAct") {
        const first = acts[0];
        if (!first) {
          return;
        }
        const res = await port.createAct(mode.group.recordId, first, null);
        if (res.ok) {
          onSaved(res, first.action ?? "");
        } else {
          setFormError(res.message);
        }
        return;
      }
    } finally {
      setBusy(false);
    }
  }, [showGroup, showActs, group, acts, mode, port, onSaved, onClose]);

  const onKey = useCallback(
    (e: KeyboardEvent<HTMLElement>) => {
      if (blockImeNavKey(e)) {
        return;
      }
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

  const title =
    mode.kind === "new"
      ? "新建例行"
      : mode.kind === "group"
        ? "编辑例行组"
        : mode.kind === "act"
          ? "编辑动作"
          : "添加动作";

  return (
    <section
      className="bcm2-form bcm2-routine-form"
      data-kind="routine"
      data-mode={mode.kind}
      data-dirty={guard.dirty ? "true" : "false"}
      onKeyDown={onKey}
    >
      <header className="bcm2-form-head">
        <h4>{title}</h4>
      </header>
      {showGroup ? (
        <>
          <div className="bcm2-field" data-field="name" data-invalid={errors.name ? "true" : undefined}>
            <span className="bcm2-label">名称</span>
            <input value={group.name} onChange={(e) => setGroupField("name", e.target.value)} />
            {errors.name ? <p className="bcm2-field-error">{errors.name}</p> : null}
          </div>
          <div className="bcm2-field" data-field="primary">
            <span className="bcm2-label">一级</span>
            <select value={group.primary} onChange={(e) => setGroupField("primary", e.target.value)}>
              {options.primaries.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div className="bcm2-field" data-field="secondary">
            <span className="bcm2-label">二级</span>
            <select value={group.secondary} onChange={(e) => setGroupField("secondary", e.target.value)}>
              <option value="">（无）</option>
              {options.secondaries.filter((s) => s !== "").map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="bcm2-field" data-field="note">
            <span className="bcm2-label">备注</span>
            <textarea value={group.note ?? ""} onChange={(e) => setGroupField("note", e.target.value === "" ? null : e.target.value)} />
          </div>
        </>
      ) : null}
      {showActs ? (
        <div className="bcm2-routine-acts bcm2-routine-form-acts">
          {acts.map((a, i) => (
            <RoutineActFields
              key={i}
              act={a}
              index={i}
              people={options.people}
              groups={options.peopleGroups ?? []}
              disabled={write.disabled || busy}
              cycleReadOnly={mode.kind === "act" && mode.act.readOnly}
              cycleText={mode.kind === "act" ? mode.act.ruleText : undefined}
              errors={actErrors(i)}
              onChange={(n) => setAct(i, n)}
              onRemove={mode.kind === "new" && acts.length > 1 ? () => removeAct(i) : undefined}
            />
          ))}
          {mode.kind === "new" ? (
            <button
              type="button"
              className="bcm2-act-add"
              disabled={write.disabled || busy}
              onClick={() => {
                setActs([...acts, newActDraft(today)]);
                guard.markDirty();
              }}
            >
              ＋添加动作
            </button>
          ) : null}
        </div>
      ) : null}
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
