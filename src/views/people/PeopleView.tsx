import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { useServices, writeControlProps } from "../shared/services";
import { useFlowToast } from "../flow/useFlowToast";
import { Toast } from "../../ui/toast/Toast";
import { Confirm } from "../../ui/confirm/Confirm";
import { createStorePeoplePort } from "./people-port-store";
import type { PeoplePort, PeopleVM, PeopleWrite, PersonVM } from "./people-port";
import { PersonRow, splitAliases } from "./PersonRow";
import { PeopleGroups } from "./PeopleGroups";
import { MISSING_TEXT, askOk, askText, askTitle, countsText, groupNames, type PeopleAsk } from "./people-model";

export function PeopleView(p: { port?: PeoplePort }): ReactElement {
  const { store, errorText, layer } = useServices();
  const port = useMemo(() => p.port ?? createStorePeoplePort(store, errorText), [p.port, store, errorText]);
  const [vm, setVm] = useState<PeopleVM>(() => port.load());
  const refresh = useCallback(() => setVm(port.load()), [port]);
  const opened = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [ask, setAsk] = useState<PeopleAsk | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [newName, setNewName] = useState("");
  const [newAliases, setNewAliases] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const toast = useFlowToast();
  const rootRef = useRef<HTMLDivElement | null>(null);
  /** 0.0.7：确认框挂 layer，竖向贴在触发的人员行/分组下方（390 长页首屏可见）；量不到就不给，用 CSS 默认位置。 */
  const anchorStyle = (a: PeopleAsk): CSSProperties | undefined => {
    const id = a.kind === "delete-group" ? a.group.id : a.person.id;
    const sel = a.kind === "delete-group" ? "li.bcm2-people-group" : "li.bcm2-people-row";
    const el = Array.from(rootRef.current?.querySelectorAll<HTMLElement>(sel) ?? []).find((n) => n.dataset.id === id);
    if (!el || !layer) return undefined;
    const y = el.getBoundingClientRect().bottom - layer.getBoundingClientRect().top + 4;
    return { ["--bcm2-anchor-y" as string]: `${Math.max(0, Math.round(y))}px` } as CSSProperties;
  };

  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (!store.source().writable) {
      refresh();
      return;
    }
    void port.open().then(() => refresh());
  }, [port, refresh, store]);

  useEffect(() => port.subscribe(refresh), [port, refresh]);

  const writable = store.source().writable;
  const write = writeControlProps(writable);

  /** 0.0.7：每行最后一次写入，失败后「重试」原样再发。 */
  const lastRun = useRef(new Map<string, () => void>());
  const run = async (key: string, fn: () => Promise<PeopleWrite>, done?: string): Promise<void> => {
    lastRun.current.set(key, () => void run(key, fn, done));
    setBusy(key);
    const w = await fn();
    setBusy(null);
    setErrors((prev) => {
      const next = new Map(prev);
      if (w.ok) next.delete(key);
      else next.set(key, w.message);
      return next;
    });
    refresh();
    if (w.ok && done !== undefined) {
      const undo = w.undo;
      toast.showNotice(
        undo
          ? { kind: "deleted", text: done, undo: () => void undo().then(() => refresh()) }
          : { kind: "done", text: done },
      );
    }
  };

  const addPerson = async (): Promise<void> => {
    setBusy("new");
    const w = await port.create(newName.trim(), splitAliases(newAliases));
    setBusy(null);
    if (!w.ok) {
      setFormError(w.message);
      return;
    }
    setFormError(null);
    setNewName("");
    setNewAliases("");
    refresh();
  };

  const doAsk = (a: PeopleAsk): void => {
    if (a.kind === "deactivate") void run(a.person.id, () => port.update(a.person.id, { inactive: true }), `已停用 ${a.person.displayName}`);
    else if (a.kind === "delete") void run(a.person.id, () => port.remove(a.person.id), `已删除 ${a.person.displayName}`);
    else void run(a.group.id, () => port.removeGroup(a.group.id), `已删除分组 ${a.group.name}`);
  };

  const active = vm.rows.filter((r) => !r.inactive);
  const inactive = vm.rows.filter((r) => r.inactive);

  const row = (r: PersonVM): ReactElement => (
    <PersonRow
      key={r.id}
      person={r}
      groupNames={groupNames(vm, r.groups)}
      writable={writable}
      busy={busy === r.id}
      error={errors.get(r.id) ?? null}
      onSave={(patch) => void run(r.id, () => port.update(r.id, patch))}
      onStatus={(off) => (off ? setAsk({ kind: "deactivate", person: r }) : void run(r.id, () => port.update(r.id, { inactive: false })))}
      onDelete={() => setAsk({ kind: "delete", person: r })}
      onRetry={() => lastRun.current.get(r.id)?.()}
    />
  );

  return (
    <div className="bcm2-people-page" data-view="people" ref={rootRef}>
      <p className="bcm2-people-counts">{countsText(vm)}</p>
      {vm.missing && vm.rows.length === 0 ? (
        <p className="bcm2-people-missing">
          {vm.missingText ?? MISSING_TEXT}
        </p>
      ) : null}
      <div className="bcm2-people-add">
        <input className="bcm2-people-new-name" aria-label="姓名" placeholder="姓名" value={newName} onChange={(e) => setNewName(e.target.value)} />
        <input className="bcm2-people-new-aliases" aria-label="别名（用、分隔）" placeholder="别名（用、分隔）" value={newAliases} onChange={(e) => setNewAliases(e.target.value)} />
        <button type="button" className="bcm2-btn" data-role="add-person" {...write} disabled={write.disabled || newName.trim() === "" || busy === "new"} onClick={() => void addPerson()}>
          新增人员
        </button>
        {formError ? (
          <p className="bcm2-people-form-error" role="alert">
            {formError}
          </p>
        ) : null}
      </div>
      <ul className="bcm2-people-page-list" aria-label="在用">
        {active.map(row)}
      </ul>
      <PeopleGroups
        groups={vm.groups}
        people={active}
        writable={writable}
        onCreate={(name) => void run("group:new", () => port.createGroup(name, []))}
        onSave={(id, patch) => void run(id, () => port.updateGroup(id, patch))}
        onDelete={(g) => setAsk({ kind: "delete-group", group: g })}
      />
      {vm.unrecognized.length > 0 ? (
        <section className="bcm2-people-unrecognized" aria-label="未识别人名">
          <h3 className="bcm2-people-h">未识别人名</h3>
          <ul>
            {vm.unrecognized.map((u) => (
              <li key={u.name} className="bcm2-people-unknown" data-name={u.name}>
                {u.name}
                <span className="bcm2-people-unknown-count">{u.count} 处</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="bcm2-people-inactive" data-open={showInactive ? "true" : undefined}>
        <button type="button" className="bcm2-people-fold" aria-expanded={showInactive ? "true" : "false"} onClick={() => setShowInactive((o) => !o)}>
          已停用（{inactive.length}）
        </button>
        {showInactive ? (
          <ul className="bcm2-people-page-list" aria-label="已停用">
            {inactive.map(row)}
          </ul>
        ) : null}
      </section>
      {ask
        ? (() => {
            const box = (
              <Confirm
                kind={ask.kind}
                title={askTitle(ask)}
                text={askText(ask)}
                cancelText="取消"
                okText={askOk(ask)}
                style={layer ? anchorStyle(ask) : undefined}
                onCancel={() => setAsk(null)}
                onOk={() => {
                  const a = ask;
                  setAsk(null);
                  doAsk(a);
                }}
              />
            );
            return layer ? createPortal(box, layer) : box;
          })()
        : null}
      {toast.notice && layer
        ? createPortal(
            <Toast kind={toast.notice.kind} text={toast.notice.text} undo={toast.notice.undo} leaving={toast.leaving} onUndo={() => toast.notice?.undo?.()} />,
            layer,
          )
        : null}
    </div>
  );
}
