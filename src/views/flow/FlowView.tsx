import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import { createPortal } from "react-dom";
import type { ApplyResult, FlowResult, DoneResult } from "../../modules/store/contract";
import { useServices } from "../shared/services";
import { useFlowSpec } from "./flow-state";
import { FlowList } from "./FlowList";
import { useFlowToast } from "./useFlowToast";
import { useFlowSubmit } from "./useFlowSubmit";
import { useRowActions } from "./useRowActions";
import { useDragActions } from "./useDragActions";
import { Toast } from "../../ui/toast/Toast";
import { ItemForm } from "./forms/ItemForm";
import { CaseForm, type Draft as CaseDraft } from "./forms/CaseForm";
import { type Draft as ItemDraft } from "./forms/item-form-model";

export type { FlowNotice } from "./useFlowToast";

export type NewKind = "item" | "case" | null;

function emptyResult(): FlowResult {
  return {
    view: "flow",
    rows: [],
    groups: [],
    counts: {
      visible: 0,
      status: { open: 0, done: 0, all: 0 },
      who: { mine: 0, others: 0, all: 0 },
      botsHidden: 0,
    },
    options: {
      primaries: [],
      secondaries: [],
      cases: [],
      abbrs: [],
      people: [],
      primaryColors: {},
      priorityColorKey: "",
    },
    revision: 0,
  };
}

export function FlowView(): ReactElement {
  const { store, clock, tz, errorText, layer } = useServices();
  const specStore = useFlowSpec();
  const [result, setResult] = useState<FlowResult>(emptyResult);
  const [doneResult, setDoneResult] = useState<DoneResult | null>(null);
  const [overlay, setOverlay] = useState<FlowResult | null>(null);
  const [spec, setSpec] = useState(() => specStore.get());
  const [newKind, setNewKind] = useState<NewKind>(null);
  const [itemDraft, setItemDraft] = useState<ItemDraft | undefined>();
  const [caseDraft, setCaseDraft] = useState<CaseDraft | undefined>();
  const resultRef = useRef(result);
  // 已完成档：撤销/重试要用 done 结果的行与 revision（拆单遗漏，审合补）
  resultRef.current = doneResult ? { ...result, rows: doneResult.rows, revision: doneResult.revision } : result;
  const toast = useFlowToast();

  const refresh = useCallback(() => {
    const s = specStore.get();
    if (s.status === "done") {
      const d = store.query({ view: "done", primary: s.primary, priority: s.priority, secondary: s.secondary, who: s.who });
      setSpec(s);
      resultRef.current = { ...resultRef.current, rows: d.rows, revision: d.revision };
      setDoneResult(d);
    } else {
      const next = store.query(s);
      resultRef.current = next;
      setSpec(s);
      setResult(next);
      setDoneResult(null);
    }
    setOverlay(null);
  }, [store, specStore]);

  useEffect(() => {
    refresh();
    const offStore = store.subscribe(() => refresh());
    const offSpec = specStore.subscribe(() => refresh());
    return () => {
      offStore();
      offSpec();
    };
  }, [store, specStore, refresh]);

  const submit = useFlowSubmit({
    store,
    errorText,
    resultRef,
    refresh,
    showNotice: toast.showNotice,
    beginLeave: toast.beginLeave,
  });
  const rowActions = useRowActions({ store, errorText, resultRef, refresh, showNotice: toast.showNotice });
  const dragActions = useDragActions({
    store,
    errorText,
    resultRef,
    refresh,
    showNotice: toast.showNotice,
    onOptimistic: setOverlay,
    onRollback: (_base) => setOverlay(null),
  });

  const writable = store.source().writable;
  const toastNode = toast.notice ? (
    <Toast
      kind={toast.notice.kind}
      text={toast.notice.text}
      undo={toast.notice.undo}
      leaving={toast.leaving}
      onUndo={() => {
        toast.notice?.undo?.();
      }}
    />
  ) : null;

  const onNewToggle = useCallback((kind: "item" | "case") => {
    setNewKind((prev) => (prev === kind ? null : kind));
  }, []);

  const onSaved = useCallback(
    (res: ApplyResult) => {
      setNewKind(null);
      if (res.ok) {
        const notices = res.notices ?? [];
        const warnings = res.warnings ?? [];
        let follow = false;
        for (const n of notices) if (n.code === "follow_case") follow = true;
        let journalFailed = false;
        for (const w of warnings) if (w.code === "journal_failed") journalFailed = true;
        // journal_failed 时只用注入文案（它本身已含「已保存」），不叠字
        let text = journalFailed ? errorText({ code: "journal_failed" }) : "已保存";
        if (follow) text = `${text} · ${errorText({ code: "follow_case" })}`;
        if (journalFailed || follow) toast.showNotice({ kind: "done", text });
      }
      refresh();
    },
    [toast, errorText, refresh],
  );

  const onDeleted = useCallback(
    (res: ApplyResult, label: string) => {
      if (!res.ok) {
        refresh();
        return;
      }
      const warnings = res.warnings ?? [];
      let journalFailed = false;
      for (const w of warnings) if (w.code === "journal_failed") journalFailed = true;
      // 删除提示不拼「已保存」：journal_failed 时只补「日志未记上」
      const text = journalFailed ? `已删除「${label}」，日志未记上` : `已删除「${label}」`;
      const trashId = res.trashId;
      const undo =
        trashId !== undefined
          ? () => {
              toast.beginLeave();
              void (async () => {
                const r = await store.apply({
                  kind: "trash.restore",
                  trashId,
                  expectRevision: res.revision,
                });
                if (r.ok) {
                  refresh();
                } else {
                  toast.showNotice({ kind: "error", text: errorText(r.error) });
                }
              })();
            }
          : undefined;
      toast.showNotice({ kind: "deleted", text, undo });
      refresh();
    },
    [toast, errorText, store, refresh],
  );

  const newForm =
    newKind === "item" ? (
      <ItemForm
        key="new-item"
        mode="new"
        options={result.options}
        revision={result.revision}
        store={store}
        clock={clock}
        tz={tz}
        writable={writable}
        errorText={errorText}
        savedDraft={itemDraft}
        onDraftChange={setItemDraft}
        onClose={() => {
          setNewKind(null);
          setItemDraft(undefined);
        }}
        onSaved={(res) => {
          setItemDraft(undefined);
          onSaved(res);
        }}
      />
    ) : newKind === "case" ? (
      <CaseForm
        key="new-case"
        mode="new"
        options={result.options}
        revision={result.revision}
        store={store}
        writable={writable}
        errorText={errorText}
        savedDraft={caseDraft}
        onDraftChange={setCaseDraft}
        onClose={() => {
          setNewKind(null);
          setCaseDraft(undefined);
        }}
        onSaved={(res) => {
          setCaseDraft(undefined);
          onSaved(res);
        }}
      />
    ) : null;

  return (
    <div className="bcm2-flow">
      <FlowList
        result={overlay ?? result}
        rowActions={rowActions}
        doneResult={doneResult}
        spec={spec}
        clock={clock}
        tz={tz}
        writable={writable}
        newKind={newKind}
        onNewToggle={onNewToggle}
        savingIds={submit.savingIds}
        failedIds={submit.failedIds}
        leavingIds={submit.leavingIds}
        rowErrors={submit.rowErrors}
        restore={submit.restore}
        onSpecChange={(patch) => specStore.set(patch)}
        onToggle={submit.onToggle}
        onRetry={submit.onRetry}
        onRestorePick={submit.onRestorePick}
        onRestoreCancel={submit.onRestoreCancel}
        pendingNextDue={submit.pendingNextDue}
        onNextDue={submit.onNextDue}
        onNextDueCancel={submit.onNextDueCancel}
        dragActions={dragActions}
        onSaved={onSaved}
        onDeleted={onDeleted}
        store={store}
        errorText={errorText}
        newForm={newForm}
      />
      {toastNode && layer ? createPortal(toastNode, layer) : null}
    </div>
  );
}
