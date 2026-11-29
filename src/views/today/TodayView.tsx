import { useEffect, useMemo, useRef, useState, useCallback, type ReactElement } from "react";
import { createPortal } from "react-dom";
import type { DoneResult, ItemRow } from "../../modules/store/contract";
import { useServices, writeControlProps } from "../shared/services";
import { BOTTOM_TITLE, type TodayFilter } from "./today-layout";
import type { TodayPort, TodayVM } from "./today-port";
import { createStoreTodayPort } from "./today-port-store";
import { createTodayPrefs, type TodayPrefsStore } from "./today-prefs";
import { useTodayDrop } from "./useTodayDrop";
import { useTodayMarks } from "./useTodayMarks";
import { useFlowToast } from "../flow/useFlowToast";
import { Toast } from "../../ui/toast/Toast";
import { TodayFilterBar } from "./blocks/TodayFilterBar";
import { TodayCards } from "./blocks/TodayCards";
import { TodayUndated } from "./blocks/TodayUndated";
import { BottomSection } from "./blocks/BottomSection";
import { FixedRow } from "./blocks/FixedRow";
import { zoneLocal } from "../shared/zone-local";
import { DoneDayList } from "../flow/blocks/DoneDayList";
import { ItemForm } from "../flow/forms/ItemForm";
import type { Draft } from "../flow/forms/item-form-model";

const EMPTY_IDS: ReadonlySet<string> = new Set();
const EMPTY_ERRORS: ReadonlyMap<string, string> = new Map();
export const FIXED_DONE_TITLE = "今天已打卡";
function mq(q: string): boolean { return typeof window.matchMedia === "function" && window.matchMedia(q).matches; }

export interface TodayViewProps { port?: TodayPort; prefs?: TodayPrefsStore }
export function TodayView(props: TodayViewProps): ReactElement {
  const { store, clock, tz, errorText, layer, go } = useServices();
  const openFixed = (row: { kind: "routine" | "daily"; recordId: string; actId: string | null }): void =>
    go(row.kind === "routine" ? { view: "routine", focus: row.actId ?? row.recordId } : { view: "daily", focus: row.recordId });
  // errorText 可能每次渲染都是新函数，用 ref 免得端口重建、重复订阅
  const errorTextRef = useRef(errorText);
  errorTextRef.current = errorText;
  const fallback = useMemo(() => createStoreTodayPort(store, (e) => errorTextRef.current(e)), [store]);
  const port = props.port ?? fallback;
  const prefsFallback = useMemo(() => createTodayPrefs(), []);
  const prefs = props.prefs ?? prefsFallback;
  const [filter, setFilter] = useState<TodayFilter>(() => {
    const p = prefs.get();
    return { who: p.who, primary: p.primary, priority: p.priority };
  });
  const filterRef = useRef(filter);
  filterRef.current = filter;
  const [vm, setVm] = useState<TodayVM>(() => port.load(filter));
  const refresh = useCallback(() => setVm(port.load(filterRef.current)), [port]);
  useEffect(() => { refresh(); }, [filter, refresh]);
  useEffect(() => port.subscribe(refresh), [port, refresh]);
  const [collapsed, setCollapsed] = useState(() => !prefs.get().bottomOpen);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [itemDraft, setItemDraft] = useState<Draft | undefined>();
  const toast = useFlowToast();
  const onDrop = useTodayDrop({ port, vm, showNotice: toast.showNotice, refresh });
  const marks = useTodayMarks({ port, showNotice: toast.showNotice, refresh });
  const writable = store.source().writable;
  const today = clock.formatLocal(clock.now().toISOString(), tz, "date");
  const dragEnabled = writable && !mq("(hover: none)") && !mq("(max-width: 639px)");
  const write = writeControlProps(writable);
  const doneResult: DoneResult = { view: "done", days: vm.done, rows: vm.done.flatMap((d) => d.rows), counts: { visible: vm.counts.done, botsHidden: 0 }, options: vm.options, revision: vm.revision };
  const onToggleItem = (row: ItemRow): void => marks.completeItem(row.recordId, row.work || row.short || row.recordId);
  const onEditItem = (row: ItemRow): void => setEditingId((prev) => (prev === row.recordId ? null : row.recordId));
  const renderEdit = (row: ItemRow): ReactElement => (
    <ItemForm key={`edit-${row.recordId}`} mode="edit" row={row} options={vm.options} revision={vm.revision} store={store}
      clock={clock} tz={tz} writable={writable} errorText={errorText}
      onClose={() => setEditingId(null)} onSaved={() => { setEditingId(null); refresh(); }} />
  );
  return (
    <div className="bcm2-today">
      <div className="bcm2-today-toolbar">
        <TodayFilterBar filter={filter} primaries={vm.options.primaries} primaryColors={vm.options.primaryColors}
          priorityColorKey={vm.options.priorityColorKey} counts={vm.counts.who}
          onChange={(patch) => { setFilter((prev) => ({ ...prev, ...patch })); prefs.set(patch); }} />
        <button type="button" className="bcm2-btn" data-role="new-item" aria-expanded={newOpen ? "true" : "false"} {...write}
          onClick={() => setNewOpen((v) => !v)}>＋新建事项</button>
      </div>
      {newOpen ? (
        <ItemForm key="new-item" mode="new" options={vm.options} revision={vm.revision} store={store} clock={clock} tz={tz}
          writable={writable} errorText={errorText} savedDraft={itemDraft} onDraftChange={setItemDraft}
          onClose={() => { setNewOpen(false); setItemDraft(undefined); }}
          onSaved={() => { setNewOpen(false); setItemDraft(undefined); refresh(); }} />
      ) : null}
      <TodayCards cards={vm.cards} clock={clock} tz={tz} writable={writable} dragEnabled={dragEnabled}
        leavingIds={marks.leavingIds} savingIds={marks.busyIds} editingId={editingId}
        onToggleItem={onToggleItem} onEditItem={onEditItem} onDrop={onDrop} renderEdit={renderEdit} />
      <TodayUndated undated={vm.undated} clock={clock} tz={tz} writable={writable}
        leavingIds={marks.leavingIds} savingIds={marks.busyIds} editingId={editingId}
        onToggleItem={onToggleItem} onEditItem={onEditItem} renderEdit={renderEdit} />
      <BottomSection title={BOTTOM_TITLE} count={vm.fixed.length} collapsed={collapsed}
        onToggle={() => { const next = !collapsed; setCollapsed(next); prefs.set({ bottomOpen: !next }); }}>
        {vm.fixed.map((row) => (
          <div className="bcm2-row-wrap" key={row.rowId}>
            <FixedRow row={row} writable={writable} busy={marks.busyIds.has(row.rowId)}
              zoneLocal={zoneLocal(row, today, clock, tz)}
              onCheck={() => marks.toggleFixed(row)} onSkip={() => marks.skipFixed(row)} onEdit={() => openFixed(row)} />
          </div>
        ))}
      </BottomSection>
      <section className="bcm2-today-done" aria-label="已完成">
        {vm.fixedDone.length > 0 ? (
          <section className="bcm2-group bcm2-today-done-fixed" data-day={vm.day}>
            <header className="bcm2-group-head">
              <h3 className="bcm2-group-name">{FIXED_DONE_TITLE}</h3>
              <span className="bcm2-count">{vm.fixedDone.length}</span>
            </header>
            <div className="bcm2-rows">
              {vm.fixedDone.map((row) => (
                <div className="bcm2-row-wrap" key={row.rowId}>
                  <FixedRow row={row} writable={writable} busy={marks.busyIds.has(row.rowId)}
                    zoneLocal={zoneLocal(row, today, clock, tz)}
                    onCheck={() => marks.toggleFixed(row)} onEdit={() => openFixed(row)} />
                </div>
              ))}
            </div>
          </section>
        ) : null}
        <DoneDayList result={doneResult} clock={clock} tz={tz} writable={writable} savingIds={marks.busyIds}
          failedIds={EMPTY_IDS} leavingIds={EMPTY_IDS} rowErrors={EMPTY_ERRORS} restore={null}
          onToggle={(recordId) => marks.uncompleteItem(recordId)} onRetry={() => {}} onRestorePick={() => {}} onRestoreCancel={() => {}} />
      </section>
      {toast.notice && layer
        ? createPortal(
            <Toast kind={toast.notice.kind} text={toast.notice.text} undo={toast.notice.undo} leaving={toast.leaving}
              onUndo={() => { toast.notice?.undo?.(); toast.beginLeave(); }} />,
            layer,
          )
        : null}
    </div>
  );
}
