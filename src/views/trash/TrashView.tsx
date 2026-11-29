import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import type { TrashResult, TrashRow as TrashRowData } from "../../modules/store/contract";
import { useServices, writeControlProps } from "../shared/services";
import { ConfirmDialog } from "../../ui/confirm/ConfirmDialog";
import { TrashRow, trashSource, type TrashSource } from "./TrashRow";

const SOURCE_TABS: readonly { id: TrashSource | "all"; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "item", label: "未完事项" },
  { id: "routine", label: "例行" },
  { id: "daily", label: "日常" },
  { id: "people", label: "人员" },
];

function emptyTrash(): TrashResult {
  return {
    view: "trash",
    rows: [],
    counts: { all: 0, visible: 0, byKind: { case: 0, item: 0, routine: 0, "routine-act": 0, daily: 0, "daily-group": 0, person: 0 } },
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

function sortRows(rows: readonly TrashRowData[]): TrashRowData[] {
  return [...rows].sort((a, b) => {
    const ta = Date.parse(a.deletedAt);
    const tb = Date.parse(b.deletedAt);
    if (Number.isNaN(ta) || Number.isNaN(tb)) return a.deletedAt < b.deletedAt ? 1 : a.deletedAt > b.deletedAt ? -1 : 0;
    return tb - ta;
  });
}

export function TrashView(): ReactElement {
  const { store, clock, tz, errorText } = useServices();
  const [result, setResult] = useState<TrashResult>(emptyTrash);
  const [savingIds, setSavingIds] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState<ReadonlyMap<string, string>>(new Map());
  const [confirm, setConfirm] = useState<{ kind: "one"; trashId: string; title: string } | { kind: "all" } | null>(null);
  const [allError, setAllError] = useState<string | null>(null);
  const [source, setSource] = useState<TrashSource | "all">("all");
  const resultRef = useRef(result);
  resultRef.current = result;

  const refresh = useCallback(() => {
    const next = store.query({ view: "trash" });
    resultRef.current = next;
    setResult(next);
  }, [store]);

  useEffect(() => {
    refresh();
    const off = store.subscribe(() => refresh());
    return off;
  }, [store, refresh]);

  const writable = store.source().writable;
  const write = writeControlProps(writable);

  const onRestore = useCallback(
    async (trashId: string) => {
      setSavingIds((prev) => {
        const next = new Set(prev);
        next.add(trashId);
        return next;
      });
      setFailed((prev) => {
        if (!prev.has(trashId)) return prev;
        const next = new Map(prev);
        next.delete(trashId);
        return next;
      });
      const res = await store.apply({ kind: "trash.restore", trashId, expectRevision: resultRef.current.revision });
      setSavingIds((prev) => {
        const next = new Set(prev);
        next.delete(trashId);
        return next;
      });
      if (res.ok) {
        refresh();
        return;
      }
      const msg = errorText(res.error);
      setFailed((prev) => {
        const next = new Map(prev);
        next.set(trashId, msg);
        return next;
      });
    },
    [store, errorText, refresh],
  );

  const onPurge = useCallback(
    async (trashId: string) => {
      setSavingIds((prev) => {
        const next = new Set(prev);
        next.add(trashId);
        return next;
      });
      setFailed((prev) => {
        if (!prev.has(trashId)) return prev;
        const next = new Map(prev);
        next.delete(trashId);
        return next;
      });
      const res = await store.apply({ kind: "trash.purge", trashId, expectRevision: resultRef.current.revision });
      setSavingIds((prev) => {
        const next = new Set(prev);
        next.delete(trashId);
        return next;
      });
      if (res.ok) {
        refresh();
        return;
      }
      const msg = errorText(res.error);
      setFailed((prev) => {
        const next = new Map(prev);
        next.set(trashId, msg);
        return next;
      });
    },
    [store, errorText, refresh],
  );

  const onPurgeAll = useCallback(
    async () => {
      setAllError(null);
      const res = await store.apply({ kind: "trash.purgeAll", expectRevision: resultRef.current.revision });
      if (res.ok) {
        refresh();
        return;
      }
      setAllError(errorText(res.error));
    },
    [store, errorText, refresh],
  );

  const rows = sortRows(result.rows);
  const visible = source === "all" ? rows : rows.filter((r) => trashSource(r.kind) === source);

  return (
    <section className="bcm2-trash">
      <div className="bcm2-trash-head">
        <div className="bcm2-trash-filter" role="group" aria-label="来源筛选">
          {SOURCE_TABS.map((t) => (
            <button key={t.id} type="button" className="bcm2-chip" data-source={t.id} aria-pressed={source === t.id} onClick={() => setSource(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <button type="button" className="bcm2-btn" data-role="purge-all" data-danger="true" disabled={write.disabled || rows.length === 0} title={write.title} onClick={() => setConfirm({ kind: "all" })}>全部清空</button>
        {allError ? <p className="bcm2-row-error">{allError}</p> : null}
      </div>
      {visible.length === 0 ? (
        <p className="bcm2-placeholder">{rows.length === 0 ? "回收站是空的" : "该来源没有条目"}</p>
      ) : (
        <div className="bcm2-trash-list">
          {visible.map((row) => (
            <TrashRow
              key={row.trashId}
              row={row}
              clock={clock}
              tz={tz}
              writable={writable}
              saving={savingIds.has(row.trashId)}
              failed={failed.has(row.trashId)}
              errorMessage={failed.get(row.trashId) ?? null}
              onRestore={() => void onRestore(row.trashId)}
              onPurge={() => setConfirm({ kind: "one", trashId: row.trashId, title: row.title })}
            />
          ))}
        </div>
      )}
      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.kind === "one" ? `彻底删除「${confirm.title}」？` : `清空回收站 ${rows.length} 条？`}
        body="会从回收站移除并归档到 _trash，无法在插件里恢复。"
        confirmLabel={confirm?.kind === "one" ? "彻底删除" : "全部清空"}
        danger
        onCancel={() => setConfirm(null)}
        onConfirm={() => { const c = confirm; setConfirm(null); if (c?.kind === "one") void onPurge(c.trashId); else if (c?.kind === "all") void onPurgeAll(); }}
      />
    </section>
  );
}
