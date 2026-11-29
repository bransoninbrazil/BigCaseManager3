import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { createPortal } from "react-dom";
import type { CaseRow } from "../../modules/store/contract";
import { useServices, writeControlProps } from "../shared/services";
import { useFlowToast } from "../flow/useFlowToast";
import { Toast } from "../../ui/toast/Toast";
import { Confirm } from "../../ui/confirm/Confirm";
import { CaseForm } from "../flow/forms/CaseForm";
import { usePageWrites } from "../shared/usePageWrites";
import { primaryColorStyle } from "../shared/color-style";
import { stepMove, dropMove } from "../shared/order-move";
import { createPagePrefs, DEFAULT_DAILY_PREFS, type PagePrefs, type PagePrefsOf } from "../shared/page-prefs";
import type { DailyGroupVM, DailyPort, DailyStatusFilter, DailyVM } from "./daily-port";
import { createStoreDailyPort } from "./daily-port-store";
import { DailyGroup } from "./DailyGroup";
import { DailyForm, type DailyFormMode } from "./DailyForm";

export interface DailyViewProps {
  port?: DailyPort;
  prefs?: PagePrefs<PagePrefsOf<"daily">>;
}

export const STATUS_TABS: readonly { id: DailyStatusFilter; label: string }[] = [
  { id: "open", label: "未完成" },
  { id: "done", label: "已完成" },
  { id: "all", label: "全部" },
];

const REORDER_NOTICE = { kind: "done", text: "已调整顺序" } as const;
const DELETED_NOTICE = { kind: "deleted", text: "已移入回收站" } as const;

export function DailyView(props: DailyViewProps): ReactElement {
  const { store, clock, tz, errorText, route, layer } = useServices();
  const toast = useFlowToast();
  const showNotice = toast.showNotice;
  const errorTextRef = useRef(errorText);
  errorTextRef.current = errorText;
  const prefs = useMemo(
    () => props.prefs ?? createPagePrefs("daily", DEFAULT_DAILY_PREFS),
    [props.prefs],
  );
  const port = useMemo(
    () => props.port ?? createStoreDailyPort(store, (e) => errorTextRef.current(e)),
    [props.port, store],
  );

  const [primary, setPrimary] = useState<string | null>(() => prefs.get().primary);
  const [status, setStatus] = useState<DailyStatusFilter>(() => prefs.get().status);
  const [vm, setVm] = useState<DailyVM>(() => port.load(primary, status));
  const [form, setForm] = useState<DailyFormMode | null>(null);
  const [editCase, setEditCase] = useState<CaseRow | null>(null);
  const [confirmGroup, setConfirmGroup] = useState<DailyGroupVM | null>(null);

  const refresh = () => setVm(port.load(primary, status));

  useEffect(() => {
    setVm(port.load(primary, status));
  }, [port, primary, status]);

  useEffect(() => {
    return port.subscribe(() => {
      setVm(port.load(primary, status));
    });
  }, [port, primary, status]);

  const { busyIds, failed, run, retry } = usePageWrites({ showNotice, refresh });
  const writable = store.source().writable;
  const write = writeControlProps(writable);

  const focus = route?.view === "daily" ? route.focus ?? null : null;
  const focusedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!focus || focusedRef.current === focus) return;
    const el = document.querySelector<HTMLLIElement>(`li.bcm2-daily-row[data-record-id="${CSS.escape(focus)}"]`);
    if (!el) return;
    focusedRef.current = focus;
    el.scrollIntoView?.({ block: "center" });
    el.focus();
  }, [focus, vm]);

  const linkedIds = vm.groups.filter((g) => g.caseId).map((g) => g.caseId as string);

  const moveGroup = (g: DailyGroupVM, dir: -1 | 1) => {
    if (!g.caseId) return;
    const m = stepMove(linkedIds, g.caseId, dir);
    if (!m) return;
    void run(g.caseId, () => port.reorderGroup(g.caseId as string, m.before, m.undoBefore), REORDER_NOTICE);
  };

  const dropGroup = (draggedCaseId: string, target: string, before: boolean) => {
    const m = dropMove(linkedIds, draggedCaseId, target, before);
    if (!m) return;
    void run(draggedCaseId, () => port.reorderGroup(draggedCaseId, m.before, m.undoBefore), REORDER_NOTICE);
  };

  const moveRow = (g: DailyGroupVM, id: string, dir: -1 | 1) => {
    const ids = g.rows.map((r) => r.recordId);
    const m = stepMove(ids, id, dir);
    if (!m) return;
    void run(id, () => port.reorder(id, m.before, m.undoBefore), REORDER_NOTICE);
  };

  const dropRow = (g: DailyGroupVM, dragged: string, target: string, before: boolean) => {
    const ids = g.rows.map((r) => r.recordId);
    const m = dropMove(ids, dragged, target, before);
    if (!m) return;
    void run(dragged, () => port.reorder(dragged, m.before, m.undoBefore), REORDER_NOTICE);
  };

  const moveInto = (g: DailyGroupVM, dragged: string, before: string | null) => {
    const src = vm.groups.find((x) => x.rows.some((r) => r.recordId === dragged));
    const undo = src
      ? src.rows[src.rows.findIndex((r) => r.recordId === dragged) + 1]?.recordId ?? null
      : null;
    void run(
      dragged,
      () => port.move(dragged, { caseId: g.caseId ?? "", beforeRecordId: before }, undo),
      { kind: "done", text: `已改挂到 ${g.caseName}` },
    );
  };

  const deleteRow = (id: string) => {
    void run(id, () => port.remove(id), DELETED_NOTICE);
  };

  const deleteGroup = (g: DailyGroupVM) => {
    void run(g.key, () => port.removeGroup(g.caseId), {
      kind: "deleted",
      text: `已删除 ${g.caseName} 下的日常`,
    });
  };

  const primaries = vm.options.primaries;

  return (
    <div className="bcm2-daily" data-view="daily">
      <div className="bcm2-daily-toolbar">
        <div className="bcm2-daily-filter" role="group" aria-label="一级筛选">
          <button
            type="button"
            className="bcm2-chip"
            data-primary=""
            aria-pressed={primary === null}
            onClick={() => {
              setPrimary(null);
              prefs.set({ ...prefs.get(), primary: null });
            }}
          >
            全部
          </button>
          {primaries.map((p) => (
            <button
              key={p}
              type="button"
              className="bcm2-chip"
              data-primary={p}
              {...(primaryColorStyle(vm.options.primaryColors[p] ?? "") ?? {})}
              aria-pressed={primary === p}
              onClick={() => {
                setPrimary(p);
                prefs.set({ ...prefs.get(), primary: p });
              }}
            >
              {p}
            </button>
          ))}
        </div>
        <div className="bcm2-daily-status-tabs" role="tablist">
          {STATUS_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              className="bcm2-tab"
              data-status={t.id}
              aria-selected={status === t.id}
              onClick={() => {
                setStatus(t.id);
                prefs.set({ ...prefs.get(), status: t.id });
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
        <span className="bcm2-count">
          未完成 {vm.counts.open} · 已完成 {vm.counts.done}
        </span>
        <button
          type="button"
          className="bcm2-daily-new mod-cta"
          {...write}
          disabled={write.disabled || !vm.ready}
          onClick={() => setForm({ kind: "new", caseId: null })}
        >
          ＋新建日常
        </button>
      </div>
      {form ? (
        <div className="bcm2-daily-editor">
          <DailyForm
            mode={form}
            options={vm.options}
            port={port}
            writable={writable}
            defaultPrimary={primary}
            onClose={() => setForm(null)}
            onSaved={(res, label) => {
              setForm(null);
              showNotice({
                kind: "done",
                text: `已保存：${label}`,
                undo: res.undo ? () => { void res.undo?.().then(() => refresh()); } : undefined,
              });
              refresh();
            }}
          />
        </div>
      ) : null}
      {editCase ? (
        <div className="bcm2-daily-editor">
          <CaseForm
            mode="edit"
            row={editCase}
            options={vm.options}
            revision={vm.revision}
            store={store}
            writable={writable}
            errorText={errorText}
            onClose={() => setEditCase(null)}
            onSaved={() => {
              setEditCase(null);
              refresh();
            }}
          />
        </div>
      ) : null}
      {!vm.ready ? (
        <p className="bcm2-daily-pending">日常数据暂不可用</p>
      ) : vm.groups.length === 0 ? (
        <p className="bcm2-empty">暂无日常</p>
      ) : (
        <div className="bcm2-daily-list">
          {vm.groups.map((g) => (
            <DailyGroup
              key={g.key}
              group={g}
              canMoveUp={g.caseId ? linkedIds.indexOf(g.caseId) > 0 : false}
              canMoveDown={g.caseId ? linkedIds.indexOf(g.caseId) < linkedIds.length - 1 : false}
              writable={writable}
              focusId={focus}
              busyIds={busyIds}
              failed={failed}
              onRetry={retry}
              onAdd={() => setForm({ kind: "new", caseId: g.caseId })}
              onEditCase={() => {
                if (g.case) setEditCase(g.case);
              }}
              onDeleteGroup={() => setConfirmGroup(g)}
              onEditRow={(row) => setForm({ kind: "edit", row })}
              onDeleteRow={(row) => deleteRow(row.recordId)}
              onMoveGroup={(dir) => moveGroup(g, dir)}
              onMoveRow={(id, dir) => moveRow(g, id, dir)}
              onDropGroup={(draggedCaseId, before) => dropGroup(draggedCaseId, g.key, before)}
              onDropRow={(dragged, target, before) => dropRow(g, dragged, target, before)}
              onMoveInto={(dragged, before) => moveInto(g, dragged, before)}
            />
          ))}
        </div>
      )}
      {confirmGroup ? (
        <Confirm
          kind="daily-group"
          title={`删除「${confirmGroup.caseName}」下的全部日常？`}
          text="只删该组下的日常，不删大事项；可在回收站整组恢复。"
          cancelText="取消"
          okText="删除"
          onCancel={() => setConfirmGroup(null)}
          onOk={() => {
            const g = confirmGroup;
            setConfirmGroup(null);
            deleteGroup(g);
          }}
        />
      ) : null}
      {toast.notice && layer
        ? createPortal(
            <Toast
              kind={toast.notice.kind}
              text={toast.notice.text}
              undo={toast.notice.undo}
              leaving={toast.leaving}
              onUndo={() => {
                toast.notice?.undo?.();
                toast.beginLeave();
              }}
            />,
            layer,
          )
        : null}
    </div>
  );
}
