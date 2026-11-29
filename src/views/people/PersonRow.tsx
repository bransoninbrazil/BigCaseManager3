import { useState, type ReactElement } from "react";
import { writeControlProps } from "../shared/services";
import type { PersonVM } from "./people-port";

export function splitAliases(text: string): string[] {
  return text.split(/[、,，\s]+/).map((s) => s.trim()).filter((s) => s !== "");
}

export interface PersonRowProps {
  person: PersonVM;
  groupNames: string;
  writable: boolean;
  busy: boolean;
  error: string | null;
  onSave(patch: { name: string; aliases: string[] }): void;
  onStatus(inactive: boolean): void;
  onDelete(): void;
  /** 0.0.7：写入失败时「重试」（同日常页 span.bcm2-failed > button.bcm2-retry）。 */
  onRetry?(): void;
}

export function PersonRow(p: PersonRowProps): ReactElement {
  const { person } = p;
  const write = writeControlProps(p.writable && !p.busy);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(person.name);
  const [aliases, setAliases] = useState(person.aliases.join("、"));

  return (
    <li
      className="bcm2-people-row"
      data-id={person.id}
      data-bot={person.bot ? "true" : undefined}
      data-inactive={person.inactive ? "true" : undefined}
      data-pending={person.pending ? "true" : undefined}
      data-awaiting={person.awaitingFeishu ? "true" : undefined}
      data-state={p.busy ? "saving" : p.error ? "failed" : undefined}
    >
      {editing ? (
        <span className="bcm2-people-edit">
          <input className="bcm2-people-name-input" aria-label="姓名" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="bcm2-people-aliases-input" aria-label="别名（用、分隔）" value={aliases} onChange={(e) => setAliases(e.target.value)} />
          <button type="button" className="bcm2-btn mod-cta" data-role="save" {...write} onClick={() => { p.onSave({ name: name.trim(), aliases: splitAliases(aliases) }); setEditing(false); }}>
            保存
          </button>
          <button type="button" className="bcm2-btn" data-role="cancel" onClick={() => { setName(person.name); setAliases(person.aliases.join("、")); setEditing(false); }}>
            取消
          </button>
        </span>
      ) : (
        <>
          <span className="bcm2-people-name">{person.displayName}</span>
          {person.displayName !== person.name ? <span className="bcm2-people-local">{person.name}</span> : null}
          {person.bot ? <span className="bcm2-people-bot">机器人</span> : null}
          {person.pending ? <span className="bcm2-people-pending">未接飞书</span> : null}
          {person.awaitingFeishu ? <span className="bcm2-people-awaiting">待飞书确认</span> : null}
          <span className="bcm2-people-aliases">{person.aliases.join("、")}</span>
          <span className="bcm2-people-row-groups">{p.groupNames}</span>
        </>
      )}
      <select className="bcm2-people-status" aria-label="状态" value={person.inactive ? "inactive" : "active"} {...write} onChange={(e) => p.onStatus(e.target.value === "inactive")}>
        <option value="active">在用</option>
        <option value="inactive">停用</option>
      </select>
      {editing ? null : (
        <button type="button" className="bcm2-btn" data-role="edit" {...write} onClick={() => setEditing(true)}>
          编辑
        </button>
      )}
      <button type="button" className="bcm2-btn" data-role="delete" {...write} onClick={p.onDelete}>
        删除
      </button>
      {p.error ? (
        <span className="bcm2-failed" role="alert">
          {p.error}
          {p.onRetry ? (
            <button type="button" className="bcm2-retry" disabled={p.busy} onClick={p.onRetry}>
              重试
            </button>
          ) : null}
        </span>
      ) : null}
    </li>
  );
}
