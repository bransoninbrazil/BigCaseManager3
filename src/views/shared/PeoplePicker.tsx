import { useState } from "react";
import type { KeyboardEvent, ReactElement } from "react";
import type { Options } from "../../modules/store/contract";

export type PickerPerson = Options["people"][number];
export type PickerGroup = NonNullable<Options["peopleGroups"]>[number];
export type PickerTab = "people" | "groups" | "bots";

export const PICKER_TABS: readonly { id: PickerTab; label: string }[] = [
  { id: "people", label: "人员" },
  { id: "groups", label: "分组" },
  { id: "bots", label: "机器人" },
];

export interface PeoplePickerProps {
  field: "owners" | "helpers";
  label: string;
  people: readonly PickerPerson[];
  groups: readonly PickerGroup[];
  /** 已选人员 id（分组选后展开成成员 id，不存分组）。 */
  value: readonly string[];
  disabled?: boolean;
  error?: string | null;
  onChange(ids: readonly string[]): void;
}

export function PeoplePicker(props: PeoplePickerProps): ReactElement {
  const { field, label, people, groups, value, disabled, error, onChange } = props;
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<PickerTab>("people");
  const [query, setQuery] = useState("");

  const q = query.trim();
  const hit = (p: PickerPerson): boolean =>
    p.name.includes(q) || p.aliases.some((a) => a.includes(q));

  const toggle = (id: string): void => {
    if (value.includes(id)) {
      onChange(value.filter((x) => x !== id));
    } else {
      onChange([...value, id]);
    }
  };

  const addGroup = (g: PickerGroup): void => {
    const next: string[] = [...value];
    for (const memberId of g.memberIds) {
      if (people.some((p) => p.id === memberId) && !next.includes(memberId)) {
        next.push(memberId);
      }
    }
    onChange(next);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === "Escape" && open) {
      e.stopPropagation();
      e.preventDefault();
      setOpen(false);
    }
  };

  const peopleList = people.filter((p) => !p.bot && !p.inactive && hit(p));
  const botsList = people.filter((p) => p.bot && !p.inactive && hit(p));
  const groupsList = groups.filter((g) => g.name.includes(q));

  const renderPerson = (p: PickerPerson): ReactElement => (
    <li
      key={p.id}
      role="option"
      className="bcm2-people-opt"
      data-id={p.id}
      aria-selected={value.includes(p.id)}
      onClick={() => toggle(p.id)}
    >
      {p.name}
      {p.bot ? <span className="bcm2-people-bot">机器人</span> : null}
    </li>
  );

  const renderGroup = (g: PickerGroup): ReactElement => {
    const memberCount = g.memberIds.filter((id) => people.some((p) => p.id === id)).length;
    return (
      <li
        key={g.id}
        role="option"
        className="bcm2-people-opt"
        data-group-id={g.id}
        aria-selected={false}
        onClick={() => addGroup(g)}
      >
        {g.name}
        <span className="bcm2-people-count">{memberCount}人</span>
      </li>
    );
  };

  let options: ReactElement[];
  if (tab === "groups") {
    options = groupsList.map(renderGroup);
  } else if (tab === "bots") {
    options = botsList.map(renderPerson);
  } else {
    options = peopleList.map(renderPerson);
  }

  return (
    <div
      className="bcm2-field bcm2-people"
      data-field={field}
      data-open={open ? "true" : undefined}
      data-invalid={error ? "true" : undefined}
    >
      <span className="bcm2-label">{label}</span>
      <ul className="bcm2-people-chips" aria-label={`已选${label}`}>
        {value.map((id) => {
          const p = people.find((x) => x.id === id);
          const name = p ? p.name : id;
          return (
            <li
              key={id}
              className="bcm2-people-chip"
              data-id={id}
              data-bot={p?.bot ? "true" : undefined}
            >
              {name}
              <button
                type="button"
                className="bcm2-people-chip-x"
                aria-label={`移除 ${name}`}
                disabled={disabled}
                onClick={() => onChange(value.filter((x) => x !== id))}
              >
                ×
              </button>
            </li>
          );
        })}
      </ul>
      <input
        className="bcm2-people-search"
        role="combobox"
        aria-expanded={open}
        aria-label={`搜索${label}`}
        placeholder="搜索姓名"
        value={query}
        disabled={disabled}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onKeyDown={onKey}
      />
      {open && !disabled ? (
        <div className="bcm2-people-pop">
          <div className="bcm2-people-tabs" role="tablist">
            {PICKER_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                className="bcm2-people-tab"
                data-tab={t.id}
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <ul
            className="bcm2-people-list"
            role="listbox"
            aria-multiselectable="true"
            aria-label={label}
          >
            {options.length > 0 ? (
              options
            ) : (
              <li className="bcm2-people-empty" role="presentation">
                无匹配
              </li>
            )}
          </ul>
        </div>
      ) : null}
      {error ? <p className="bcm2-field-error">{error}</p> : null}
    </div>
  );
}
