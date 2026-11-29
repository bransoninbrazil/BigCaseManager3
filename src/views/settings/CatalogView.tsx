import { useCallback, useEffect, useState, type ReactElement } from "react";
import type { CatalogCounts, CatalogEntry, CatalogResult, Op } from "../../modules/store/contract";
import { UNASSIGNED_SECONDARY_NAME } from "../../modules/store/contract";
import { primaryColorStyle } from "../shared/color-style";
import { useServices, writeControlProps } from "../shared/services";
import { ConfirmDialog } from "../../ui/confirm/ConfirmDialog";

function emptyCatalog(): CatalogResult {
  return {
    view: "catalog",
    rows: [],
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

function deleteControlProps(writable: boolean, deletable: boolean): { disabled: boolean; title?: string } {
  const write = writeControlProps(writable);
  if (deletable) return write;
  return {
    disabled: true,
    title: write.disabled ? write.title : "还有未完成的事项，不能删除",
  };
}

function FolderCounts({ counts }: { counts: CatalogCounts }): ReactElement {
  return (
    <span className="bcm2-folder-counts">
      <span data-count="open">{`未完成 ${counts.open}`}</span>
      <span data-count="done">{`已完成 ${counts.done}`}</span>
      <span data-count="cancelled">{`已取消 ${counts.cancelled}`}</span>
    </span>
  );
}

function nameTag(kind: "abbr" | "case"): string {
  return kind === "abbr" ? "简称" : "大事项";
}

function parseSecondary(entry: CatalogEntry): { primary: string; name: string } {
  const rest = entry.id.startsWith("s:") ? entry.id.slice(2) : entry.id;
  const slash = rest.indexOf("/");
  const primary = slash >= 0 ? rest.slice(0, slash) : rest;
  return { primary, name: entry.name };
}

function parseAbbr(entry: CatalogEntry): { caseId: string | null; name: string } {
  const rest = entry.id.startsWith("a:") ? entry.id.slice(2) : entry.id;
  const slash = rest.indexOf("/");
  const mid = slash >= 0 ? rest.slice(0, slash) : rest;
  const caseId = mid === "*" || mid === "" ? null : mid;
  return { caseId, name: entry.name };
}

function parseCase(entry: CatalogEntry): { caseId: string } {
  const rest = entry.id.startsWith("c:") ? entry.id.slice(2) : entry.id;
  return { caseId: rest };
}

export function CatalogView(): ReactElement {
  const { store, errorText } = useServices();
  const [result, setResult] = useState<CatalogResult>(emptyCatalog);
  const [armed, setArmed] = useState<string | null>(null);
  const [msg, setMsg] = useState<string>("");
  const [editValue, setEditValue] = useState<string>("");
  const [newValue, setNewValue] = useState<string>("");
  const [newPrimary, setNewPrimary] = useState<string>("");
  const [newSecondary, setNewSecondary] = useState<string>("");

  const refresh = useCallback(() => {
    setResult(store.query({ view: "catalog" }));
  }, [store]);

  useEffect(() => {
    refresh();
    return store.subscribe(() => refresh());
  }, [store, refresh]);

  const primaries = result.rows.filter((r) => r.kind === "primary");
  const secondaries = result.rows.filter((r) => r.kind === "secondary");
  const names = result.rows.filter((r): r is CatalogEntry & { kind: "abbr" | "case" } => r.kind === "abbr" || r.kind === "case");
  const sourceWritable = store.source().writable;

  const apply = useCallback(
    async (op: Op): Promise<boolean> => {
      const res = await store.apply(op);
      if (res.ok) {
        setMsg("");
        refresh();
        return true;
      }
      setMsg(errorText(res.error));
      return false;
    },
    [store, refresh, errorText],
  );

  const startEdit = (entry: CatalogEntry): void => {
    setArmed(`edit:${entry.id}`);
    setEditValue(entry.name);
  };

  const commitEdit = async (entry: CatalogEntry): Promise<void> => {
    const to = editValue.trim();
    if (!to) return;
    const expectRevision = result.revision;
    let op: Op;
    if (entry.kind === "secondary") {
      const { primary, name } = parseSecondary(entry);
      op = { kind: "catalog.secondary.rename", primary, from: name, to, expectRevision };
    } else if (entry.kind === "abbr") {
      const { caseId, name } = parseAbbr(entry);
      op = { kind: "catalog.abbr.rename", caseId, from: name, to, expectRevision };
    } else {
      const { caseId } = parseCase(entry);
      op = { kind: "case.update", ref: { caseId }, patch: { name: to }, expectRevision };
    }
    const ok = await apply(op);
    if (ok) setArmed(null);
  };

  const confirmDelete = async (entry: CatalogEntry): Promise<void> => {
    const expectRevision = result.revision;
    let op: Op;
    if (entry.kind === "secondary") {
      const { primary, name } = parseSecondary(entry);
      op = { kind: "catalog.secondary.delete", primary, name, expectRevision };
    } else if (entry.kind === "abbr") {
      const { caseId, name } = parseAbbr(entry);
      op = { kind: "catalog.abbr.delete", caseId, name, expectRevision };
    } else {
      const { caseId } = parseCase(entry);
      op = { kind: "case.delete", ref: { caseId }, requireNoOpen: true, expectRevision };
    }
    const ok = await apply(op);
    if (ok) setArmed(null);
  };

  const commitNewSecondary = async (primary: string): Promise<void> => {
    const name = newValue.trim();
    if (!name) return;
    const ok = await apply({ kind: "catalog.secondary.create", primary, name, expectRevision: result.revision });
    if (ok) {
      setArmed(null);
      setNewValue("");
    }
  };

  const commitNewAbbr = async (): Promise<void> => {
    const name = newValue.trim();
    if (!name) return;
    const ok = await apply({ kind: "catalog.abbr.create", caseId: null, name, expectRevision: result.revision });
    if (ok) {
      setArmed(null);
      setNewValue("");
    }
  };

  const commitNewCase = async (): Promise<void> => {
    const name = newValue.trim();
    if (!name || !newPrimary || !newSecondary) return;
    const ok = await apply({
      kind: "case.create",
      input: { name, primary: newPrimary, secondary: newSecondary },
      expectRevision: result.revision,
    });
    if (ok) {
      setArmed(null);
      setNewValue("");
      setNewPrimary("");
      setNewSecondary("");
    }
  };

  const deleteTarget = armed && armed.startsWith("delete:")
    ? result.rows.find((r) => `delete:${r.id}` === armed) ?? null
    : null;

  return (
    <div className="bcm2-folders">
      {msg ? <p className="bcm2-folder-msg">{msg}</p> : null}
      <section className="bcm2-folder-block" data-kind="primary">
        <h3 className="bcm2-folder-head">一级</h3>
        <ul className="bcm2-folder-list">
          {primaries.map((entry) => {
            const colorKey = result.options.primaryColors[entry.name];
            const color = colorKey ? primaryColorStyle(colorKey) : undefined;
            return (
              <li
                key={entry.id}
                className="bcm2-folder-row"
                data-kind="primary"
                data-id={entry.id}
                data-readonly=""
                data-color={colorKey}
              >
                <i className="bcm2-bar" {...(color ? { style: color.style, "data-color": color["data-color"] } : {})} />
                <span className="bcm2-folder-name">{entry.name}</span>
                <span className="bcm2-folder-code">{entry.code ?? ""}</span>
                <FolderCounts counts={entry.counts} />
              </li>
            );
          })}
        </ul>
      </section>

      <section className="bcm2-folder-block" data-kind="secondary">
        <h3 className="bcm2-folder-head">二级</h3>
        {primaries.map((primary) => {
          const group = secondaries.filter((r) => r.parentId === primary.id);
          // 「未分二级」行 writable 恒为 false，不能拿它决定「新建二级」能不能点
          const registered = group.filter((r) => r.unassigned !== true);
          const newWrite = writeControlProps(registered[0] ? registered[0].writable : sourceWritable);
          const newArmed = armed === `new-secondary:${primary.id}`;
          return (
            <div key={primary.id} className="bcm2-folder-sub" data-parent={primary.name}>
              <h4 className="bcm2-folder-subhead">{primary.name}</h4>
              <ul className="bcm2-folder-list">
                {group.map((entry) => {
                  const write = writeControlProps(entry.writable);
                  const editing = armed === `edit:${entry.id}`;
                  return (
                    <li
                      key={entry.id}
                      className="bcm2-folder-row"
                      data-kind="secondary"
                      data-id={entry.id}
                      data-open-count={String(entry.counts.open)}
                      data-unassigned={entry.unassigned === true ? "true" : undefined}
                    >
                      {editing ? (
                        <span className="bcm2-new" data-kind="secondary">
                          <input
                            value={editValue}
                            autoFocus
                            onChange={(e) => setEditValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void commitEdit(entry);
                              } else if (e.key === "Escape") {
                                e.preventDefault();
                                e.stopPropagation();
                                setArmed(null);
                              }
                            }}
                          />
                          <button type="button" data-role="ok" onClick={() => void commitEdit(entry)}>
                            确定
                          </button>
                          <button type="button" data-role="cancel" onClick={() => setArmed(null)}>
                            取消
                          </button>
                        </span>
                      ) : (
                        <span className="bcm2-folder-name">{entry.unassigned === true ? UNASSIGNED_SECONDARY_NAME : entry.name}</span>
                      )}
                      <FolderCounts counts={entry.counts} />
                      {entry.unassigned === true ? null : (
                        <div className="bcm2-actions">
                          <button
                            type="button"
                            className="bcm2-icon"
                            data-role="edit"
                            aria-label="改名"
                            {...write}
                            onClick={() => startEdit(entry)}
                          />
                          <button
                            type="button"
                            className="bcm2-icon"
                            data-role="delete"
                            aria-label="删除"
                            {...deleteControlProps(entry.writable, entry.deletable)}
                            onClick={() => setArmed(`delete:${entry.id}`)}
                          />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              {newArmed ? (
                <span className="bcm2-new" data-kind="secondary">
                  <input
                    value={newValue}
                    autoFocus
                    onChange={(e) => setNewValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void commitNewSecondary(primary.name);
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        e.stopPropagation();
                        setArmed(null);
                      }
                    }}
                  />
                  <button type="button" data-role="ok" onClick={() => void commitNewSecondary(primary.name)}>
                    确定
                  </button>
                  <button
                    type="button"
                    data-role="cancel"
                    onClick={() => {
                      setArmed(null);
                      setNewValue("");
                    }}
                  >
                    取消
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="bcm2-new-trigger"
                  data-role="new-option"
                  data-parent={primary.name}
                  {...newWrite}
                  onClick={() => {
                    setArmed(`new-secondary:${primary.id}`);
                    setNewValue("");
                  }}
                >
                  ＋新建二级…
                </button>
              )}
            </div>
          );
        })}
      </section>

      <section className="bcm2-folder-block" data-kind="names">
        <h3 className="bcm2-folder-head">简称与大事项</h3>
        <ul className="bcm2-folder-list">
          {names.map((entry) => {
            const write = writeControlProps(entry.writable);
            const editing = armed === `edit:${entry.id}`;
            return (
              <li
                key={entry.id}
                className="bcm2-folder-row"
                data-kind={entry.kind}
                data-id={entry.id}
                data-open-count={String(entry.counts.open)}
              >
                <span className="bcm2-tag" data-kind={entry.kind}>
                  {nameTag(entry.kind)}
                </span>
                {editing ? (
                  <span className="bcm2-new" data-kind={entry.kind}>
                    <input
                      value={editValue}
                      autoFocus
                      onChange={(e) => setEditValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void commitEdit(entry);
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          e.stopPropagation();
                          setArmed(null);
                        }
                      }}
                    />
                    <button type="button" data-role="ok" onClick={() => void commitEdit(entry)}>
                      确定
                    </button>
                    <button type="button" data-role="cancel" onClick={() => setArmed(null)}>
                      取消
                    </button>
                  </span>
                ) : (
                  <span className="bcm2-folder-name">{entry.name}</span>
                )}
                <FolderCounts counts={entry.counts} />
                <div className="bcm2-actions">
                  <button
                    type="button"
                    className="bcm2-icon"
                    data-role="edit"
                    aria-label="改名"
                    {...write}
                    onClick={() => startEdit(entry)}
                  />
                  <button
                    type="button"
                    className="bcm2-icon"
                    data-role="delete"
                    aria-label="删除"
                    {...deleteControlProps(entry.writable, entry.deletable)}
                    onClick={() => setArmed(`delete:${entry.id}`)}
                  />
                </div>
              </li>
            );
          })}
        </ul>
        {armed === "new-abbr" ? (
          <span className="bcm2-new" data-kind="abbr">
            <input
              value={newValue}
              autoFocus
              onChange={(e) => setNewValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void commitNewAbbr();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  setArmed(null);
                }
              }}
            />
            <button type="button" data-role="ok" onClick={() => void commitNewAbbr()}>
              确定
            </button>
            <button
              type="button"
              data-role="cancel"
              onClick={() => {
                setArmed(null);
                setNewValue("");
              }}
            >
              取消
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="bcm2-new-trigger"
            data-role="new-option"
            data-kind="abbr"
            {...writeControlProps(sourceWritable)}
            onClick={() => {
              setArmed("new-abbr");
              setNewValue("");
            }}
          >
            ＋新建简称…
          </button>
        )}
        {armed === "new-case" ? (
          <span className="bcm2-new" data-kind="case">
            <select
              data-field="primary"
              value={newPrimary}
              onChange={(e) => setNewPrimary(e.target.value)}
            >
              <option value="">一级</option>
              {result.options.primaries.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <select
              data-field="secondary"
              value={newSecondary}
              onChange={(e) => setNewSecondary(e.target.value)}
            >
              <option value="">二级</option>
              {result.options.secondaries.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <input
              value={newValue}
              autoFocus
              onChange={(e) => setNewValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void commitNewCase();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  setArmed(null);
                }
              }}
            />
            <button type="button" data-role="ok" onClick={() => void commitNewCase()}>
              确定
            </button>
            <button
              type="button"
              data-role="cancel"
              onClick={() => {
                setArmed(null);
                setNewValue("");
                setNewPrimary("");
                setNewSecondary("");
              }}
            >
              取消
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="bcm2-new-trigger"
            data-role="new-option"
            data-kind="case"
            {...writeControlProps(sourceWritable)}
            onClick={() => {
              setArmed("new-case");
              setNewValue("");
              setNewPrimary("");
              setNewSecondary("");
            }}
          >
            ＋新建大事项…
          </button>
        )}
      </section>
      <ConfirmDialog
        open={deleteTarget !== null}
        title={deleteTarget ? `删除「${deleteTarget.name}」？` : ""}
        body="删除后目录中不再显示此项。已完成记录保留原文字。"
        confirmLabel="删除"
        danger
        onConfirm={() => {
          if (deleteTarget) void confirmDelete(deleteTarget);
        }}
        onCancel={() => setArmed(null)}
      />
    </div>
  );
}
