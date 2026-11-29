import type { DragEvent, KeyboardEvent, ReactElement } from "react";
import type { RoutineActVM, RoutineGroupVM } from "./routine-port";
import { primaryColorStyle } from "../shared/color-style";
import { writeControlProps } from "../shared/services";
import { MoveMenu } from "../shared/MoveMenu";

export const GROUP_DRAG_TYPE = "text/bcm2-routine";
export const ACT_DRAG_TYPE = "text/bcm2-routine-act";

export interface RoutineGroupProps {
  group: RoutineGroupVM;
  writable: boolean;
  /** 设备时区 IANA；动作 zone 与之不同才显示时区小字。 */
  tz: string;
  zoneName(zone: string): string;
  /** 要聚焦的动作 id（路由 focus）。 */
  focusActId?: string | null;
  busyIds: ReadonlySet<string>;
  failed: ReadonlyMap<string, string>;
  onRetry(id: string): void;
  onAddAct(): void;
  onEditGroup(): void;
  onDeleteGroup(): void;
  onEditAct(act: RoutineActVM): void;
  onDeleteAct(act: RoutineActVM): void;
  /** 键盘上下移组：-1 上移，1 下移。 */
  onMoveGroup(dir: -1 | 1): void;
  onMoveAct(actId: string, dir: -1 | 1): void;
  /** 拖放：把 draggedId 组放到本组之前（before=true）或之后。 */
  onDropGroup(draggedId: string, before: boolean): void;
  /** 拖放：把本组内 draggedActId 放到 targetActId 之前或之后。 */
  onDropAct(draggedActId: string, targetActId: string, before: boolean): void;
  /** 组「⋯」菜单上移/下移是否可用；不给 = true。 */
  canMoveUp?: boolean;
  canMoveDown?: boolean;
}

export function RoutineGroup(props: RoutineGroupProps): ReactElement {
  const {
    group,
    writable,
    tz,
    zoneName,
    focusActId,
    busyIds,
    failed,
    onRetry,
    onAddAct,
    onEditGroup,
    onDeleteGroup,
    onEditAct,
    onDeleteAct,
    onMoveGroup,
    onMoveAct,
    onDropGroup,
    onDropAct,
  } = props;

  const write = writeControlProps(writable);

  const half = (e: DragEvent<HTMLElement>): boolean => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientY < r.top + r.height / 2;
  };

  const arrows =
    (fn: (d: -1 | 1) => void) =>
    (e: KeyboardEvent<HTMLElement>): void => {
      if (e.key === "ArrowUp") {
        e.preventDefault();
        fn(-1);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        fn(1);
      }
    };

  const groupState = busyIds.has(group.recordId)
    ? "saving"
    : failed.has(group.recordId)
      ? "failed"
      : undefined;

  const onGroupDragOver = (e: DragEvent<HTMLElement>): void => {
    if (e.dataTransfer.types.includes(GROUP_DRAG_TYPE)) {
      e.preventDefault();
      e.currentTarget.setAttribute("data-drop", half(e) ? "before" : "after");
    }
  };

  const onGroupDragLeave = (e: DragEvent<HTMLElement>): void => {
    e.currentTarget.removeAttribute("data-drop");
  };

  const onGroupDrop = (e: DragEvent<HTMLElement>): void => {
    if (!e.dataTransfer.types.includes(GROUP_DRAG_TYPE)) {
      return;
    }
    e.currentTarget.removeAttribute("data-drop");
    const id = e.dataTransfer.getData(GROUP_DRAG_TYPE);
    if (id && id !== group.recordId) {
      e.preventDefault();
      onDropGroup(id, half(e));
    }
  };

  return (
    <section
      className="bcm2-routine-group"
      data-record-id={group.recordId}
      data-state={groupState}
      {...(primaryColorStyle(group.colorKey) ?? {})}
      onDragOver={onGroupDragOver}
      onDragLeave={onGroupDragLeave}
      onDrop={onGroupDrop}
    >
      <header className="bcm2-routine-head">
        <button
          type="button"
          className="bcm2-drag"
          draggable={!write.disabled}
          disabled={write.disabled}
          aria-label={`拖动排序：${group.name}（上下方向键移动）`}
          onDragStart={(e) => {
            e.dataTransfer.setData(GROUP_DRAG_TYPE, group.recordId);
            e.dataTransfer.effectAllowed = "move";
          }}
          onKeyDown={arrows(onMoveGroup)}
        >
          ⋮⋮
        </button>
        <i className="bcm2-bar" aria-hidden="true" />
        <h3 className="bcm2-routine-name">{group.name}</h3>
        <span className="bcm2-routine-cat">
          {group.secondary ? `${group.primary}·${group.secondary}` : group.primary}
        </span>
        <span className="bcm2-count">{group.actCount} 个动作</span>
        <button
          type="button"
          className="bcm2-routine-add"
          disabled={write.disabled}
          title={write.title}
          onClick={onAddAct}
        >
          ＋动作
        </button>
        <button
          type="button"
          className="bcm2-edit"
          aria-label={`编辑 ${group.name}`}
          disabled={write.disabled}
          title={write.title}
          onClick={onEditGroup}
        >
          编辑
        </button>
        <button
          type="button"
          className="bcm2-delete"
          aria-label={`删除 ${group.name}`}
          disabled={write.disabled}
          title={write.title}
          onClick={onDeleteGroup}
        >
          删除
        </button>
        <MoveMenu
          label={group.name}
          writable={writable}
          canUp={props.canMoveUp ?? true}
          canDown={props.canMoveDown ?? true}
          onMove={onMoveGroup}
        />
        {failed.has(group.recordId) ? (
          <span className="bcm2-failed">
            {failed.get(group.recordId)}
            <button
              type="button"
              className="bcm2-retry"
              onClick={() => onRetry(group.recordId)}
            >
              重试
            </button>
          </span>
        ) : null}
      </header>
      {group.note ? <p className="bcm2-routine-note">{group.note}</p> : null}
      <ul className="bcm2-routine-acts bcm2-routine-group-acts" aria-label={`${group.name} 的动作`}>
        {group.acts.length === 0 ? (
          <li className="bcm2-routine-empty">暂无动作</li>
        ) : (
          group.acts.map((a, i) => {
            const actState = busyIds.has(a.actId)
              ? "saving"
              : failed.has(a.actId)
                ? "failed"
                : undefined;
            const onActDragOver = (e: DragEvent<HTMLElement>): void => {
              if (e.dataTransfer.types.includes(ACT_DRAG_TYPE)) {
                e.stopPropagation();
                e.preventDefault();
                e.currentTarget.setAttribute(
                  "data-drop",
                  half(e) ? "before" : "after",
                );
              }
            };
            const onActDragLeave = (e: DragEvent<HTMLElement>): void => {
              e.currentTarget.removeAttribute("data-drop");
            };
            const onActDrop = (e: DragEvent<HTMLElement>): void => {
              if (!e.dataTransfer.types.includes(ACT_DRAG_TYPE)) {
                return;
              }
              e.stopPropagation();
              e.currentTarget.removeAttribute("data-drop");
              const raw = e.dataTransfer.getData(ACT_DRAG_TYPE);
              const sep = raw.indexOf("|");
              if (sep < 0) {
                return;
              }
              const recordId = raw.slice(0, sep);
              const actId = raw.slice(sep + 1);
              if (recordId === group.recordId && actId && actId !== a.actId) {
                e.preventDefault();
                onDropAct(actId, a.actId, half(e));
              }
            };
            return (
              <li
                key={a.actId}
                className="bcm2-routine-act"
                data-act-id={a.actId}
                data-focus={focusActId === a.actId ? "true" : undefined}
                data-state={actState}
                tabIndex={-1}
                onDragOver={onActDragOver}
                onDragLeave={onActDragLeave}
                onDrop={onActDrop}
              >
                <button
                  type="button"
                  className="bcm2-drag"
                  draggable={!write.disabled}
                  disabled={write.disabled}
                  aria-label={`拖动排序：${a.title}（上下方向键移动）`}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      ACT_DRAG_TYPE,
                      `${group.recordId}|${a.actId}`,
                    );
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onKeyDown={arrows((d) => onMoveAct(a.actId, d))}
                >
                  ⋮⋮
                </button>
                <span className="bcm2-routine-rule">{a.ruleText}</span>
                {a.time ? (
                  <time className="bcm2-routine-time">{a.time}</time>
                ) : null}
                {a.zone !== null && a.zone !== tz ? (
                  <small className="bcm2-routine-zone" title={a.zone}>
                    {zoneName(a.zone)}
                  </small>
                ) : null}
                <span className="bcm2-routine-title">{a.title}</span>
                {a.owners.length > 0 ? (
                  <span className="bcm2-routine-owners">
                    {a.owners.join("、")}
                  </span>
                ) : null}
                <span className="bcm2-routine-next">
                  {a.nextDay ? `下次 ${a.nextDay}` : "无下次"}
                </span>
                <button
                  type="button"
                  className="bcm2-edit"
                  aria-label={`编辑 ${a.title}`}
                  disabled={write.disabled}
                  title={write.title}
                  onClick={() => onEditAct(a)}
                >
                  编辑
                </button>
                <button
                  type="button"
                  className="bcm2-delete"
                  aria-label={`删除 ${a.title}`}
                  disabled={write.disabled}
                  title={write.title}
                  onClick={() => onDeleteAct(a)}
                >
                  删除
                </button>
                <MoveMenu
                  label={a.title}
                  writable={writable}
                  canUp={i > 0}
                  canDown={i < group.acts.length - 1}
                  onMove={(d) => onMoveAct(a.actId, d)}
                />
                {failed.has(a.actId) ? (
                  <span className="bcm2-failed">
                    {failed.get(a.actId)}
                    <button
                      type="button"
                      className="bcm2-retry"
                      onClick={() => onRetry(a.actId)}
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
