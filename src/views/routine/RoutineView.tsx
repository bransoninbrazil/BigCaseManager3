import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { useServices } from "../shared/services";
import { writeControlProps } from "../shared/services";
import { useFlowToast } from "../flow/useFlowToast";
import { Toast } from "../../ui/toast/Toast";
import { usePageWrites } from "../shared/usePageWrites";
import { primaryColorStyle } from "../shared/color-style";
import { stepMove, dropMove } from "../shared/order-move";
import { createPagePrefs, DEFAULT_ROUTINE_PREFS, type PagePrefs, type PagePrefsOf } from "../shared/page-prefs";
import type { RoutinePort, RoutineVM } from "./routine-port";
import { createStoreRoutinePort } from "./routine-port-store";
import { RoutineGroup } from "./RoutineGroup";
import { RoutineForm, type RoutineFormMode } from "./RoutineForm";

export interface RoutineViewProps {
  port?: RoutinePort;
  prefs?: PagePrefs<PagePrefsOf<"routine">>;
}

export function RoutineView(props: RoutineViewProps): ReactElement {
  const { store, clock, tz, errorText, route, layer } = useServices();

  const errorTextRef = useRef(errorText);
  errorTextRef.current = errorText;

  const port = useMemo(
    () => props.port ?? createStoreRoutinePort(store, (e) => errorTextRef.current(e)),
    [props.port, store],
  );
  const prefs = useMemo(
    () => props.prefs ?? createPagePrefs("routine", DEFAULT_ROUTINE_PREFS),
    [props.prefs],
  );

  const [primary, setPrimary] = useState<string | null>(() => prefs.get().primary);
  const [vm, setVm] = useState<RoutineVM>(() => port.load(primary));
  const [form, setForm] = useState<RoutineFormMode | null>(null);

  const refresh = useCallback(() => {
    setVm(port.load(primary));
  }, [port, primary]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => port.subscribe(refresh), [port, refresh]);

  const toast = useFlowToast();
  const writes = usePageWrites({ showNotice: toast.showNotice, refresh });

  const writable = store.source().writable;
  const write = writeControlProps(writable);
  const today = clock.formatLocal(clock.now().toISOString(), tz, "date");
  const focus = route?.view === "routine" ? route.focus ?? null : null;

  const focusedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!focus) return;
    if (focusedRef.current === focus) return;
    const el = document.querySelector<HTMLElement>(`[data-act-id="${CSS.escape(focus)}"]`);
    if (!el) return;
    focusedRef.current = focus;
    el.scrollIntoView?.({ block: "center" });
    el.focus();
  }, [focus, vm]);

  const groupIds = vm.groups.map((g) => g.recordId);

  const onMoveGroup = useCallback(
    (id: string, d: -1 | 1) => {
      const m = stepMove(groupIds, id, d);
      if (!m) return;
      void writes.run(id, () => port.reorderGroup(id, m.before, m.undoBefore), {
        kind: "done",
        text: "已调整顺序",
      });
    },
    [groupIds, port, writes],
  );

  const onDropGroup = useCallback(
    (dragged: string, target: string, before: boolean) => {
      const m = dropMove(groupIds, dragged, target, before);
      if (!m) return;
      void writes.run(dragged, () => port.reorderGroup(dragged, m.before, m.undoBefore), {
        kind: "done",
        text: "已调整顺序",
      });
    },
    [groupIds, port, writes],
  );

  const onDeleteGroup = useCallback(
    (g: RoutineVM["groups"][number]) => {
      void writes.run(g.recordId, () => port.deleteGroup(g.recordId), {
        kind: "deleted",
        text: "已移入回收站",
      });
    },
    [port, writes],
  );

  const onMoveAct = useCallback(
    (g: RoutineVM["groups"][number], actId: string, d: -1 | 1) => {
      const actIds = g.acts.map((a) => a.actId);
      const m = stepMove(actIds, actId, d);
      if (!m) return;
      void writes.run(actId, () => port.reorderAct(g.recordId, actId, m.before, m.undoBefore), {
        kind: "done",
        text: "已调整顺序",
      });
    },
    [port, writes],
  );

  const onDropAct = useCallback(
    (g: RoutineVM["groups"][number], dragged: string, target: string, before: boolean) => {
      const actIds = g.acts.map((a) => a.actId);
      const m = dropMove(actIds, dragged, target, before);
      if (!m) return;
      void writes.run(dragged, () => port.reorderAct(g.recordId, dragged, m.before, m.undoBefore), {
        kind: "done",
        text: "已调整顺序",
      });
    },
    [port, writes],
  );

  const onDeleteAct = useCallback(
    (g: RoutineVM["groups"][number], actId: string) => {
      void writes.run(actId, () => port.deleteAct(g.recordId, actId), {
        kind: "deleted",
        text: "已移入回收站",
      });
    },
    [port, writes],
  );

  return (
    <div className="bcm2-routine" data-view="routine">
      <div className="bcm2-routine-toolbar">
        <div className="bcm2-routine-filter" role="group" aria-label="一级筛选">
          <button
            type="button"
            className="bcm2-chip"
            data-primary=""
            aria-pressed={primary === null}
            onClick={() => {
              setPrimary(null);
              prefs.set({ primary: null });
            }}
          >
            全部
          </button>
          {vm.options.primaries.map((p) => (
            <button
              key={p}
              type="button"
              className="bcm2-chip"
              data-primary={p ?? ""}
              {...(primaryColorStyle(vm.options.primaryColors[p ?? ""] ?? "") ?? {})}
              aria-pressed={primary === p}
              onClick={() => {
                setPrimary(p);
                prefs.set({ primary: p });
              }}
            >
              {p}
            </button>
          ))}
        </div>
        <span className="bcm2-count">
          {vm.counts.groups} 组 · {vm.counts.acts} 个动作
        </span>
        <button
          type="button"
          className="bcm2-routine-new mod-cta"
          disabled={write.disabled || !vm.ready}
          title={write.title}
          onClick={() => setForm({ kind: "new" })}
        >
          ＋新建例行
        </button>
      </div>
      {form ? (
        <div className="bcm2-routine-editor">
          <RoutineForm
            mode={form}
            options={vm.options}
            port={port}
            writable={writable}
            today={today}
            defaultPrimary={primary}
            onClose={() => setForm(null)}
            onSaved={(res, label) => {
              setForm(null);
              toast.showNotice({
                kind: "done",
                text: `已保存：${label}`,
                undo: res.undo
                  ? () => {
                      void res.undo?.().then(() => refresh());
                    }
                  : undefined,
              });
              refresh();
            }}
          />
        </div>
      ) : null}
      {!vm.ready ? (
        <p className="bcm2-routine-pending">例行数据暂不可用</p>
      ) : vm.groups.length === 0 ? (
        <p className="bcm2-empty">暂无例行</p>
      ) : null}
      <div className="bcm2-routine-list">
        {vm.groups.map((g, i) => (
          <RoutineGroup
            key={g.recordId}
            group={g}
            canMoveUp={i > 0}
            canMoveDown={i < vm.groups.length - 1}
            writable={writable}
            tz={tz}
            zoneName={(z) => clock.zoneLabel(z)}
            focusActId={focus}
            busyIds={writes.busyIds}
            failed={writes.failed}
            onRetry={writes.retry}
            onAddAct={() => setForm({ kind: "addAct", group: g })}
            onEditGroup={() => setForm({ kind: "group", group: g })}
            onDeleteGroup={() => onDeleteGroup(g)}
            onEditAct={(a) => setForm({ kind: "act", group: g, act: a })}
            onDeleteAct={(a) => onDeleteAct(g, a.actId)}
            onMoveGroup={(d) => onMoveGroup(g.recordId, d)}
            onMoveAct={(id, d) => onMoveAct(g, id, d)}
            onDropGroup={(dragged, before) => onDropGroup(dragged, g.recordId, before)}
            onDropAct={(dragged, target, before) => onDropAct(g, dragged, target, before)}
          />
        ))}
      </div>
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
