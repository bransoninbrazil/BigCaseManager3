import { useState, type ReactElement } from "react";
import type { TrashRow as TrashRowData } from "../../modules/store/contract";
import type { TimezonePort } from "../../modules/timezone/contract";
import { writeControlProps } from "../shared/services";

export interface TrashRowProps {
  row: TrashRowData;
  clock: TimezonePort;
  tz: string;
  writable: boolean;
  saving: boolean;
  failed: boolean;
  errorMessage: string | null;
  onRestore(): void;
  onPurge(): void;
}

export const TRASH_KIND_LABEL: Readonly<Record<TrashRowData["kind"], string>> = {
  case: "大事项",
  item: "未完事项",
  routine: "例行",
  "routine-act": "例行动作",
  daily: "日常",
  "daily-group": "日常（整组）",
  person: "人员",
};

/** 来源（标签色与筛选用）：未完事项 / 例行 / 日常。 */
export type TrashSource = "item" | "routine" | "daily" | "people";
export function trashSource(kind: TrashRowData["kind"]): TrashSource {
  if (kind === "routine" || kind === "routine-act") return "routine";
  if (kind === "daily" || kind === "daily-group") return "daily";
  if (kind === "person") return "people";
  return "item";
}

function kindLabel(kind: TrashRowData["kind"]): string {
  return TRASH_KIND_LABEL[kind] ?? String(kind);
}

export function TrashRow(props: TrashRowProps): ReactElement {
  const { row, clock, tz, writable, saving, failed, errorMessage, onRestore, onPurge } = props;
  const write = writeControlProps(writable);
  const [open, setOpen] = useState(false);
  const children = row.children ?? [];
  const state = saving ? "saving" : failed ? "failed" : undefined;
  const cls = ["bcm2-trash-row", saving ? "bcm2-saving" : "", failed ? "bcm2-failed" : ""]
    .filter((s) => s.length > 0)
    .join(" ");
  return (
    <div className={cls} data-id={row.trashId} data-kind={row.kind} data-state={state}>
      <span className="bcm2-tag" data-kind={row.kind} data-source={trashSource(row.kind)}>
        {kindLabel(row.kind)}
      </span>
      <span className="bcm2-trash-name">{row.title}</span>
      {children.length > 0 ? (
        <button
          type="button"
          className="bcm2-trash-expand"
          aria-expanded={open}
          aria-label={`${open ? "收起" : "展开"}「${row.title}」的 ${children.length} 条`}
          onClick={() => setOpen(!open)}
        >
          {children.length} 条
        </button>
      ) : null}
      <time className="bcm2-trash-at">{clock.formatLocal(row.deletedAt, tz, "datetime")}</time>
      <button
        type="button"
        className="bcm2-btn"
        data-role="restore"
        disabled={write.disabled || saving}
        title={write.title}
        onClick={onRestore}
      >
        恢复
      </button>
      <button type="button" className="bcm2-btn" data-role="purge" data-danger="true" disabled={write.disabled || saving} title={write.title} onClick={onPurge}>彻底删除</button>
      {failed && errorMessage ? <p className="bcm2-row-error">{errorMessage}</p> : null}
      {open && children.length > 0 ? (
        <ul className="bcm2-trash-children">
          {children.map((c) => (
            <li key={c.recordId} className="bcm2-trash-child" data-record-id={c.recordId}>
              {c.title}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
