import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { createPortal } from "react-dom";
import type { ItemRow } from "../../modules/store/contract";
import { useServices } from "../shared/services";
import { CalendarGrid, monthWeeks, weekOf, visibleRange, shiftAnchor, rangeTitle, type CalendarMode, type CalendarScale } from "../../ui/calendar-view/contract";
import { zoneLocal } from "../shared/zone-local";
import type { CalendarDayListVM, CalendarEntryVM, CalendarMoveRef, CalendarPort, CalendarRangeVM, CalendarRoutineVM, CalendarWho } from "./calendar-port";
import { createStoreCalendarPort } from "./calendar-port-store";
import { createCalendarPrefs, type CalendarPrefsStore } from "./calendar-prefs";
import { cellEntries, legendOf, NOT_READY_TEXT } from "./calendar-layout";
import { useCalendarMove } from "./useCalendarMove";
import { useTodayMarks } from "../today/useTodayMarks";
import { useFlowToast } from "../flow/useFlowToast";
import { Toast } from "../../ui/toast/Toast";
import { ItemForm } from "../flow/forms/ItemForm";
import { ITEM_DRAG_TYPE } from "../today/blocks/TodayCard";
import { CalendarHead } from "./blocks/CalendarHead";
import { CalendarEntry } from "./blocks/CalendarEntry";
import { RoutineDot } from "./blocks/RoutineDot";
import { DayList, type DayListTab } from "./blocks/DayList";

function mq(q: string): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(q).matches;
}

export interface CalendarViewProps {
  port?: CalendarPort;
  prefs?: CalendarPrefsStore;
}

export function CalendarView(props: CalendarViewProps): ReactElement {
  const { store, clock, tz, errorText, go, layer } = useServices();
  const errorTextRef = useRef(errorText);
  errorTextRef.current = errorText;

  const port = useMemo(
    () => props.port ?? createStoreCalendarPort(store, clock, (e) => errorTextRef.current(e)),
    [props.port, store, clock],
  );
  const prefs = useMemo(() => props.prefs ?? createCalendarPrefs(), [props.prefs]);

  const narrow = mq("(max-width: 639px)");
  const today = clock.formatLocal(clock.now().toISOString(), tz, "date");

  const [mode, setMode] = useState<CalendarMode>(narrow ? "week" : prefs.get().mode);
  const [scale, setScale] = useState<CalendarScale>(prefs.get().scale);
  const [who, setWho] = useState<CalendarWho>(prefs.get().who);
  const [collapsed, setCollapsed] = useState<boolean>(!prefs.get().bottomOpen);
  const [anchor, setAnchor] = useState<string>(today);
  const [selected, setSelected] = useState<string>(today);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [tab, setTab] = useState<DayListTab>("open");
  const [editingId, setEditingId] = useState<string | null>(null);

  const range = useMemo(() => visibleRange(mode, anchor), [mode, anchor]);
  const loadAll = useCallback(
    (): { vm: CalendarRangeVM; list: CalendarDayListVM } => ({
      vm: port.load({ from: range.from, to: range.to, who, mode, anchor }),
      list: port.loadDay(selected, who),
    }),
    [port, range.from, range.to, who, selected, mode, anchor],
  );
  const [data, setData] = useState(loadAll);
  const refresh = useCallback(() => setData(loadAll()), [loadAll]);
  useEffect(() => {
    refresh();
  }, [refresh]);
  useEffect(() => port.subscribe(refresh), [port, refresh]);

  const weeks = mode === "month"
    ? monthWeeks(Number(anchor.slice(0, 4)), Number(anchor.slice(5, 7)), today)
    : [weekOf(anchor, today)];
  const dayMap = useMemo(() => new Map(data.vm.days.map((d) => [d.day, d] as const)), [data.vm.days]);

  const toast = useFlowToast();
  const mover = useCalendarMove({ port, showNotice: toast.showNotice, refresh });
  const marks = useTodayMarks({ port, showNotice: toast.showNotice, refresh });
  const writable = store.source().writable;
  const dragEnabled = writable && !mq("(hover: none)") && !narrow;
  const busyIds = useMemo(() => new Set([...marks.busyIds, ...mover.savingIds]), [marks.busyIds, mover.savingIds]);

  const timeText = (e: CalendarEntryVM): string | null =>
    e.time !== undefined ? e.time : e.due.includes("T") ? clock.formatLocal(e.due, tz, "time") : null;

  const itemsOf = (day: string): readonly ReactElement[] =>
    cellEntries(dayMap.get(day)?.entries ?? [], mode).map((e) => (
      <CalendarEntry
        key={e.key}
        entry={e}
        timeText={timeText(e)}
        dragEnabled={dragEnabled}
        saving={mover.savingIds.has(e.recordId)}
        failed={mover.failedIds.has(e.recordId)}
        onRetry={() => mover.retry(e.recordId)}
      />
    ));

  const openRoutine = (actId: string | null, recordId: string): void => {
    go({ view: "routine", focus: actId ?? recordId });
  };

  /** 动作时区与页头不同时的设备当地时刻（跨日按设备日反推，见 zone-local）。 */
  const localTimeOf = (day: string) => (r: Pick<CalendarRoutineVM, "time" | "zone">): string | null =>
    zoneLocal(r, day, clock, tz)?.local ?? null;

  const cornerOf = (day: string): ReactElement | null => {
    const routines = dayMap.get(day)?.routines ?? [];
    if (routines.length === 0) return null;
    return (
      <RoutineDot
        routines={routines}
        localTimeOf={localTimeOf(day)}
        zoneLabel={(z) => clock.zoneLabel(z)}
        onOpen={(r) => openRoutine(r.actId, r.recordId)}
      />
    );
  };

  const onDropData = (day: string, recordId: string): void => {
    let ref: CalendarMoveRef | null = null;
    for (const d of data.vm.days) {
      const e = d.entries.find((x) => x.recordId === recordId);
      if (e) {
        ref = { source: e.source, recordId, due: e.due };
        break;
      }
    }
    if (!ref) {
      const row = data.list.open.items.find((x) => x.recordId === recordId);
      if (row) {
        ref = { source: row.kind === "临时追加" ? "temp" : "item", recordId, due: row.due };
      }
    }
    if (!ref) {
      const c = (data.list.open.cases ?? []).find((x) => x.caseId === recordId);
      if (c) {
        ref = { source: "case", recordId, due: c.due ?? null };
      }
    }
    if (!ref) return;
    mover.move(ref, day);
  };

  const onSelect = (day: string): void => {
    setSelected(day);
    setEditingId(null);
  };

  const isToday = selected === today;
  // A 0.0.5 定稿：nextTime 已换算到设备时区（e4d85b3）。
  const nextTime = data.list.nextTime ?? null;

  const renderEdit = (row: ItemRow): ReactElement => (
    <ItemForm
      key={`edit-${row.recordId}`}
      mode="edit"
      row={row}
      options={data.vm.options}
      revision={data.vm.revision}
      store={store}
      clock={clock}
      tz={tz}
      writable={writable}
      errorText={errorText}
      onClose={() => setEditingId(null)}
      onSaved={() => {
        setEditingId(null);
        refresh();
      }}
    />
  );

  return (
    <div className="bcm2-cal" data-narrow={narrow ? "true" : undefined}>
      <CalendarHead
        mode={mode}
        title={rangeTitle(mode, anchor)}
        who={who}
        legend={legendOf(data.vm.options)}
        onPrev={() => {
          setAnchor((a) => shiftAnchor(mode, a, -1));
          setExpanded(null);
        }}
        onNext={() => {
          setAnchor((a) => shiftAnchor(mode, a, 1));
          setExpanded(null);
        }}
        onToday={() => {
          setAnchor(today);
          setSelected(today);
          setExpanded(null);
        }}
        onMode={(m) => {
          setMode(m);
          setExpanded(null);
          prefs.set({ mode: m });
        }}
        onWho={(w) => {
          setWho(w);
          prefs.set({ who: w });
        }}
      />
      {data.vm.ready ? null : (
        <p className="bcm2-cal-pending" role="status">
          {NOT_READY_TEXT}
        </p>
      )}
      <div className="bcm2-cal-body">
        <div className="bcm2-seg bcm2-cal-scale" data-role="scale" role="group" aria-label="显示比例">
          {([["max", "Max"], ["80", "80%"]] as const).map(([v, label]) => (
            <button
              key={v}
              type="button"
              className="bcm2-seg-btn"
              data-value={v}
              aria-pressed={scale === v}
              onClick={() => {
                setScale(v);
                prefs.set({ scale: v });
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <CalendarGrid
          stacked={narrow}
          mode={mode}
          scale={scale}
          weeks={weeks}
          expandedDay={expanded}
          selectedDay={selected}
          itemsOf={itemsOf}
          cornerOf={cornerOf}
          onExpand={setExpanded}
          onSelect={onSelect}
          dropType={dragEnabled ? ITEM_DRAG_TYPE : undefined}
          onDropData={dragEnabled ? onDropData : undefined}
        />
      </div>
      <DayList
        list={data.list}
        isToday={isToday}
        tab={tab}
        onTab={setTab}
        collapsed={collapsed}
        onToggleBottom={() => {
          const next = !collapsed;
          setCollapsed(next);
          prefs.set({ bottomOpen: !next });
        }}
        nextTime={nextTime}
        zoneOf={(r) => zoneLocal(r, selected, clock, tz)}
        clock={clock}
        tz={tz}
        writable={writable}
        dragEnabled={dragEnabled}
        busyIds={busyIds}
        leavingIds={marks.leavingIds}
        failedIds={mover.failedIds}
        errorOf={mover.errorOf}
        editingId={editingId}
        onToggleItem={(row) => {
          if (tab === "open") {
            marks.completeItem(row.recordId, row.work || row.short || row.recordId);
          } else {
            marks.uncompleteItem(row.recordId);
          }
        }}
        onEditItem={(row) => setEditingId((p) => (p === row.recordId ? null : row.recordId))}
        onDeleteItem={(row) => {
          void port.deleteItem(row.recordId).then((res) => {
            if (res.ok) {
              const undoFn = res.undo;
              const undo =
                undoFn === undefined
                  ? undefined
                  : (): void => {
                      void undoFn().then((u) => {
                        if (!u.ok) toast.showNotice({ kind: "error", text: u.message });
                        refresh();
                      });
                    };
              toast.showNotice({ kind: "deleted", text: "已移入回收站", undo });
            } else {
              toast.showNotice({ kind: "error", text: res.message });
            }
            refresh();
          });
        }}
        onRetryItem={(row) => mover.retry(row.recordId)}
        onRetryCase={(caseId) => mover.retry(caseId)}
        onCheckFixed={(row) => marks.toggleFixed(row)}
        onSkipFixed={(row) => marks.skipFixed(row)}
        onOpenRoutine={(row) => (row.kind === "daily" ? go({ view: "daily", focus: row.recordId }) : openRoutine(row.actId, row.recordId))}
        renderEdit={renderEdit}
      />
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
