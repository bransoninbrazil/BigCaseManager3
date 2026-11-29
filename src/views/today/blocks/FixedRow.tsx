import type { ReactElement } from "react";
import type { TodayFixedVM } from "../today-port";
import { DoneDot } from "../../../ui/done-dot/DoneDot";
import { primaryColorStyle } from "../../shared/color-style";
import { writeControlProps } from "../../shared/services";
import type { ZoneLocal } from "../../shared/zone-local";

export interface FixedRowProps {
  row: TodayFixedVM;
  writable: boolean;
  busy: boolean;
  onCheck(): void;
  /** 不给 = 不渲染「只跳过今天」按钮（已完成区「今天已打卡」）。 */
  onSkip?(): void;
  /** 给了 = 圆点与跳过都置灰，title 用它（日历非今天）。 */
  lockedTitle?: string;
  /** 动作时区 ≠ 设备时区时：地名 + 设备当地时刻；null/不给 = 不显示时区列。 */
  zoneLocal?: ZoneLocal | null;
  /** 0.0.5 铅笔：例行跳例行页、日常跳日常页并定位；不给 = 不渲染。 */
  onEdit?(): void;
}

export function FixedRow(props: FixedRowProps): ReactElement {
  const { row, writable, busy, onCheck, onSkip, lockedTitle, zoneLocal, onEdit } = props;
  const write = writeControlProps(writable);
  const locked = lockedTitle !== undefined;
  return (
    <article
      className="bcm2-row"
      data-row-id={row.rowId}
      data-kind={row.kind}
      data-mark={row.mark ?? undefined}
      data-state={busy ? "saving" : "open"}
      data-locked={locked ? "true" : undefined}
      {...(primaryColorStyle(row.colorKey) ?? {})}
    >
      <DoneDot
        pressed={row.mark === "done"}
        disabled={write.disabled || busy || locked}
        title={locked ? lockedTitle : write.title}
        busy={busy}
        onClick={onCheck}
      />
      <span className="bcm2-row-name">
        <span className="bcm2-work">{row.title}</span>
      </span>
      <time className="bcm2-row-due" data-missing={row.time ? undefined : ""}>
        {row.time ?? ""}
      </time>
      {zoneLocal ? (
        <span className="bcm2-row-zone" title={row.zone ?? undefined}>
          <span className="bcm2-row-zone-name">{zoneLocal.name}</span>
          {zoneLocal.local !== null ? <time className="bcm2-row-zone-local">当地 {zoneLocal.local}</time> : null}
        </span>
      ) : null}
      <span className="bcm2-row-owners">
        {row.owners.map((o) => (
          <span className="bcm2-ava" key={o}>
            {o}
          </span>
        ))}
      </span>
      <div className="bcm2-actions">
        {onEdit ? (
          <button
            type="button"
            className="bcm2-icon"
            data-role="edit"
            data-icon="pencil"
            aria-label={row.kind === "routine" ? "去例行页编辑" : "去日常页编辑"}
            title={row.kind === "routine" ? "去例行页编辑" : "去日常页编辑"}
            onClick={onEdit}
          />
        ) : null}
        {onSkip ? (
          <button
            type="button"
            className="bcm2-icon"
            data-role="skip"
            data-icon="skip-forward"
            aria-label="只跳过今天"
            disabled={write.disabled || busy || row.mark === "done" || locked}
            title={locked ? lockedTitle : (write.title ?? "只跳过今天")}
            onClick={onSkip}
          />
        ) : null}
      </div>
    </article>
  );
}
