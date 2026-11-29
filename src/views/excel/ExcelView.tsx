import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { useServices } from "../shared/services";
import type { PagePrefs, PagePrefsOf } from "../shared/page-prefs";
type ExcelPrefs = PagePrefsOf<"excel">;
import { useFlowSpec } from "../flow/flow-state";
import { useFlowToast } from "../flow/useFlowToast";
import { Toast } from "../../ui/toast/Toast";
import { CaseForm } from "../flow/forms/CaseForm";
import { createStoreExcelPort } from "./excel-port-store";
import type { ExcelInput, ExcelQuery, ExcelVM, ExcelWrite } from "./excel-port";
import { ExcelToolbar } from "./ExcelToolbar";
import { useXlsxActions } from "../xlsx/useXlsxActions";

/** 手机宽（<640）只读横滚：与日历同口径用媒体查询判定；冻结列仍归容器查询（CSS）。 */
function narrowScreen(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(max-width: 639px)").matches;
}
import { ExcelTable } from "./ExcelTable";
import { LEFT_VIEW_TEXT, useExcelWrites } from "./useExcelWrites";

export function ExcelView(p: { prefs: PagePrefs<ExcelPrefs> }): ReactElement {
  const { store, errorText, go, layer } = useServices();
  const port = useMemo(() => createStoreExcelPort(store, errorText), [store, errorText]);
  const flow = useFlowSpec();
  const [prefs, setPrefsState] = useState<ExcelPrefs>(() => p.prefs.get());
  const [flowPair, setFlowPair] = useState(() => {
    const s = flow.get();
    return { primary: s.primary, priority: s.priority };
  });
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const [addSignal, setAddSignal] = useState(0);
  const [caseOpen, setCaseOpen] = useState(false);

  const query: ExcelQuery = { primary: flowPair.primary, priority: flowPair.priority, ...prefs };
  const queryRef = useRef<ExcelQuery>(query);
  queryRef.current = query;

  const [vm, setVm] = useState<ExcelVM>(() => port.load(query));
  const refresh = useCallback(() => setVm(port.load(queryRef.current)), [port]);

  useEffect(() => {
    refresh();
  }, [refresh, JSON.stringify(query)]);

  useEffect(() => {
    const unsub = flow.subscribe(() => {
      const s = flow.get();
      setFlowPair({ primary: s.primary, priority: s.priority });
    });
    return unsub;
  }, [flow]);

  const toast = useFlowToast();
  const xlsx = useXlsxActions();
  const isVisible = useCallback(
    (id: string) => port.load(queryRef.current).rows.some((r) => r.recordId === id),
    [port],
  );
  const writes = useExcelWrites({
    port,
    showNotice: toast.showNotice,
    refresh,
    isVisible,
    followText: errorText({ code: "follow_case" }),
  });

  useEffect(() => {
    const unsub = store.subscribe((e) => {
      refresh();
      if (e.reason === "load") writes.clearFailed();
    });
    return unsub;
  }, [store, refresh, writes]);

  const setPrefs = useCallback(
    (patch: Partial<ExcelPrefs>) => setPrefsState(p.prefs.set(patch)),
    [p.prefs],
  );

  const onCreate = useCallback(
    async (input: ExcelInput): Promise<ExcelWrite> => {
      const w = await port.create(input);
      if (w.ok) {
        refresh();
        if (w.recordId && !isVisible(w.recordId)) {
          toast.showNotice({ kind: "done", text: LEFT_VIEW_TEXT });
        }
      }
      return w;
    },
    [port, refresh, isVisible, toast],
  );

  const narrow = narrowScreen();
  const writable = store.source().writable && !narrow;

  return (
    <div className="bcm2-xl" data-view="excel" data-narrow={narrow ? "true" : undefined} ref={setRoot}>
      <ExcelToolbar
        primaries={vm.options.primaries}
        primaryColors={vm.options.primaryColors}
        priorityColorKey={vm.options.priorityColorKey}
        primary={flowPair.primary}
        priority={flowPair.priority}
        who={prefs.who}
        status={prefs.status}
        search={prefs.search}
        writable={writable}
        narrow={narrow}
        onPrimary={(x) => flow.set({ primary: x, priority: false })}
        onPriority={(on) => flow.set({ priority: on })}
        onWho={(who) => setPrefs({ who })}
        onStatus={(status) => setPrefs({ status })}
        onSearch={(search) => setPrefs({ search })}
        onAddRow={() => setAddSignal((n) => n + 1)}
        onNewCase={() => setCaseOpen((o) => !o)}
        onBack={() => go({ view: "flow" })}
        onDownload={xlsx.download}
        onUpload={xlsx.openUpload}

      />
      {xlsx.panel}
      {caseOpen ? (
        <div className="bcm2-xl-editor">
          <CaseForm
            mode="new"
            options={vm.options}
            revision={vm.revision}
            store={store}
            writable={writable}
            errorText={errorText}
            onClose={() => setCaseOpen(false)}
            onSaved={() => {
              setCaseOpen(false);
              refresh();
            }}
          />
        </div>
      ) : null}
      <ExcelTable
        vm={vm}
        sort={prefs.sort}
        filters={prefs.filters}
        root={root}
        writable={writable}
        port={port}
        writes={writes}
        refresh={refresh}
        addSignal={addSignal}
        onSort={(sort) => setPrefs({ sort })}
        onFilter={(col, values) => {
          const next = { ...prefs.filters };
          if (values === null) delete next[col];
          else next[col] = values;
          setPrefs({ filters: next });
        }}
        onCreate={onCreate}
      />
      {toast.notice && layer
        ? createPortal(
            <Toast
              kind={toast.notice.kind}
              text={toast.notice.text}
              undo={toast.notice.undo}
              leaving={toast.leaving}
              onUndo={() => toast.notice?.undo?.()}
            />,
            layer,
          )
        : null}
    </div>
  );
}
