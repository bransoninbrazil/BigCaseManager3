import { useState, type ReactElement } from "react";
import { writeControlProps } from "../shared/services";
import type { GroupVM, PersonVM } from "./people-port";

export interface PeopleGroupsProps {
  groups: readonly GroupVM[];
  /** 可作成员的人（在用，含机器人）。 */
  people: readonly PersonVM[];
  writable: boolean;
  onCreate(name: string): void;
  onSave(groupId: string, patch: { name: string; memberIds: string[] }): void;
  onDelete(group: GroupVM): void;
}

function GroupEditor(p: { group: GroupVM; people: readonly PersonVM[]; writable: boolean; onSave: PeopleGroupsProps["onSave"]; onClose(): void }): ReactElement {
  const [name, setName] = useState(p.group.name);
  const [ids, setIds] = useState<string[]>([...p.group.memberIds]);
  const write = writeControlProps(p.writable);
  const toggle = (id: string): void => setIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  return (
    <div className="bcm2-people-members">
      <input className="bcm2-people-group-rename" aria-label="分组名" value={name} onChange={(e) => setName(e.target.value)} />
      <ul className="bcm2-people-member-list">
        {p.people.map((m) => (
          <li key={m.id}>
            <label className="bcm2-people-member" data-id={m.id}>
              <input type="checkbox" checked={ids.includes(m.id)} onChange={() => toggle(m.id)} />
              <span>{m.displayName}</span>
              {m.bot ? <span className="bcm2-people-bot">机器人</span> : null}
            </label>
          </li>
        ))}
      </ul>
      <button type="button" className="bcm2-btn mod-cta" data-role="save-group" {...write} onClick={() => { p.onSave(p.group.id, { name: name.trim(), memberIds: ids }); p.onClose(); }}>
        保存
      </button>
      <button type="button" className="bcm2-btn" data-role="cancel" onClick={p.onClose}>
        取消
      </button>
    </div>
  );
}

export function PeopleGroups(p: PeopleGroupsProps): ReactElement {
  const write = writeControlProps(p.writable);
  const [draft, setDraft] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <section className="bcm2-people-groups" aria-label="分组">
      <h3 className="bcm2-people-h">分组</h3>
      <div className="bcm2-people-group-add">
        <input className="bcm2-people-group-new" aria-label="新分组名" placeholder="新分组名" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button type="button" className="bcm2-btn" data-role="add-group" {...write} disabled={write.disabled || draft.trim() === ""} onClick={() => { p.onCreate(draft.trim()); setDraft(""); }}>
          新建分组
        </button>
      </div>
      <ul className="bcm2-people-group-list">
        {p.groups.map((g) => (
          <li key={g.id} className="bcm2-people-group" data-id={g.id} data-active={g.active ? "true" : "false"}>
            <span className="bcm2-people-group-name">{g.name}</span>
            <span className="bcm2-people-group-count">{g.memberIds.length} 人</span>
            <button type="button" className="bcm2-btn" data-role="members" aria-expanded={openId === g.id ? "true" : "false"} {...write} onClick={() => setOpenId(openId === g.id ? null : g.id)}>
              成员
            </button>
            <button type="button" className="bcm2-btn" data-role="delete-group" {...write} onClick={() => p.onDelete(g)}>
              删除
            </button>
            {openId === g.id ? <GroupEditor group={g} people={p.people} writable={p.writable} onSave={p.onSave} onClose={() => setOpenId(null)} /> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
