import { useCallback, useEffect, useMemo, useState, type ReactElement } from "react";
import type { ApplyResult, CaseInput, CaseRow, Op, Options, Store } from "../../../modules/store/contract";
import type { ErrorTextCode } from "../../shared/services";
import { writeControlProps } from "../../shared/services";
import { sameSet } from "../../shared/same-set";
import { Confirm } from "../../../ui/confirm/Confirm";
import { useDirtyGuard } from "./useDirtyGuard";
import { blockImeNavKey } from "../../../vendor/inline-edit";
import { NewOption } from "./NewOption";
import { OwnersField } from "./OwnersField";
import { splitNames } from "./item-form-model";

export interface CaseFormProps {
  mode: "new" | "edit";
  row?: CaseRow;
  options: Options;
  revision: number;
  store: Store;
  writable: boolean;
  errorText(e: { code: ErrorTextCode }): string;
  savedDraft?: Draft;
  onDraftChange?(draft: Draft): void;
  onClose(): void;
  onSaved(res: ApplyResult): void;
  onDeleted?(res: ApplyResult, label: string): void;
}

export interface Draft {
  name: string;
  primary: string;
  secondary: string;
  owners: string;
}

function initialDraft(row: CaseRow | undefined, options: Options): Draft {
  if (!row) {
    return { name: "", primary: options.primaries[0] ?? "", secondary: "", owners: "" };
  }
  return {
    name: row.name,
    primary: row.primary ?? "",
    secondary: row.secondary ?? "",
    owners: (row.owners ?? []).join("、"),
  };
}

function fieldOf(err: { code: ErrorTextCode; field?: string }): string | null {
  if (err.field) return err.field;
  if (err.code === "invalid_primary") return "primary";
  if (err.code === "invalid_secondary") return "secondary";
  if (err.code === "owner_required") return "owners";
  return null;
}

function diffPatch(row: CaseRow, input: CaseInput): Partial<CaseInput> {
  const patch: Partial<CaseInput> = {};
  if (input.name !== row.name) patch.name = input.name;
  if (input.primary !== (row.primary ?? "")) patch.primary = input.primary;
  if (input.secondary !== (row.secondary ?? "")) patch.secondary = input.secondary;
  const owners = input.owners ?? [];
  if (!sameSet(owners, row.owners ?? [])) patch.owners = owners;
  return patch;
}

export function CaseForm(props: CaseFormProps): ReactElement {
  const { mode, row, options, revision, store, writable, errorText, savedDraft, onDraftChange, onClose, onSaved, onDeleted } = props;
  const [draft, setDraft] = useState<Draft>(() => savedDraft ?? initialDraft(row, options));
  const [invalid, setInvalid] = useState<ReadonlyMap<string, string>>(new Map());
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const guard = useDirtyGuard();
  const write = writeControlProps(writable);

  useEffect(() => {
    if (savedDraft) guard.markDirty();
  }, [guard, savedDraft]);

  const set = useCallback(
    <K extends keyof Draft>(key: K, value: Draft[K]) => {
      setDraft((prev) => {
        const next = { ...prev, [key]: value };
        onDraftChange?.(next);
        return next;
      });
      guard.markDirty();
    },
    [guard, onDraftChange],
  );

  const setFieldError = useCallback((field: string, msg: string) => {
    setInvalid((prev) => {
      const next = new Map(prev);
      next.set(field, msg);
      return next;
    });
  }, []);

  const submit = useCallback(async () => {
    setInvalid(new Map());
    setFormError(null);
    const input: CaseInput = {
      name: draft.name,
      primary: draft.primary,
      secondary: draft.secondary,
      owners: splitNames(draft.owners),
    };
    let op: Op;
    if (mode === "new") {
      op = { kind: "case.create", input, expectRevision: revision };
    } else {
      if (!row) {
        onClose();
        return;
      }
      const patch = diffPatch(row, input);
      if (Object.keys(patch).length === 0) {
        onClose();
        return;
      }
      op = { kind: "case.update", ref: { caseId: row.caseId }, patch, expectRevision: revision };
    }
    setBusy(true);
    const res = await store.apply(op);
    setBusy(false);
    if (res.ok) {
      onSaved(res);
      return;
    }
    if (res.error.code === "unchanged") {
      onClose();
      return;
    }
    const field = fieldOf(res.error);
    const msg = errorText(res.error);
    if (field) setFieldError(field, msg);
    else setFormError(msg);
  }, [draft, mode, revision, row, store, onSaved, onClose, errorText]);

  const onDelete = useCallback(async () => {
    if (!row) return;
    setInvalid(new Map());
    setFormError(null);
    setBusy(true);
    const res = await store.apply({ kind: "case.delete", ref: { caseId: row.caseId }, expectRevision: revision });
    setBusy(false);
    if (res.ok) {
      const label = row.name;
      if (onDeleted) onDeleted(res, label);
      else onSaved(res);
      return;
    }
    setFormError(errorText(res.error));
  }, [row, store, revision, errorText, onDeleted, onSaved]);

  const createSecondary = useCallback(
    async (name: string) => {
      const res = await store.apply({
        kind: "catalog.secondary.create",
        primary: draft.primary,
        name,
        expectRevision: revision,
      });
      if (res.ok) {
        set("secondary", name);
        return;
      }
      if (res.error.code === "name_taken") {
        set("secondary", name);
        return;
      }
      setFieldError("secondary", errorText(res.error));
    },
    [store, draft.primary, revision, set, setFieldError, errorText],
  );

  const secondaries = useMemo(() => {
    const list = options.secondaries.filter((s) => s.length > 0);
    if (draft.secondary && !list.includes(draft.secondary)) list.push(draft.secondary);
    return list;
  }, [options.secondaries, draft.secondary]);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      // 输入法组字中 Esc / Enter / Tab 交给输入法，不关窗、不提交
      if (blockImeNavKey(e)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        guard.requestClose(onClose);
        return;
      }
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        void submit();
      }
    },
    [guard, onClose, submit],
  );

  const err = (field: string): string | null => invalid.get(field) ?? null;

  return (
    <section
      className="bcm2-form"
      data-kind="case"
      data-mode={mode}
      data-dirty={guard.dirty ? "true" : "false"}
      onKeyDown={onKeyDown}
    >
      {mode === "new" ? (
        <header className="bcm2-form-head">
          <h4>新建大事项</h4>
        </header>
      ) : null}
      <div className="bcm2-field" data-field="name" data-invalid={err("name") ? "true" : undefined}>
        <span className="bcm2-label">名称</span>
        <input value={draft.name} onChange={(e) => set("name", e.target.value)} />
        {err("name") ? <p className="bcm2-field-error">{err("name")}</p> : null}
      </div>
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
        <NewOption kind="secondary" disabled={write.disabled} title={write.title} onOk={(n) => void createSecondary(n)} />
        {err("secondary") ? <p className="bcm2-field-error">{err("secondary")}</p> : null}
      </div>
      <OwnersField value={draft.owners} error={err("owners")} onChange={(v) => set("owners", v)} />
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
