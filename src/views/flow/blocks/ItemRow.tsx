import type { ReactElement } from "react";
import type { ItemRow as ItemRowData } from "../../../modules/store/contract";
import type { TimezonePort } from "../../../modules/timezone/contract";
import { primaryColorStyle } from "../../shared/color-style";
import { writeControlProps } from "../../shared/services";
import { DoneDot } from "../../../ui/done-dot/DoneDot";
import { MOBILE_PENDING_TAG, useMobilePending } from "../../shared/pending-marks";

export interface ItemRowProps {
  row: ItemRowData;
  clock: TimezonePort;
  tz: string;
  saving: boolean;
  failed: boolean;
  leaving: boolean;
  writable: boolean;
  errorMessage: string | null;
  expanded: boolean;
  onToggle(): void;
  onRetry(): void;
  onEdit(): void;
  temp?: boolean;
  dotDisabled?: boolean;
  menuOpen?: boolean;
  onMore?(): void;
  onDragHandle?: boolean;
  stageOpen?: boolean;
  onStageToggle?(): void;
  onStageHoverStart?(): void;
  onStageHoverEnd?(): void;
  /** 0.0.7：负责人里未识别的名字（原样保留，行内标「未识别」，只有点「移除」才删）。 */
  unknownOwners?: readonly string[];
  onRemoveOwner?(name: string): void;
  onOwnerClick?(name: string): void;
  selectedOwner?: string | null;
}

function rowState(saving: boolean, failed: boolean, leaving: boolean): "open" | "saving" | "failed" | "leaving" {
  if (saving) return "saving";
  if (failed) return "failed";
  if (leaving) return "leaving";
  return "open";
}

export function ItemRow(props: ItemRowProps): ReactElement {
  const { row, clock, tz, saving, failed, leaving, writable, errorMessage, expanded } = props;
  const color = primaryColorStyle(row.colorKey);
  const kind = row.kind === "临时追加" || props.temp === true ? "temp" : "case-item";
  const due = row.due;
  const dueText = due ? clock.formatLocal(due, tz, "date") : "";
  const overdue = due ? new Date(due).getTime() < clock.now().getTime() : false;
  const write = writeControlProps(writable);
  // 0.0.8：手机已排单、写入设备尚未处理
  const pendingMobile = useMobilePending(row.recordId);
  return (
    <article
      className="bcm2-row"
      data-record-id={row.recordId}
      data-state={rowState(saving, failed, leaving)}
      data-kind={kind}
      data-primary={row.primary ?? ""}
      data-urgent={row.urgent ? "true" : undefined}
      data-need-sec={row.needsSecondary === true ? "true" : undefined}
      data-pending={pendingMobile ? "mobile" : undefined}
      aria-expanded={expanded ? "true" : "false"}
      onDoubleClick={() => {
        if (!write.disabled) props.onEdit();
      }}
      onContextMenu={props.onMore ? (e) => { e.preventDefault(); if (!write.disabled) props.onMore?.(); } : undefined}
      {...(color ?? {})}
    >
      <DoneDot
        pressed={row.status === "完成"}
        disabled={write.disabled || saving || props.dotDisabled === true}
        title={write.title}
        busy={saving}
        onClick={props.onToggle}
      />
      <span className="bcm2-row-name">
        {kind === "temp" ? <i className="bcm2-temp">临</i> : null}
        {row.urgent ? <i className="bcm2-urgent">急</i> : null}
        {row.short && (row.stageCount ?? 0) > 1 && props.onStageToggle ? (
          <button
            type="button"
            className="bcm2-abbr"
            aria-haspopup="dialog"
            aria-expanded={props.stageOpen ? "true" : "false"}
            aria-controls={`bcm2-chain-${row.recordId}`}
            onPointerEnter={props.onStageHoverStart}
            onPointerLeave={props.onStageHoverEnd}
            onClick={props.onStageToggle}
          >
            {row.short}
          </button>
        ) : row.short ? (
          <span className="bcm2-abbr">{row.short}</span>
        ) : null}
        <span className="bcm2-work">{row.work}</span>
        {row.needsSecondary === true ? <span className="bcm2-need-sec">待补二级</span> : null}
        {pendingMobile ? <span className="bcm2-pending-tag" data-source="mobile">{MOBILE_PENDING_TAG}</span> : null}
      </span>
      <span className="bcm2-row-rhythm">{row.rhythm ?? ""}</span>
      <time className="bcm2-row-due" data-missing={due ? undefined : ""} data-overdue={overdue ? "" : undefined}>
        {dueText}
      </time>
      <span className="bcm2-pill" data-status={row.status}>
        {row.status}
      </span>
      <span className="bcm2-row-owners">
        {row.owners.map((o) =>
          props.unknownOwners?.includes(o) ? (
            <span className="bcm2-ava" data-unknown="true" key={o}>
              <button type="button" className="bcm2-owner-filter-name" data-role="owner-filter" title={`点击查看 ${o} 负责的未完事项`} aria-label={`按负责人 ${o} 筛选未完事项`} aria-pressed={props.selectedOwner === o} onClick={() => props.onOwnerClick?.(o)}>{o}</button>
              <span className="bcm2-unknown-tag">未识别</span>
              {props.onRemoveOwner ? (
                <button
                  type="button"
                  className="bcm2-unknown-remove"
                  data-role="remove-owner"
                  aria-label={`移除 ${o}`}
                  {...write}
                  onClick={() => props.onRemoveOwner?.(o)}
                >
                  移除
                </button>
              ) : null}
            </span>
          ) : (
            <button type="button" className="bcm2-ava bcm2-owner-filter-name" data-role="owner-filter" key={o} title={`点击查看 ${o} 负责的未完事项`} aria-label={`按负责人 ${o} 筛选未完事项`} aria-pressed={props.selectedOwner === o} onClick={() => props.onOwnerClick?.(o)}>
              {o}
            </button>
          ),
        )}
      </span>
      <span className="bcm2-row-save" data-state={saving ? "saving" : failed ? "failed" : undefined}>
        {saving ? <span className="bcm2-saving">保存中</span> : null}
        {failed ? (
          <span className="bcm2-failed">
            失败
            <button type="button" className="bcm2-retry" onClick={props.onRetry}>
              重试
            </button>
          </span>
        ) : null}
        {errorMessage ? <span className="bcm2-row-error">{errorMessage}</span> : null}
      </span>
      {props.onMore ? (
        <div className="bcm2-actions">
          {props.onDragHandle ? (
            <button
              type="button"
              className="bcm2-icon"
              data-role="drag"
              aria-label="拖动排序"
              {...write}
              draggable={!write.disabled}
              onDragStart={(e) => {
                e.dataTransfer.setData("text/bcm2-item", row.recordId);
                e.dataTransfer.effectAllowed = "move";
                const article = e.currentTarget.closest("article");
                if (article) article.setAttribute("data-dragging", "source");
              }}
              onDragEnd={(e) => {
                const article = e.currentTarget.closest("article");
                if (article) article.removeAttribute("data-dragging");
              }}
            />
          ) : null}
          <button type="button" className="bcm2-icon" data-role="more" aria-haspopup="menu" aria-expanded={props.menuOpen ? "true" : "false"} aria-label="更多" {...write} onClick={props.onMore} />
        </div>
      ) : null}
    </article>
  );
}
