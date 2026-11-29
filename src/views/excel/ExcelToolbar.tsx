import { useEffect, useRef, useState, type ReactElement } from "react";
import { writeControlProps } from "../shared/services";
import { primaryColorStyle } from "../shared/color-style";
import type { ExcelStatusTab, ExcelWho } from "./excel-port";
import { useMenuKeys } from "../shared/menu-keys";

export const WHO_TABS: readonly { id: ExcelWho; label: string }[] = [
  { id: "mine", label: "我的" },
  { id: "others", label: "其他人的" },
  { id: "all", label: "全部" },
];

export const STATUS_TABS: readonly { id: ExcelStatusTab; label: string }[] = [
  { id: "open", label: "未完成" },
  { id: "done", label: "已完成" },
  { id: "all", label: "全部状态" },
];

export interface ExcelToolbarProps {
  primaries: readonly string[];
  primaryColors: Readonly<Record<string, string>>;
  priorityColorKey: string;
  primary: string | null;
  priority: boolean;
  who: ExcelWho;
  status: ExcelStatusTab;
  search: string;
  writable: boolean;
  /** 手机宽（<640）：动作区收进「更多」菜单。 */
  narrow: boolean;
  onPrimary(p: string | null): void;
  onPriority(on: boolean): void;
  onWho(w: ExcelWho): void;
  onStatus(s: ExcelStatusTab): void;
  onSearch(s: string): void;
  onAddRow(): void;
  onNewCase(): void;
  onBack(): void;
  /** 0.0.7 下载（只读也可用）/上传（写入，只读置灰）。 */
  onDownload(): void;
  onUpload(): void;
}

export function ExcelToolbar(p: ExcelToolbarProps): ReactElement {
  const write = writeControlProps(p.writable);
  const allActive = p.primary === null && !p.priority;
  const [open, setOpen] = useState(false);
  const moreRef = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useMenuKeys(menuRef, open, () => setOpen(false));

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointerDown = (e: PointerEvent): void => {
      const root = moreRef.current;
      if (root && e.target instanceof Node && root.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  const menuItem = (role: string, label: string, run: () => void, guarded: boolean): ReactElement => (
    <button
      type="button"
      className="bcm2-menu-item"
      role="menuitem"
      data-role={role}
      {...(guarded ? write : {})}
      onClick={() => {
        run();
        setOpen(false);
      }}
    >
      {label}
    </button>
  );


  return (
    <div className="bcm2-xl-toolbar">
      {p.narrow ? (
        <span className="bcm2-xl-more" ref={moreRef}>
          <button
            type="button"
            className="bcm2-icon"
            data-role="more"
            aria-haspopup="menu"
            aria-expanded={open ? "true" : "false"}
            aria-label="更多"
            title="更多"
            onClick={() => setOpen((o) => !o)}
          />
          {open ? (
            <div className="bcm2-menu" role="menu" data-state="open" ref={menuRef}>
              {menuItem("to-list", "回到列表", () => p.onBack(), false)}
              {menuItem("new-item", "＋新建事项", () => p.onAddRow(), true)}
              {menuItem("new-case", "＋新建大事项", () => p.onNewCase(), true)}
              {menuItem("download", "下载", () => p.onDownload(), false)}
              {menuItem("upload", "上传", () => p.onUpload(), true)}
            </div>
          ) : null}
        </span>
      ) : (
      <div className="bcm2-xl-actions">
        <button
          type="button"
          className="bcm2-btn"
          data-role="to-list"
          onClick={() => p.onBack()}
        >
          回到列表
        </button>
        <button
          type="button"
          className="bcm2-btn"
          data-role="new-item"
          {...write}
          onClick={() => p.onAddRow()}
        >
          ＋新建事项
        </button>
        <button
          type="button"
          className="bcm2-btn"
          data-role="new-case"
          {...write}
          onClick={() => p.onNewCase()}
        >
          ＋新建大事项
        </button>
        <button type="button" className="bcm2-btn" data-role="download" onClick={() => p.onDownload()}>
          下载
        </button>
        <button type="button" className="bcm2-btn" data-role="upload" {...write} onClick={() => p.onUpload()}>
          上传
        </button>
      </div>
      )}
      <div className="bcm2-xl-primary" role="group" aria-label="一级筛选">
        <button
          type="button"
          className="bcm2-chip"
          data-primary=""
          aria-pressed={allActive ? "true" : "false"}
          onClick={() => p.onPrimary(null)}
        >
          全部
        </button>
        {p.primaries.map((x) => (
          <button
            key={x}
            type="button"
            className="bcm2-chip"
            data-primary={x}
            {...(primaryColorStyle(p.primaryColors[x] ?? "") ?? {})}
            aria-pressed={p.primary === x && !p.priority ? "true" : "false"}
            onClick={() => p.onPrimary(x)}
          >
            {x}
          </button>
        ))}
        {p.priorityColorKey && <button
          type="button"
          className="bcm2-chip"
          data-role="priority"
          {...(primaryColorStyle(p.priorityColorKey) ?? {})}
          aria-pressed={p.priority ? "true" : "false"}
          onClick={() => p.onPriority(!p.priority)}
        >
          重点
        </button>}
      </div>
      <div className="bcm2-xl-who" role="group" aria-label="负责人范围">
        {WHO_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className="bcm2-chip"
            data-who={t.id}
            aria-pressed={p.who === t.id ? "true" : "false"}
            onClick={() => p.onWho(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="bcm2-xl-status" role="group" aria-label="完成状态">
        {STATUS_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className="bcm2-chip"
            data-status={t.id}
            aria-pressed={p.status === t.id ? "true" : "false"}
            onClick={() => p.onStatus(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <input
        className="bcm2-xl-search"
        type="search"
        placeholder="搜索"
        aria-label="搜索"
        value={p.search}
        onChange={(e) => p.onSearch(e.target.value)}
      />
    </div>
  );
}
