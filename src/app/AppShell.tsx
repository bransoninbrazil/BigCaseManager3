import { Component, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ErrorInfo, ReactElement, ReactNode } from "react";
import type { BackgroundTick, Store, StoreEvent } from "../modules/store/contract";
import type { TimezonePort } from "../modules/timezone/contract";
import { ServicesContext } from "../views/shared/services";
import type { ViewDef, ViewServices } from "../views/shared/services";
import { errorText } from "./errors/codes-zh";
import { ErrorPanel } from "./errors/ErrorPanel";
import { formatZoneHeader } from "./tz-label";
import { createRegistry } from "./registry";
import type { Registry } from "./registry";
import { createRouter, useRoute } from "./router";
import type { Router } from "./router";
import { createFlowSpecStore, DEFAULT_FLOW_SPEC, FlowSpecProvider, type PrefsStorage } from "../views/flow/flow-state";
import { trashView } from "../views/trash/register";
import { settingsView } from "../views/settings/register";
import { renderBcm2Settings } from "./settings/SettingsTab";
import { LeaseBar } from "./LeaseBar";
import { ReadonlyReasonBar } from "./ReadonlyReasonBar";
import { RecentWritesBar } from "./RecentWritesBar";
import { sourceBadge } from "./source-kinds";
import { repairPromptText, tickNotices } from "../views/check/check-model";
import { PendingBar } from "./PendingBar";
import { PendingProvider, usePendingState } from "../views/shared/pending-marks";
import { opRecordId, QUEUED_TEXT, withQueuedHook } from "./queued-store";

interface Notice {
  id: number;
  kind: "error" | "notice" | "readonly";
  text: string;
}

interface ShellProps {
  store: Store;
  clock: TimezonePort;
  registry?: Registry;
  router?: Router;
  prefs?: PrefsStorage;
}

function defaultRegistry(): Registry {
  const reg = createRegistry();
  reg.registerView({
    id: "flow",
    title: "未完事项",
    slot: "tab",
    order: 10,
    render: () => <div className="bcm2-placeholder">未完事项</div>,
  });
  reg.registerView(trashView);
  reg.registerView(settingsView);
  return reg;
}

function mergeRegistry(extra: Registry | undefined): Registry {
  const base = defaultRegistry();
  if (!extra) return base;
  const merged = createRegistry();
  const seen = new Set<string>();
  for (const v of extra.listViews()) {
    merged.registerView(v);
    seen.add(v.id);
  }
  for (const v of base.listViews()) {
    if (!seen.has(v.id)) merged.registerView(v);
  }
  return merged;
}

class ShellErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error): { error: Error | null } {
    return { error };
  }
  override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    /* 忽略 */
  }
  override render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="bcm2-root">
          <ErrorPanel message={this.state.error.message} onRetry={() => this.setState({ error: null })} />
        </div>
      );
    }
    return this.props.children;
  }
}

function ShellInner({ store, clock, registry, router, prefs }: ShellProps): ReactElement {
  const reg = useMemo(() => mergeRegistry(registry), [registry]);
  const rt = useMemo(() => router ?? createRouter({ view: "flow" }), [router]);
  const flowSpec = useMemo(() => createFlowSpecStore(DEFAULT_FLOW_SPEC, prefs), [prefs]);
  const [route, go] = useRoute(rt);
  const [source, setSource] = useState(() => store.source());
  const [reloading, setReloading] = useState(false);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  const noticeSeq = useRef(0);

  const pushNotice = useCallback((kind: Notice["kind"], text: string) => {
    noticeSeq.current += 1;
    const id = noticeSeq.current;
    setNotices((prev) => [...prev, { id, kind, text }]);
  }, []);

  useEffect(() => {
    const unsub = store.subscribe((_e: StoreEvent) => {
      setSource(store.source());
    });
    return unsub;
  }, [store]);

  // 0.0.8 r2：首轮后台由数据层 startBackground() 跑（界面不再自己 tickBackground）。
  // 提示取事件上的 result，没有就 lastBackgroundResult()；只报问题、不含路径；同一句还在条上就不重复加。
  const shownTick = useRef<unknown>(null);
  const pushUnique = useCallback((kind: Notice["kind"], text: string) => {
    setNotices((prev) => {
      if (prev.some((x) => x.kind === kind && x.text === text)) return prev;
      noticeSeq.current += 1;
      return [...prev, { id: noticeSeq.current, kind, text }];
    });
  }, []);
  const showTick = useCallback(
    (t: BackgroundTick | null | undefined) => {
      if (!t || t === shownTick.current) return;
      shownTick.current = t;
      for (const n of tickNotices(t)) pushUnique(n.kind, n.text);
    },
    [pushUnique],
  );
  useEffect(() => {
    showTick(store.lastBackgroundResult());
    const unsub = store.subscribe((e: StoreEvent) => {
      if (e.reason === "background") showTick(e.result ?? store.lastBackgroundResult());
    });
    return unsub;
  }, [store, showTick]);

  // 0.0.8 r2：待写入（本机队列 +手机排单）；手机 apply 返回 queued 时先标行并提示
  const pending = usePendingState(store);
  const { markQueued, reload: reloadPending } = pending;
  const viewStore = useMemo(
    () =>
      withQueuedHook(store, (op) => {
        const id = opRecordId(op);
        if (id) markQueued(id);
        pushUnique("notice", QUEUED_TEXT);
        reloadPending();
      }),
    [store, markQueued, reloadPending, pushUnique],
  );

  const tabs = reg.listViews("tab");
  const allViews = reg.listViews();
  const currentId = route.view;
  const current = allViews.find((v) => v.id === currentId);

  useEffect(() => {
    if (!current) {
      pushNotice("notice", `视图不存在：${currentId}，已回到未完事项`);
      go({ view: "flow" });
    }
  }, [current, currentId, go, pushNotice]);

  const tz = clock.deviceTimeZone();
  const tzText = formatZoneHeader(tz, clock.zoneLabel(tz));

  const renderSettings = useCallback(
    (el: HTMLElement) => {
      renderBcm2Settings(el, store, { errorText });
    },
    [store],
  );

  const services: ViewServices = useMemo(
    () => ({
      store: viewStore,
      clock,
      tz,
      errorText,
      go,
      layer,
      renderSettings,
      route,
    }),
    [viewStore, clock, tz, go, layer, renderSettings, route],
  );

  const onReload = useCallback(async () => {
    setReloading(true);
    try {
      const res = await store.reload();
      if (!res.ok) pushNotice("error", errorText(res.error));
      setSource(store.source());
      // 0.0.8：读取只提示要修的地方，不自动写；到设置页「数据检查」修
      if (res.ok) {
        const hint = repairPromptText(store.inspectData().repairCount);
        if (hint) pushNotice("notice", hint);
      }
    } catch (e) {
      pushNotice("error", String(e));
    } finally {
      setReloading(false);
    }
  }, [store, pushNotice]);

  const closeNotice = useCallback((id: number) => {
    setNotices((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const sourceLabel = sourceBadge(source);
  const view: ViewDef | undefined = current;

  return (
    <FlowSpecProvider store={flowSpec}>
      <ServicesContext.Provider value={services}>
        <div className="bcm2-root" data-source={source.kind}>
          <header className="bcm2-head">
            <h1 className="bcm2-title">BigCaseManager3</h1>
            <span className="bcm2-tz">{tzText}</span>
            <nav className="bcm2-tabs" role="tablist">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  className="bcm2-tab"
                  role="tab"
                  data-view={t.id}
                  aria-selected={t.id === currentId || (t.id === "flow" && currentId === "excel")}
                  onClick={() => go({ view: t.id })}
                >
                  {t.title}
                </button>
              ))}
            </nav>
            <span className="bcm2-source" data-source={source.kind} data-writable={source.writable ? "true" : "false"}>
              {sourceLabel}
            </span>
            <button className="bcm2-reload" disabled={reloading} onClick={() => void onReload()}>
              重新读取
            </button>
          </header>
          <ReadonlyReasonBar store={store} errorText={errorText} onGoCheck={() => go({ view: "settings", tab: "check" })} />
          <LeaseBar store={store} errorText={errorText} onChanged={() => setSource(store.source())} />
          <RecentWritesBar store={store} clock={clock} errorText={errorText} onChanged={() => setSource(store.source())} />
          <PendingBar state={pending.state} store={store} errorText={errorText} onChanged={reloadPending} />
          <div className="bcm2-notices">
            {notices.map((n) => (
              <p key={n.id} className="bcm2-notice" data-kind={n.kind}>
                {n.text}
                <button className="bcm2-notice-close" onClick={() => closeNotice(n.id)}>
                  ×
                </button>
              </p>
            ))}
          </div>
          <main className="bcm2-view" data-view={currentId}>
            <PendingProvider value={pending.state}>{view ? view.render() : null}</PendingProvider>
          </main>
          <div className="bcm2-layer" ref={setLayer} />
        </div>
      </ServicesContext.Provider>
    </FlowSpecProvider>
  );
}

export function AppShell(props: ShellProps): ReactElement {
  return (
    <ShellErrorBoundary>
      <ShellInner {...props} />
    </ShellErrorBoundary>
  );
}
