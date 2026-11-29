import type { ReactElement } from "react";
import type { FlowResult, FlowSpec } from "../../../modules/store/contract";
import { FilterBar } from "./FilterBar";
import { useServices, writeControlProps } from "../../shared/services";
import type { NewKind } from "../FlowView";
import { useXlsxActions } from "../../xlsx/useXlsxActions";

export interface FlowToolbarProps {
  result: FlowResult;
  spec: FlowSpec;
  onSpecChange(patch: Partial<FlowSpec>): void;
  writable: boolean;
  newKind: NewKind;
  onNewToggle(kind: "item" | "case"): void;
}

export function FlowToolbar({ result, spec, onSpecChange, writable, newKind, onNewToggle }: FlowToolbarProps): ReactElement {
  const write = writeControlProps(writable);
  const { go } = useServices();
  const xlsx = useXlsxActions();
  return (
    <>
    <div className="bcm2-flow-toolbar">
      <div className="bcm2-flow-actions">
        <button
          type="button"
          className="bcm2-btn"
          data-role="new-item"
          aria-expanded={newKind === "item" ? "true" : "false"}
          {...write}
          onClick={() => onNewToggle("item")}
        >
          新建事项
        </button>
        <button
          type="button"
          className="bcm2-btn"
          data-role="new-case"
          aria-expanded={newKind === "case" ? "true" : "false"}
          {...write}
          onClick={() => onNewToggle("case")}
        >
          新建大事项
        </button>
        <button type="button" className="bcm2-btn" data-role="to-excel" onClick={() => go({ view: "excel" })}>
          转化为Excel
        </button>
        <button type="button" className="bcm2-btn" data-role="download" onClick={xlsx.download}>
          下载
        </button>
        <button type="button" className="bcm2-btn" data-role="upload" {...write} onClick={xlsx.openUpload}>
          上传
        </button>
      </div>
      <FilterBar result={result} spec={spec} onSpecChange={onSpecChange} />
      <button
        type="button"
        className="bcm2-settings-btn"
        data-role="settings"
        onClick={() => go({ view: "settings" })}
      >
        设置
      </button>
    </div>
    {xlsx.panel}
    </>
  );
}
