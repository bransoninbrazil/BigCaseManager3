import { useState, type ReactElement } from "react";
import type { ImportPreview } from "../../modules/store/contract";
import { useServices, writeControlProps } from "../shared/services";
import { ImportPreviewTable } from "./ImportPreviewTable";
import { readFileBytes, saveFile } from "./save-file";
import { DESKTOP_ONLY_TEXT, TEMPLATE_LABEL, confirmLabel, importItems } from "./xlsx-model";

type Phase = "pick" | "loading" | "preview" | "saving";

export interface ImportDialogProps {
  onClose(): void;
  onImported(count: number): void;
}

export function ImportDialog(p: ImportDialogProps): ReactElement {
  const { store, errorText } = useServices();
  const writable = store.source().writable;
  const [phase, setPhase] = useState<Phase>("pick");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onFile = async (f: File | undefined): Promise<void> => {
    if (!f) return;
    setError(null);
    setPreview(null);
    setPhase("loading");
    const bytes = await readFileBytes(f);
    if (bytes === null) {
      setError(DESKTOP_ONLY_TEXT);
      setPhase("pick");
      return;
    }
    const res = await store.previewImport(bytes);
    if (!res.ok) {
      setError(errorText(res.error));
      setPhase("pick");
      return;
    }
    setPreview(res.value);
    setPhase("preview");
  };

  const onTemplate = async (): Promise<void> => {
    const res = await store.excelTemplate();
    if (!res.ok) {
      setError(errorText(res.error));
      return;
    }
    if (!saveFile(res.value)) setError(DESKTOP_ONLY_TEXT);
  };

  const onConfirm = async (): Promise<void> => {
    if (!preview || !preview.canConfirm) return;
    const items = importItems(preview);
    setPhase("saving");
    setError(null);
    const expectRevision = store.query({ view: "options" }).revision;
    const res = await store.apply({ kind: "excel.import", items, expectRevision });
    if (!res.ok) {
      setError(errorText(res.error));
      setPhase("preview");
      return;
    }
    p.onImported(res.imported?.length ?? items.length);
  };

  const write = writeControlProps(writable);
  const canConfirm = phase === "preview" && preview !== null && preview.canConfirm && writable;
  const busy = phase === "loading" || phase === "saving";

  return (
    <div className="bcm2-import" role="dialog" aria-label="上传 Excel" data-state={phase}>
      <div className="bcm2-import-head">
        <h3 className="bcm2-import-heading">上传 Excel</h3>
        <button type="button" className="bcm2-icon" data-role="close" aria-label="关闭" onClick={p.onClose} />
      </div>
      <div className="bcm2-import-pick">
        <input
          className="bcm2-import-file"
          type="file"
          accept=".xlsx"
          aria-label="选择 Excel 文件"
          disabled={busy}
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            void onFile(f);
          }}
        />
        <button type="button" className="bcm2-btn" data-role="template" onClick={onTemplate}>
          {TEMPLATE_LABEL}
        </button>
      </div>
      {phase === "loading" ? (
        <p className="bcm2-import-loading" role="status">
          正在读取…
        </p>
      ) : null}
      {error ? (
        <p className="bcm2-import-error" role="alert">
          {error}
        </p>
      ) : null}
      {preview ? <ImportPreviewTable preview={preview} /> : null}
      {preview && !preview.empty && preview.summary.errors > 0 ? (
        <p className="bcm2-import-blocked">有错误行，请改文件后重新上传</p>
      ) : null}
      <div className="bcm2-import-foot">
        <button type="button" className="bcm2-btn" data-role="cancel" onClick={p.onClose}>
          取消
        </button>
        <button
          type="button"
          className="bcm2-btn mod-cta"
          data-role="confirm"
          {...write}
          disabled={!canConfirm}
          onClick={() => void onConfirm()}
        >
          {preview ? confirmLabel(preview) : "确认导入"}
        </button>
      </div>
    </div>
  );
}
