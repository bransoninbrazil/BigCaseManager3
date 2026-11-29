import { useCallback, useState, type ReactElement } from "react";
import { useServices } from "../shared/services";
import { ImportDialog } from "./ImportDialog";
import { saveFile } from "./save-file";
import { DESKTOP_ONLY_TEXT } from "./xlsx-model";

export interface XlsxActions {
  /** 导出全部未完事项+临时追加（不受筛选影响）并保存。 */
  download(): void;
  /** 打开上传对话框。 */
  openUpload(): void;
  /** 放在工具条下方：结果提示 + 上传对话框。 */
  panel: ReactElement;
}

export function useXlsxActions(): XlsxActions {
  const { store, errorText } = useServices();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<{ text: string; kind: "ok" | "error" } | null>(null);

  const download = useCallback(async () => {
    // 0.0.8：xlsx 按需加载，exportExcel 改为 Promise；未加载成功返回 xlsx_unavailable → 错误提示
    const res = await store.exportExcel();
    if (!res.ok) {
      setMessage({ text: errorText(res.error), kind: "error" });
      return;
    }
    setMessage(saveFile(res.value) ? { text: `已下载 ${res.value.filename}`, kind: "ok" } : { text: DESKTOP_ONLY_TEXT, kind: "error" });
  }, [store, errorText]);

  const openUpload = useCallback(() => {
    setMessage(null);
    setOpen(true);
  }, []);

  const panel = (
    <>
      {message ? (
        <p className="bcm2-xlsx-msg" role="status" data-kind={message.kind}>
          {message.text}
        </p>
      ) : null}
      {open ? (
        <ImportDialog
          onClose={() => setOpen(false)}
          onImported={(n) => {
            setOpen(false);
            setMessage({ text: `已导入 ${n} 条`, kind: "ok" });
          }}
        />
      ) : null}
    </>
  );

  return { download, openUpload, panel };
}
