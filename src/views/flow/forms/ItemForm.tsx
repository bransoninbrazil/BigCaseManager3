import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import type { ApplyResult, ItemInput, ItemRow, Op, Options, Store } from "../../../modules/store/contract";
import type { TimezonePort } from "../../../modules/timezone/contract";
import type { ErrorTextCode } from "../../shared/services";
import { writeControlProps } from "../../shared/services";
import { useDirtyGuard } from "./useDirtyGuard";
import { blockImeNavKey } from "../../../vendor/inline-edit";
import { ItemFormFields } from "./ItemFormFields";
import { type Draft, initialDraft, splitNames, fieldOf, diffPatch } from "./item-form-model";

export interface ItemFormProps {
  mode: "new" | "edit";
  row?: ItemRow;
  options: Options;
  revision: number;
  store: Store;
  clock: TimezonePort;
  tz: string;
  writable: boolean;
  errorText(e: { code: ErrorTextCode }): string;
  savedDraft?: Draft;
  onDraftChange?(draft: Draft): void;
  onClose(): void;
  onSaved(res: ApplyResult): void;
  onDeleted?(res: ApplyResult, label: string): void;
}


export function ItemForm(props: ItemFormProps): ReactElement {
  const { mode, row, options, revision, store, clock, tz, writable, errorText, savedDraft, onDraftChange, onClose, onSaved, onDeleted } = props;
  const [draft, setDraft] = useState<Draft>(() => savedDraft ?? initialDraft(row, options, clock, tz));
  const [invalid, setInvalid] = useState<ReadonlyMap<string, string>>(new Map());
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const guard = useDirtyGuard();
  const write = writeControlProps(writable);
  const formRef = useRef<HTMLElement | null>(null);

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

  useEffect(() => {
    if (savedDraft) guard.markDirty();
  }, [guard, savedDraft]);

  const setFieldError = useCallback((field: string, msg: string) => {
    setInvalid((prev) => {
      const next = new Map(prev);
      next.set(field, msg);
      return next;
    });
  }, []);

  const clearErrors = useCallback(() => {
    setInvalid(new Map());
    setFormError(null);
  }, []);

  const buildInput = useCallback((): { ok: true; input: ItemInput } | { ok: false; field: string; msg: string } => {
    let due: string | null = null;
    if (draft.dueDate) {
      const r = clock.fromLocal(draft.dueDate, draft.dueTime || null, tz);
      if (!r.ok) return { ok: false, field: "due", msg: r.error };
      due = r.iso;
    }
    const input: ItemInput = {
      kind: row?.kind ?? "未完事项",
      short: draft.abbr,
      work: draft.work,
      caseId: draft.caseId || null,
      primary: draft.primary,
      secondary: draft.secondary,
      owners: splitNames(draft.owners),
      helpers: splitNames(draft.helpers),
      due,
      target: draft.target || null,
      rhythm: draft.rhythm || null,
      status: draft.status,
      note: draft.note,
      urgent: row?.urgent ?? false,
    };
    return { ok: true, input };
  }, [draft, row, clock, tz]);

  const submit = useCallback(async () => {
    clearErrors();
    const built = buildInput();
    if (!built.ok) {
      setFieldError(built.field, built.msg);
      return;
    }
    let op: Op;
    if (mode === "new") {
      op = { kind: "item.create", input: built.input, expectRevision: revision };
    } else {
      if (!row) {
        onClose();
        return;
      }
      const patch = diffPatch(row, built.input);
      if (Object.keys(patch).length === 0) {
        onClose();
        return;
      }
      op = { kind: "item.update", ref: { recordId: row.recordId }, patch, expectRevision: revision };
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
  }, [clearErrors, buildInput, setFieldError, errorText, mode, revision, row, store, onSaved, onClose]);

  const onDelete = useCallback(async () => {
    if (!row) return;
    clearErrors();
    setBusy(true);
    const res = await store.apply({ kind: "item.delete", ref: { recordId: row.recordId }, expectRevision: revision });
    setBusy(false);
    if (res.ok) {
      const label = row.work || row.short || row.recordId;
      if (onDeleted) onDeleted(res, label);
      else onSaved(res);
      return;
    }
    setFormError(errorText(res.error));
  }, [row, clearErrors, store, revision, errorText, onDeleted, onSaved]);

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

  const createCase = useCallback(
    async (name: string) => {
      const res = await store.apply({
        kind: "case.create",
        input: { name, primary: draft.primary, secondary: draft.secondary, owners: splitNames(draft.owners) },
        expectRevision: revision,
      });
      if (res.ok) {
        const id = res.created?.caseId;
        if (id) set("caseId", id);
        return;
      }
      if (res.error.code === "name_taken") {
        const detail = res.error.detail;
        const existing = options.cases.find((c) => c.name === name);
        if (existing) set("caseId", existing.caseId);
        else if (typeof detail === "string") set("caseId", detail);
        else setFieldError("case", errorText(res.error));
        return;
      }
      setFieldError("case", errorText(res.error));
    },
    [store, draft.primary, draft.secondary, draft.owners, revision, options.cases, set, setFieldError, errorText],
  );

  const createAbbr = useCallback(
    async (name: string) => {
      const res = await store.apply({
        kind: "catalog.abbr.create",
        caseId: draft.caseId || null,
        name,
        expectRevision: revision,
      });
      if (res.ok) {
        set("abbr", name);
        return;
      }
      if (res.error.code === "name_taken") {
        set("abbr", name);
        return;
      }
      setFieldError("abbr", errorText(res.error));
    },
    [store, draft.caseId, revision, set, setFieldError, errorText],
  );

  const secondaries = useMemo(() => {
    const list = options.secondaries.filter((s) => s.length > 0);
    if (draft.secondary && !list.includes(draft.secondary)) list.push(draft.secondary);
    return list;
  }, [options.secondaries, draft.secondary]);

  const mergedOptions = useMemo(() => {
    const abbrs = [...options.abbrs];
    if (draft.abbr && !abbrs.includes(draft.abbr)) abbrs.push(draft.abbr);
    const cases = [...options.cases];
    if (draft.caseId && !cases.some((c) => c.caseId === draft.caseId)) {
      cases.push({ caseId: draft.caseId, name: draft.caseId, primary: draft.primary, secondary: draft.secondary, number: "", status: "未开始", archived: false, owners: splitNames(draft.owners), revision, colorKey: "" });
    }
    return { ...options, abbrs, cases };
  }, [options, draft.abbr, draft.caseId, draft.primary, draft.secondary, draft.owners, revision]);

  const err = (field: string): string | null => invalid.get(field) ?? null;

  return (
    <ItemFormFields
      formRef={formRef}
      mode={mode}
      guard={guard}
      onKeyDown={onKeyDown}
      err={err}
      draft={draft}
      set={set}
      options={mergedOptions}
      secondaries={secondaries}
      write={write}
      createSecondary={createSecondary}
      createCase={createCase}
      createAbbr={createAbbr}
      formError={formError}
      onClose={onClose}
      submit={submit}
      busy={busy}
      onDelete={onDelete}
    />
  );
}
