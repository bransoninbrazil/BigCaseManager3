import type { KeyboardEvent, ReactElement, RefObject } from "react";
import type { Options, Status } from "../../../modules/store/contract";
import { Confirm } from "../../../ui/confirm/Confirm";
import { NewOption } from "./NewOption";
import { OwnersField } from "./OwnersField";
import { STATUSES, type Draft } from "./item-form-model";

export interface ItemFormFieldsProps {
  formRef: RefObject<HTMLElement | null>;
  mode: "new" | "edit";
  guard: {
    dirty: boolean;
    confirmOpen: boolean;
    requestClose(close: () => void): void;
    keepEditing(): void;
    discard(): void;
  };
  onKeyDown(e: KeyboardEvent<HTMLElement>): void;
  err(field: string): string | null;
  draft: Draft;
  set(key: keyof Draft, value: string | Status): void;
  options: Options;
  secondaries: readonly string[];
  write: { disabled: boolean; title?: string };
  createSecondary(name: string): Promise<void>;
  createCase(name: string): Promise<void>;
  createAbbr(name: string): Promise<void>;
  formError: string | null;
  onClose(): void;
  submit(): Promise<void>;
  busy: boolean;
  onDelete?(): Promise<void>;
}

export function ItemFormFields(props: ItemFormFieldsProps): ReactElement {
  const { formRef, mode, guard, onKeyDown, err, draft, set, options, secondaries, write, formError, onClose, submit, busy, onDelete } = props;
  return (
    <section
      ref={formRef}
      className="bcm2-form"
      data-kind="item"
      data-mode={mode}
      data-dirty={guard.dirty ? "true" : "false"}
      onKeyDown={onKeyDown}
    >
      {mode === "new" ? (
        <header className="bcm2-form-head">
          <h4>新建事项</h4>
        </header>
      ) : null}
      <div className="bcm2-field" data-field="primary" data-invalid={err("primary") ? "true" : undefined}>
        <span className="bcm2-label">一级</span>
        <select value={draft.primary} onChange={(e) => set("primary", e.target.value)}>
          {options.primaries.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        {err("primary") ? <p className="bcm2-field-error">{err("primary")}</p> : null}
      </div>
      <div className="bcm2-field" data-field="secondary" data-invalid={err("secondary") ? "true" : undefined}>
        <span className="bcm2-label">二级</span>
        <select value={draft.secondary} onChange={(e) => set("secondary", e.target.value)}>
          <option value="">（无）</option>
          {secondaries.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <NewOption kind="secondary" disabled={write.disabled} title={write.title} onOk={(n) => void props.createSecondary(n)} />
        {err("secondary") ? <p className="bcm2-field-error">{err("secondary")}</p> : null}
      </div>
      <div className="bcm2-field" data-field="case" data-invalid={err("case") ? "true" : undefined}>
        <span className="bcm2-label">大事项</span>
        <select value={draft.caseId} onChange={(e) => set("caseId", e.target.value)}>
          <option value="">（未挂）</option>
          {options.cases.map((c) => (
            <option key={c.caseId} value={c.caseId}>
              {c.name}
            </option>
          ))}
        </select>
        <NewOption kind="case" disabled={write.disabled} title={write.title} onOk={(n) => void props.createCase(n)} />
        {err("case") ? <p className="bcm2-field-error">{err("case")}</p> : null}
      </div>
      <div className="bcm2-field" data-field="abbr" data-invalid={err("abbr") ? "true" : undefined}>
        <span className="bcm2-label">简称</span>
        <select value={draft.abbr} onChange={(e) => set("abbr", e.target.value)}>
          <option value="">（无）</option>
          {options.abbrs.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <NewOption kind="abbr" disabled={write.disabled} title={write.title} onOk={(n) => void props.createAbbr(n)} />
        {err("abbr") ? <p className="bcm2-field-error">{err("abbr")}</p> : null}
      </div>
      <div className="bcm2-field" data-field="work">
        <span className="bcm2-label">事项</span>
        <input value={draft.work} onChange={(e) => set("work", e.target.value)} />
      </div>
      <div className="bcm2-field" data-field="target">
        <span className="bcm2-label">目标</span>
        <input value={draft.target} onChange={(e) => set("target", e.target.value)} />
      </div>
      <div className="bcm2-field" data-field="rhythm">
        <span className="bcm2-label">节奏</span>
        <input value={draft.rhythm} onChange={(e) => set("rhythm", e.target.value)} />
      </div>
      <div className="bcm2-field" data-field="due" data-invalid={err("due") ? "true" : undefined}>
        <span className="bcm2-label">截止</span>
        <input type="date" value={draft.dueDate} onChange={(e) => set("dueDate", e.target.value)} />
        <input type="time" value={draft.dueTime} onChange={(e) => set("dueTime", e.target.value)} />
        {err("due") ? <p className="bcm2-field-error">{err("due")}</p> : null}
      </div>
      <div className="bcm2-field" data-field="status">
        <span className="bcm2-label">状态</span>
        <select value={draft.status} onChange={(e) => set("status", e.target.value as Status)}>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>
      <OwnersField value={draft.owners} error={err("owners")} onChange={(v) => set("owners", v)} />
      <div className="bcm2-field" data-field="helpers">
        <span className="bcm2-label">协助</span>
        <input value={draft.helpers} onChange={(e) => set("helpers", e.target.value)} />
      </div>
      <div className="bcm2-field" data-field="note">
        <span className="bcm2-label">备注</span>
        <textarea value={draft.note} onChange={(e) => set("note", e.target.value)} />
      </div>
      {formError ? <p className="bcm2-field-error">{formError}</p> : null}
      <footer className="bcm2-form-foot">
        {mode === "edit" && onDelete ? (
          <button
            type="button"
            className="bcm2-delete"
            data-role="delete"
            disabled={write.disabled || busy}
            title={write.title}
            onClick={() => void onDelete()}
          >
            删除
          </button>
        ) : null}
        <button type="button" data-role="cancel" onClick={() => guard.requestClose(onClose)}>
          取消
        </button>
        <button type="button" data-role="submit" disabled={write.disabled || busy} title={write.title} onClick={() => void submit()}>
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
