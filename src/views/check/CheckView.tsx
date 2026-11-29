import { useState, type ReactElement } from "react";
import type { CheckReport } from "../../modules/store/contract";
import { useServices, writeControlProps } from "../shared/services";
import { Confirm } from "../../ui/confirm/Confirm";
import { EMPTY_TEXT, MIGRATION_TEXT, NOT_WRITER_HINT, REPAIR_CONFIRM, UPGRADE_CONFIRM, summaryText } from "./check-model";

type Ask = "repair" | "upgrade";

/** 设置页「数据检查」：检查只读；修复/升级二次确认后才写（只写沙盒，由数据层把关）。 */
export function CheckView(): ReactElement {
  const { store, errorText } = useServices();
  const [report, setReport] = useState<CheckReport | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const inspect = (): void => {
    setMessage(null);
    setReport(store.inspectData());
  };

  const run = async (a: Ask): Promise<void> => {
    setBusy(true);
    const rev = store.query({ view: "options" }).revision;
    const res = a === "repair" ? await store.repairData(rev) : await store.upgradeData(rev);
    setBusy(false);
    setMessage(res.ok ? { kind: "ok", text: a === "repair" ? "已修复" : "已升级" } : { kind: "error", text: errorText(res.error) });
    setReport(store.inspectData());
  };

  const repairW = writeControlProps(report !== null && report.canRepair && report.repairCount > 0 && !busy);
  const upgradeW = writeControlProps(report !== null && report.canUpgrade && !busy);
  const conf = ask === "upgrade" ? UPGRADE_CONFIRM : REPAIR_CONFIRM;

  return (
    <div className="bcm2-check" data-view="check">
      <div className="bcm2-check-actions">
        <button type="button" className="bcm2-btn" data-role="inspect" disabled={busy} onClick={inspect}>
          检查数据
        </button>
        <button type="button" className="bcm2-btn" data-role="repair" {...repairW} onClick={() => setAsk("repair")}>
          修复
        </button>
        <button type="button" className="bcm2-btn" data-role="upgrade" {...upgradeW} onClick={() => setAsk("upgrade")}>
          升级
        </button>
      </div>
      {report !== null && !report.canRepair ? <p className="bcm2-check-hint">{NOT_WRITER_HINT}</p> : null}
      {report === null ? (
        <p className="bcm2-placeholder">{EMPTY_TEXT}</p>
      ) : (
        <section className="bcm2-check-report" aria-label="检查报告" data-migration={report.migration}>
          <p className="bcm2-check-summary">{summaryText(report)}</p>
          <p className="bcm2-check-migration" data-migration={report.migration}>
            {MIGRATION_TEXT[report.migration]}
          </p>
          {report.issues.length > 0 ? (
            <ul className="bcm2-check-issues" aria-label="问题">
              {report.issues.map((i, n) => (
                <li key={`${i.code}-${n}`} className="bcm2-check-issue" data-code={i.code}>
                  {i.message}
                </li>
              ))}
            </ul>
          ) : (
            <p className="bcm2-check-ok">没有发现需要修的问题</p>
          )}
          {report.unrecognized.length > 0 ? (
            <ul className="bcm2-check-unknown" aria-label="未识别人名">
              {report.unrecognized.map((u) => (
                <li key={u.name} className="bcm2-check-name" data-name={u.name}>
                  {u.name}
                  <span className="bcm2-check-count">{u.count} 处</span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      )}
      {message ? (
        <p className="bcm2-check-msg" role="status" data-kind={message.kind}>
          {message.text}
        </p>
      ) : null}
      {ask ? (
        <Confirm
          kind={ask}
          title={conf.title}
          text={conf.text}
          cancelText="取消"
          okText={conf.ok}
          onCancel={() => setAsk(null)}
          onOk={() => {
            const a = ask;
            setAsk(null);
            void run(a);
          }}
        />
      ) : null}
    </div>
  );
}
