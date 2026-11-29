import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import type { ApplyResult, FlowResult, FlowGroup, ItemRow as ItemRowData, Store } from "../../../modules/store/contract";
import type { TimezonePort } from "../../../modules/timezone/contract";
import type { DragActions } from "../useDragActions";
import type { ErrorTextCode } from "../../shared/services";
import { primaryColorStyle } from "../../shared/color-style";
import { ItemRow } from "./ItemRow";
import { RestorePick } from "./RestorePick";
import type { RowActions } from "../useRowActions";
import type { FlowSpec } from "../../../modules/store/contract";
import { RowMenu } from "./RowMenu";
import { DeferForm } from "./DeferForm";
import { NextDueForm } from "./NextDueForm";
import { StageHover } from "./StageHover";
import { ConfirmDialog } from "../../../ui/confirm/ConfirmDialog";
import { writeControlProps } from "../../shared/services";
import { CaseForm } from "../forms/CaseForm";
import { ItemForm } from "../forms/ItemForm";
import { unknownNameSet } from "../unknown-names";

export interface GroupListProps {
  result: FlowResult;
  clock: TimezonePort;
  tz: string;
  savingIds: ReadonlySet<string>;
  failedIds: ReadonlySet<string>;
  leavingIds: ReadonlySet<string>;
  writable: boolean;
  rowErrors: ReadonlyMap<string, string>;
  restore: { recordId: string; choices: readonly string[] } | null;
  onToggle(recordId: string, label: string, status: string): void;
  onRetry(recordId: string, label: string): void;
  onRestorePick(status: string): void;
  onRestoreCancel(): void;
  onSaved(res: ApplyResult): void;
  onDeleted(res: ApplyResult, label: string): void;
  store: Store;
  errorText(e: { code: ErrorTextCode }): string;
  rowActions: RowActions;
  pendingNextDue?: { recordId: string; label: string } | null;
  onNextDue?(dueIso: string): void;
  onNextDueCancel?(): void;
  dragActions?: DragActions;
  spec: FlowSpec;
  onSpecChange(patch: Partial<FlowSpec>): void;
}

function rowLabel(row: ItemRowData): string {
  return row.work || row.short || row.recordId;
}

function mq(q: string): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(q).matches;
}

function hoverDelayMs(el: Element | null): number {
  const node = el?.closest(".bcm2-root") ?? document.documentElement;
  const raw = getComputedStyle(node).getPropertyValue("--bcm2-hover-delay");
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) && n >= 0 ? n : 300;
}

export function GroupList(props: GroupListProps): ReactElement {
  const { result } = props;
  return (
    <>
      {result.groups.map((group) => (
        <GroupSection key={group.key || group.case?.caseId || "__none__"} group={group} {...props} />
      ))}
    </>
  );
}

function GroupSection(props: GroupListProps & { group: FlowGroup }): ReactElement {
  const { group, clock, tz, savingIds, failedIds, leavingIds, writable, rowErrors, restore, result } = props;
  const color = primaryColorStyle(group.colorKey);
  const caseId = group.case?.caseId ?? "";
  const hasCase = group.case !== null;
  const write = writeControlProps(writable);
  const rowDrag = writable && !mq("(hover: none)") && !mq("(max-width: 639px)");
  const groupDrag = !mq("(hover: none)") && !mq("(max-width: 639px)");
  const [editingCase, setEditingCase] = useState(false);
  const [editingItem, setEditingItem] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const unknown = useMemo(() => unknownNameSet(props.store), [props.store, result.revision]);
  const removeOwner = async (row: ItemRowData, name: string): Promise<void> => {
    const res = await props.store.apply({
      kind: "item.update",
      ref: { recordId: row.recordId },
      patch: { owners: row.owners.filter((o) => o !== name) },
      expectRevision: result.revision,
    });
    props.onSaved(res);
  };
  const [deferFor, setDeferFor] = useState<string | null>(null);
  const [cancelFor, setCancelFor] = useState<ItemRowData | null>(null);
  const [stageFor, setStageFor] = useState<string | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearOpen = (): void => {
    if (openTimer.current !== null) {
      clearTimeout(openTimer.current);
      openTimer.current = null;
    }
  };
  const clearClose = (): void => {
    if (closeTimer.current !== null) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };
  const stageStart = (recordId: string): void => {
    clearClose();
    clearOpen();
    openTimer.current = setTimeout(() => {
      openTimer.current = null;
      setStageFor(recordId);
    }, hoverDelayMs(sectionRef.current));
  };
  const stageEnd = (): void => {
    clearOpen();
    clearClose();
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null;
      setStageFor(null);
    }, 150);
  };
  const stageToggle = (recordId: string): void => {
    clearOpen();
    clearClose();
    setStageFor((v) => (v === recordId ? null : recordId));
  };
  useEffect(() => {
    if (stageFor === null) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        clearOpen();
        clearClose();
        setStageFor(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stageFor]);
  useEffect(
    () => () => {
      clearOpen();
      clearClose();
    },
    [],
  );
  const caseGroups = result.groups.filter((g) => g.case !== null);
  const caseIndex = caseGroups.findIndex((g) => g.case?.caseId === caseId);
  const isFirstCase = caseIndex <= 0;
  const isLastCase = caseIndex < 0 || caseIndex >= caseGroups.length - 1;
  const reorder = (dragged: string, beforeCaseId: string | null): void => {
    props.dragActions?.reorderCase(props.result, dragged, beforeCaseId);
  };
  const moveUp = (): void => {
    if (!hasCase || isFirstCase) return;
    const prev = caseGroups[caseIndex - 1];
    if (!prev?.case) return;
    reorder(caseId, prev.case.caseId);
  };
  const moveDown = (): void => {
    if (!hasCase || isLastCase) return;
    const nextNext = caseGroups[caseIndex + 2];
    reorder(caseId, nextNext?.case?.caseId ?? null);
  };
  const clearDrop = (): void => {
    const el = sectionRef.current;
    if (el) el.removeAttribute("data-drop");
  };
  const onDragStart = (e: React.DragEvent<HTMLButtonElement>): void => {
    if (!hasCase) return;
    e.dataTransfer.setData("text/bcm2-case", caseId);
    e.dataTransfer.effectAllowed = "move";
    sectionRef.current?.setAttribute("data-dragging", "source");
  };
  const onDragEnd = (): void => {
    sectionRef.current?.removeAttribute("data-dragging");
    const root = sectionRef.current?.closest(".bcm2-flow") ?? document;
    root.querySelectorAll("[data-drop]").forEach((el) => el.removeAttribute("data-drop"));
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>): void => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      moveUp();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      moveDown();
    }
  };
  const onDragOver = (e: React.DragEvent<HTMLElement>): void => {
    if (sectionRef.current?.getAttribute("data-dragging") === "source") return;
    if (e.dataTransfer.types.includes("text/bcm2-case")) {
      if (!hasCase) return;
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      const before = e.clientY < rect.top + rect.height / 2;
      e.currentTarget.setAttribute("data-drop", before ? "before" : "after");
      return;
    }
    if (e.dataTransfer.types.includes("text/bcm2-item")) {
      e.preventDefault();
      const dragged = draggedItemRow();
      if (dragged && isSameGroup(dragged)) {
        e.currentTarget.removeAttribute("data-drop");
        return;
      }
      if (!hasCase && dragged && dragged.kind !== "临时追加") {
        e.currentTarget.setAttribute("data-drop", "forbidden");
        return;
      }
      e.currentTarget.setAttribute("data-drop", "into");
    }
  };
  const onDragLeave = (e: React.DragEvent<HTMLElement>): void => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    e.currentTarget.removeAttribute("data-drop");
  };
  const onDrop = (e: React.DragEvent<HTMLElement>): void => {
    const drop = e.currentTarget.getAttribute("data-drop");
    e.currentTarget.removeAttribute("data-drop");
    if (e.dataTransfer.types.includes("text/bcm2-item")) {
      const recordId = e.dataTransfer.getData("text/bcm2-item") || draggedItemRecordId();
      if (!recordId) return;
      const dragged = result.rows.find((r) => r.recordId === recordId);
      if (!dragged) return;
      if (isSameGroup(dragged)) return;
      if (!hasCase && dragged.kind !== "临时追加") return;
      e.preventDefault();
      const to = { caseId: group.case?.caseId ?? null, primary: group.primary, secondary: group.secondary };
      props.dragActions?.moveItem(props.result, recordId, to, props.result.options.cases);
      return;
    }
    if (!hasCase) return;
    const dragged = e.dataTransfer.getData("text/bcm2-case");
    if (!dragged || dragged === caseId) return;
    e.preventDefault();
    let beforeCaseId: string | null;
    if (drop === "before") {
      beforeCaseId = caseId;
    } else {
      const next = caseGroups[caseIndex + 1];
      beforeCaseId = next?.case?.caseId ?? null;
    }
    reorder(dragged, beforeCaseId);
  };
  const draggedItemRecordId = (): string | null => {
    const el = document.querySelector("article[data-dragging=source]");
    return el?.getAttribute("data-record-id") ?? null;
  };
  const draggedItemRow = (): ItemRowData | null => {
    const id = draggedItemRecordId();
    if (!id) return null;
    return result.rows.find((r) => r.recordId === id) ?? null;
  };
  const isSameGroup = (row: ItemRowData): boolean => {
    return row.caseId === (group.case?.caseId ?? null) && row.primary === group.primary && row.secondary === group.secondary;
  };
  return (
    <section
      ref={sectionRef}
      className="bcm2-group"
      data-case-id={caseId}
      data-primary={group.primary ?? ""}
      data-secondary={group.secondary ?? ""}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      {...(color ?? {})}
    >
      <header className="bcm2-group-head">
        <i className="bcm2-bar" />
        <h3 className="bcm2-group-name">{group.case?.name || "未挂大事项"}</h3>
        <span className="bcm2-group-meta">{`${group.primary ?? ""}·${group.secondary ?? ""}`}</span>
        <span className="bcm2-count">{group.rows.length}</span>
        {hasCase ? (
          <div className="bcm2-actions">
            <button
              type="button"
              className="bcm2-icon"
              data-role="edit"
              {...write}
              onClick={() => setEditingCase((v) => !v)}
            />
            {groupDrag ? (
              <button
                type="button"
                className="bcm2-icon"
                data-role="drag"
                aria-label="拖动排序"
                draggable={writable}
                onDragStart={onDragStart}
                onDragEnd={onDragEnd}
                onKeyDown={onKeyDown}
                {...write}
              />
            ) : null}
            <button
              type="button"
              className="bcm2-icon"
              data-role="move-up"
              aria-label="上移"
              disabled={write.disabled || isFirstCase}
              title={write.title}
              onClick={moveUp}
            />
            <button
              type="button"
              className="bcm2-icon"
              data-role="move-down"
              aria-label="下移"
              disabled={write.disabled || isLastCase}
              title={write.title}
              onClick={moveDown}
            />
          </div>
        ) : null}
      </header>
      {editingCase && group.case ? (
        <CaseForm
          mode="edit"
          row={group.case}
          options={result.options}
          revision={result.revision}
          store={props.store}
          writable={writable}
          errorText={props.errorText}
          onClose={() => setEditingCase(false)}
          onSaved={(res) => {
            setEditingCase(false);
            props.onSaved(res);
          }}
          onDeleted={(res, label) => {
            setEditingCase(false);
            props.onDeleted(res, label);
          }}
        />
      ) : null}
      <div className="bcm2-rows">
        {group.rows.map((row) => {
          const label = rowLabel(row);
          const isRestore = restore !== null && restore.recordId === row.recordId;
          const isEditing = editingItem === row.recordId;
          return (
            <div className="bcm2-row-wrap" key={row.recordId}>
              <ItemRow
                row={row}
                clock={clock}
                tz={tz}
                saving={savingIds.has(row.recordId)}
                failed={failedIds.has(row.recordId)}
                leaving={leavingIds.has(row.recordId)}
                writable={writable}
                errorMessage={rowErrors.get(row.recordId) ?? null}
                expanded={isRestore || isEditing}
                onToggle={() => props.onToggle(row.recordId, label, row.status)}
                onRetry={() => props.onRetry(row.recordId, label)}
                onEdit={() => setEditingItem((v) => (v === row.recordId ? null : row.recordId))}
                menuOpen={menuFor === row.recordId}
                onMore={() => setMenuFor((v) => (v === row.recordId ? null : row.recordId))}
                {...(rowDrag ? { onDragHandle: true } : {})}
                stageOpen={stageFor === row.recordId}
                onStageToggle={() => stageToggle(row.recordId)}
                onStageHoverStart={() => stageStart(row.recordId)}
                onStageHoverEnd={stageEnd}
                unknownOwners={row.owners.filter((o) => unknown.has(o))}
                onRemoveOwner={(name) => void removeOwner(row, name)}
                selectedOwner={props.spec.owner ?? null}
                onOwnerClick={(name) => props.onSpecChange({ status: "open", owner: props.spec.owner === name ? null : name })}
              />
              {menuFor === row.recordId ? (
                <RowMenu urgent={row.urgent} writable={writable}
                  {...(hasCase ? {
                    onMoveUp: moveUp,
                    onMoveDown: moveDown,
                    canMoveUp: !isFirstCase,
                    canMoveDown: !isLastCase,
                  } : {})}
                  onUrgent={() => props.rowActions.toggleUrgent(row)}
                  onDefer={() => { setMenuFor(null); setDeferFor(row.recordId); }}
                  onArchive={() => props.rowActions.archive(row)}
                  onComplete={() => props.rowActions.completeWhole(row)}
                  onCancel={() => setCancelFor(row)}
                  onClose={() => setMenuFor(null)} />
              ) : null}
              {deferFor === row.recordId ? (
                <DeferForm clock={clock} tz={tz} onCancel={() => setDeferFor(null)} onOk={(iso) => { setDeferFor(null); props.rowActions.postpone(row, iso); }} />
              ) : null}
              {props.pendingNextDue?.recordId === row.recordId && props.onNextDue && props.onNextDueCancel ? (
                <NextDueForm clock={clock} tz={tz} onCancel={props.onNextDueCancel} onOk={props.onNextDue} />
              ) : null}
              {stageFor === row.recordId ? (
                <StageHover
                  recordId={row.recordId}
                  short={row.short}
                  colorKey={row.colorKey}
                  open
                  currentId={row.recordId}
                  rows={props.store.query({ view: "stages", recordId: row.recordId }).rows}
                  clock={clock}
                  tz={tz}
                  variant={mq("(hover: none)") ? "tap" : "hover"}
                  onOpen={() => {
                    clearClose();
                    clearOpen();
                  }}
                  onClose={stageEnd}
                />
              ) : null}
              {isRestore && restore ? (
                <RestorePick
                  choices={restore.choices}
                  onPick={props.onRestorePick}
                  onCancel={props.onRestoreCancel}
                />
              ) : null}
              {isEditing ? (
                <ItemForm
                  mode="edit"
                  row={row}
                  options={result.options}
                  revision={result.revision}
                  store={props.store}
                  clock={clock}
                  tz={tz}
                  writable={writable}
                  errorText={props.errorText}
                  onClose={() => setEditingItem(null)}
                  onSaved={(res) => {
                    setEditingItem(null);
                    props.onSaved(res);
                  }}
                  onDeleted={(res, label2) => {
                    setEditingItem(null);
                    props.onDeleted(res, label2);
                  }}
                />
              ) : null}
            </div>
          );
        })}
      </div>
      <ConfirmDialog open={cancelFor !== null} title="取消同一链未关闭的事项？" body="取消后不能撤销。" confirmLabel="取消事项" danger
        onCancel={() => setCancelFor(null)}
        onConfirm={() => { const r = cancelFor; setCancelFor(null); if (r) props.rowActions.cancelWhole(r); }} />
    </section>
  );
}
