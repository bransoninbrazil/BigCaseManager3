import type { ReactElement } from "react";
import type { ImportPreview, ImportPreviewRow } from "../../modules/store/contract";
import { emptyText, peopleText, rowTitle, statusText, summaryText } from "./xlsx-model";

function Row({ r }: { r: ImportPreviewRow }): ReactElement {
  return (
    <tr className="bcm2-import-row" data-row={r.row} data-status={r.status} data-skip={r.skipReason}>
      <td className="bcm2-import-no">{r.row}</td>
      <td className="bcm2-import-status">{statusText(r)}</td>
      <td className="bcm2-import-title">{rowTitle(r)}</td>
      <td className="bcm2-import-case">{r.caseName ?? ""}</td>
      <td className="bcm2-import-owners">{peopleText(r.owners)}</td>
      <td className="bcm2-import-helpers">{peopleText(r.helpers)}</td>
      <td className="bcm2-import-problem">{r.error ?? ""}</td>
    </tr>
  );
}

export function ImportPreviewTable({ preview }: { preview: ImportPreview }): ReactElement {
  if (preview.empty) {
    return (
      <p className="bcm2-import-empty" data-reason={preview.emptyReason}>
        {emptyText(preview)}
      </p>
    );
  }
  return (
    <div className="bcm2-import-preview">
      <p className="bcm2-import-summary">
        {summaryText(preview)}
        {preview.mode === "v16" ? (
          <span className="bcm2-import-mode" data-mode="v16">
            旧 16 列模板
          </span>
        ) : null}
      </p>
      {preview.exampleHint ? <p className="bcm2-import-hint">{preview.exampleHint}</p> : null}
      <div className="bcm2-import-scroll">
        <table className="bcm2-import-table">
          <thead>
            <tr>
              <th scope="col">行号</th>
              <th scope="col">状态</th>
              <th scope="col">事项</th>
              <th scope="col">大事项</th>
              <th scope="col">负责人</th>
              <th scope="col">协助人</th>
              <th scope="col">问题</th>
            </tr>
          </thead>
          <tbody>
            {preview.rows.map((r) => (
              <Row key={r.row} r={r} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
