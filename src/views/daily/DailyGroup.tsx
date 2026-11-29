import type { DragEvent, KeyboardEvent, ReactElement } from "react";
import type { DailyGroupVM, DailyRowVM } from "./daily-port";
import { primaryColorStyle } from "../shared/color-style";
import { writeControlProps } from "../shared/services";
import { MoveMenu } from "../shared/MoveMenu";
import { dailyStatusKey } from "./daily-status";

export const DAILY_GROUP_DRAG = "text/bcm2-daily-group";
export const DAILY_ROW_DRAG = "text/bcm2-daily";

export interface DailyGroupProps {
  group: DailyGroupVM;
  writable: boolean;
  focusId?: string | null;
  busyIds: ReadonlySet<string>;
  failed: ReadonlyMap<string, string>;
  onRetry(id: string): void;
  onAdd(): void;
  onEditCase(): void;
  onDeleteGroup(): void;
  onEditRow(row: DailyRowVM): void;
  onDeleteRow(row: DailyRowVM): void;
  onMoveGroup(dir: -1 | 1): void;
  onMoveRow(recordId: string, dir: -1 | 1): void;
  onDropGroup(draggedCaseId: string, before: boolean): void;
  /** 同组内拖放排序。 */
  onDropRow(dragged: string, target: string, before: boolean): void;
  /** 别组的行拖进来改挂；beforeRecordId null = 末尾。 */
  onMoveInto(dragged: string, beforeRecordId: string | null): void;
  /** 组「⋯」菜单上移/下移是否可用；不给 = true。未挂组不渲染菜单。 */
  canMoveUp?: boolean;
  canMoveDown?: boolean;
}

function half(e: DragEvent<HTMLElement>): boolean {
  const rect = e.currentTarget.getBoundingClientRect();
  return e.clientY < rect.top + rect.height / 2;
}

function arrows(fn: (dir: -1 | 1) => void) {
  return (e: KeyboardEvent<HTMLElement>): void => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      fn(-1);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      fn(1);
    }
  };
}

function draggingRowId(): string | null {
  const el = document.querySelector(
    "li.bcm2-daily-row[data-dragging=source]",
  );
  return el?.getAttribute("data-record-id") ?? null;
}

function hasType(e: DragEvent<HTMLElement>, type: string): boolean {
  return Array.from(e.dataTransfer.types).includes(type);
}

export function DailyGroup(props: DailyGroupProps): ReactElement {
  const { group, writable, focusId, busyIds, failed } = props;
  const linked = group.caseId !== null && group.caseId !== "";
  const own = new Set(group.rows.map((r) => r.recordId));
  const write = writeControlProps(writable);
  const groupBusy = busyIds.has(group.key);
  const groupFailed = failed.get(group.key);
  const groupState = groupBusy ? "saving" : groupFailed ? "failed" : undefined;

  const onDragOver = (e: DragEvent<HTMLElement>): void => {
    if (hasType(e, DAILY_GROUP_DRAG)) {
      if (linked) {
        e.preventDefault();
        e.currentTarget.setAttribute("data-drop", half(e) ? "before" : "after");
      }
      return;
    }
    if (hasType(e, DAILY_ROW_DRAG)) {
      const id = draggingRowId();
      if (id !== null && !own.has(id)) {
        if (linked) {
          e.preventDefault();
          e.currentTarget.setAttribute("data-drop", "into");
        } else {
          e.currentTarget.setAttribute("data-drop", "forbidden");
        }
      }
    }
  };

  const onDragLeave = (e: DragEvent<HTMLElement>): void => {
    e.currentTarget.removeAttribute("data-drop");
  };

  const onDrop = (e: DragEvent<HTMLElement>): void => {
    e.currentTarget.removeAttribute("data-drop");
    if (hasType(e, DAILY_GROUP_DRAG)) {
      const id = e.dataTransfer.getData(DAILY_GROUP_DRAG);
      if (id !== "" && id !== group.key && linked) {
        props.onDropGroup(id, half(e));
      }
      return;
    }
    if (hasType(e, DAILY_ROW_DRAG)) {
      const id = e.dataTransfer.getData(DAILY_ROW_DRAG);
      if (id !== "" && linked && !own.has(id)) {
        props.onMoveInto(id, null);
      }
    }
  };

  return (
    <section
      className="bcm2-daily-group"
      data-case-id={group.key}
      data-unlinked={linked ? undefined : "true"}
      data-state={groupState}
      {...(primaryColorStyle(group.colorKey) ?? {})}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <header className="bcm2-daily-head">
        {linked ? (
          <button
            type="button"
            className="bcm2-drag"
            draggable={!write.disabled}
            disabled={write.disabled}
            title={write.title}
            aria-label={`拖动排序：${group.caseName}（上下方向键移动）`}
            onDragStart={(e) => e.dataTransfer.setData(DAILY_GROUP_DRAG, group.key)}
            onKeyDown={arrows(props.onMoveGroup)}
          >
            ⋮⋮
          </button>
        ) : null}
        <i className="bcm2-bar" aria-hidden="true" />
        <h3 className="bcm2-daily-name">{group.caseName}</h3>
        <span className="bcm2-count">{group.rows.length} 条</span>
        {linked ? (
          <button
            type="button"
            className="bcm2-daily-add"
            disabled={write.disabled}
            title={write.title}
            onClick={props.onAdd}
          >
            ＋日常
          </button>
        ) : null}
        {group.case !== null ? (
          <button
            type="button"
            className="bcm2-edit"
            disabled={write.disabled}
            title={write.title}
            aria-label={`编辑大事项 ${group.caseName}`}
            onClick={props.onEditCase}
          >
            编辑
          </button>
        ) : null}
        <button
          type="button"
          className="bcm2-delete"
          disabled={write.disabled}
          title={write.title}
          aria-label={`删除 ${group.caseName} 下的日常`}
          onClick={props.onDeleteGroup}
        >
          删除
        </button>
        {linked ? (
          <MoveMenu
            label={group.caseName}
            writable={writable}
            canUp={props.canMoveUp ?? true}
            canDown={props.canMoveDown ?? true}
            onMove={props.onMoveGroup}
          />
        ) : null}
        {groupFailed ? (
          <span className="bcm2-failed">
            {groupFailed}
            <button
              type="button"
              className="bcm2-retry"
              onClick={() => props.onRetry(group.key)}
            >
              重试
            </button>
          </span>
        ) : null}
      </header>
      <ul className="bcm2-daily-rows" aria-label={`${group.caseName} 的日常`}>
        {group.rows.length === 0 ? (
          <li className="bcm2-daily-empty">暂无日常</li>
        ) : (
          group.rows.map((r, i) => {
            const rowBusy = busyIds.has(r.recordId);
            const rowFailed = failed.get(r.recordId);
            const rowState = rowBusy ? "saving" : rowFailed ? "failed" : undefined;
            return (
              <li
                key={r.recordId}
                className="bcm2-daily-row"
                data-record-id={r.recordId}
                data-status={dailyStatusKey(r.status)}
                data-focus={focusId === r.recordId ? "true" : undefined}
                data-state={rowState}
                tabIndex={-1}
                onDragOver={(e) => {
                  e.stopPropagation();
                  if (hasType(e, DAILY_ROW_DRAG)) {
                    const id = draggingRowId();
                    if (id !== null && id !== r.recordId) {
                      if (own.has(id)) {
                        e.preventDefault();
                        e.currentTarget.setAttribute(
                          "data-drop",
                          half(e) ? "before" : "after",
                        );
                      } else if (linked) {
                        e.preventDefault();
                        e.currentTarget.setAttribute(
                          "data-drop",
                          half(e) ? "before" : "after",
                        );
                      }
                    }
                  }
                }}
                onDragLeave={(e) => {
                  e.currentTarget.removeAttribute("data-drop");
                }}
                onDrop={(e) => {
                  e.stopPropagation();
                  e.currentTarget.removeAttribute("data-drop");
                  if (!hasType(e, DAILY_ROW_DRAG)) return;
                  const id = e.dataTransfer.getData(DAILY_ROW_DRAG);
                  if (id === "" || id === r.recordId) return;
                  if (own.has(id)) {
                    props.onDropRow(id, r.recordId, half(e));
                  } else if (linked) {
                    props.onMoveInto(
                      id,
                      half(e) ? r.recordId : (group.rows[i + 1]?.recordId ?? null),
                    );
                  }
                }}
              >
                <button
                  type="button"
                  className="bcm2-drag"
                  draggable={!write.disabled}
                  disabled={write.disabled}
                  title={write.title}
                  aria-label={`拖动排序：${r.name}（上下方向键移动）`}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(DAILY_ROW_DRAG, r.recordId);
                    e.currentTarget
                      .closest("li.bcm2-daily-row")
                      ?.setAttribute("data-dragging", "source");
                  }}
                  onDragEnd={(e) => {
                    e.currentTarget
                      .closest("li.bcm2-daily-row")
                      ?.removeAttribute("data-dragging");
                  }}
                  onKeyDown={arrows((d) => props.onMoveRow(r.recordId, d))}
                >
                  ⋮⋮
                </button>
                <span className="bcm2-daily-title">{r.name}</span>
                {r.itemNumber !== null ? (
                  <span className="bcm2-daily-no">{r.itemNumber}</span>
                ) : null}
                {r.status !== null ? (
                  <span className="bcm2-daily-status">{r.status}</span>
                ) : null}
                {r.percent !== null ? (
                  <span className="bcm2-daily-percent">{`${r.percent}%`}</span>
                ) : null}
                {r.due !== null ? (
                  <span className="bcm2-daily-due">{`计划 ${r.due.slice(0, 10)}`}</span>
                ) : null}
                {r.feedbackAt !== null ? (
                  <span className="bcm2-daily-feedback">{`反馈 ${r.feedbackAt.slice(0, 10)}`}</span>
                ) : null}
                {r.owners.length > 0 ? (
                  <span className="bcm2-daily-owners">{r.owners.join("、")}</span>
                ) : null}
                {r.progress !== null ? (
                  <span className="bcm2-daily-progress">{r.progress}</span>
                ) : null}
                <button
                  type="button"
                  className="bcm2-edit"
                  disabled={write.disabled}
                  title={write.title}
                  aria-label={`编辑 ${r.name}`}
                  onClick={() => props.onEditRow(r)}
                >
                  编辑
                </button>
                <button
                  type="button"
                  className="bcm2-delete"
                  disabled={write.disabled}
                  title={write.title}
                  aria-label={`删除 ${r.name}`}
                  onClick={() => props.onDeleteRow(r)}
                >
                  删除
                </button>
                <MoveMenu
                  label={r.name}
                  writable={writable}
                  canUp={i > 0}
                  canDown={i < group.rows.length - 1}
                  onMove={(d) => props.onMoveRow(r.recordId, d)}
                />
                {rowFailed ? (
                  <span className="bcm2-failed">
                    {rowFailed}
                    <button
                      type="button"
                      className="bcm2-retry"
                      onClick={() => props.onRetry(r.recordId)}
                    >
                      重试
                    </button>
                  </span>
                ) : null}
              </li>
            );
          })
        )}
      </ul>
    </section>
  );
}
