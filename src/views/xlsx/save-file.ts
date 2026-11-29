import type { ExcelFile } from "../../modules/store/contract";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** 以浏览器下载保存；宿主不支持 Blob URL 时返回 false（界面提示「请在电脑上操作」）。 */
export function saveFile(file: ExcelFile, doc: Document = document): boolean {
  if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return false;
  const blob = new Blob([file.bytes as unknown as BlobPart], { type: XLSX_MIME });
  const href = URL.createObjectURL(blob);
  const a = doc.createElement("a");
  a.href = href;
  a.download = file.filename;
  a.className = "bcm2-xlsx-save-link";
  doc.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 0);
  return true;
}

/** 读选中文件为字节；读不了返回 null。 */
export function readFileBytes(f: Blob): Promise<Uint8Array | null> {
  if (typeof f.arrayBuffer === "function") {
    return f.arrayBuffer().then(
      (b) => new Uint8Array(b),
      () => null,
    );
  }
  return new Promise((resolve) => {
    if (typeof FileReader === "undefined") {
      resolve(null);
      return;
    }
    const r = new FileReader();
    r.onload = () => resolve(r.result instanceof ArrayBuffer ? new Uint8Array(r.result) : null);
    r.onerror = () => resolve(null);
    r.readAsArrayBuffer(f);
  });
}
