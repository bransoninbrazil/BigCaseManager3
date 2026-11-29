import { useEffect, useRef, useState, type ReactElement } from "react";
import { useServices } from "../shared/services";
import { CatalogView } from "./CatalogView";
import { PeopleView } from "../people/PeopleView";
import { CheckView } from "../check/CheckView";

type TabId = "general" | "folders" | "people" | "check";

const TABS: ReadonlyArray<{ id: TabId; label: string; enabled: boolean }> = [
  { id: "general", label: "常规", enabled: true },
  { id: "folders", label: "目录", enabled: true },
  { id: "people", label: "人员", enabled: true },
  { id: "check", label: "数据检查", enabled: true },
];

export function SettingsView(): ReactElement {
  const { go, renderSettings, route } = useServices();
  const panelRef = useRef<HTMLElement | null>(null);
  const [tab, setTab] = useState<TabId>(TABS.find((t) => t.id === route?.tab)?.id ?? "general");
  useEffect(() => {
    const want = TABS.find((t) => t.id === route?.tab)?.id;
    if (want) setTab(want);
  }, [route?.tab]);

  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    if (renderSettings) renderSettings(el);
    return () => {
      el.replaceChildren();
    };
  }, [renderSettings, tab]);

  return (
    <section className="bcm2-settings-view">
      <div className="bcm2-settings-head">
        <button type="button" className="bcm2-btn" data-role="back" onClick={() => go({ view: "flow" })}>
          返回
        </button>
      </div>
      <nav className="bcm2-settings-tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className="bcm2-settings-tab"
            role="tab"
            data-tab={t.id}
            aria-selected={tab === t.id ? "true" : "false"}
            disabled={!t.enabled}
            onClick={t.enabled ? () => setTab(t.id) : undefined}
          >
            {t.label}
            {t.enabled ? null : <span className="bcm2-later">后续版本</span>}
          </button>
        ))}
      </nav>
      {tab === "general" ? (
        <section key="general" className="bcm2-settings-panel" data-tab={tab} ref={panelRef} />
      ) : tab === "check" ? (
        <section key="check" className="bcm2-settings-panel" data-tab={tab}>
          <CheckView />
        </section>
      ) : tab === "people" ? (
        <section key="people" className="bcm2-settings-panel" data-tab={tab}>
          <PeopleView />
        </section>
      ) : (
        <section key="folders" className="bcm2-settings-panel" data-tab={tab}>
          <CatalogView />
        </section>
      )}
    </section>
  );
}
