import { useEffect, useRef, useState, type ReactElement } from "react";
import type { ExcelFacet } from "./excel-port";

export interface FilterCardProps {
  facets: readonly ExcelFacet[];
  /** 当前已筛的值；undefined = 本列未筛（全选）。 */
  selected: readonly string[] | undefined;
  /** 显示文字（日期列传格式化函数）；空值显示「（空）」。 */
  labelOf(value: string): string;
  /** null = 清除本列筛选。 */
  onApply(values: readonly string[] | null): void;
  onCancel(): void;
}

export function FilterCard(p: FilterCardProps): ReactElement {
  const [search, setSearch] = useState("");
  const [checked, setChecked] = useState<Set<string>>(() => {
    if (p.selected === undefined) {
      return new Set(p.facets.map((f) => f.value));
    }
    return new Set(p.selected);
  });

  const allRef = useRef<HTMLInputElement | null>(null);

  const trimmed = search.trim().toLowerCase();
  const visible = p.facets.filter((f) => {
    if (trimmed === "") {
      return true;
    }
    const label = p.labelOf(f.value).toLowerCase();
    return label.includes(trimmed) || f.value.toLowerCase().includes(trimmed);
  });

  const visibleAllChecked =
    visible.length > 0 && visible.every((f) => checked.has(f.value));
  const visibleSomeChecked = visible.some((f) => checked.has(f.value));
  const indeterminate = visibleSomeChecked && !visibleAllChecked;

  useEffect(() => {
    const el = allRef.current;
    if (el !== null) {
      el.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  const toggleAll = (): void => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (visibleAllChecked) {
        for (const f of visible) {
          next.delete(f.value);
        }
      } else {
        for (const f of visible) {
          next.add(f.value);
        }
      }
      return next;
    });
  };

  const toggleOne = (value: string): void => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(value)) {
        next.delete(value);
      } else {
        next.add(value);
      }
      return next;
    });
  };

  const handleOk = (): void => {
    const allChecked = p.facets.every((f) => checked.has(f.value));
    if (allChecked) {
      p.onApply(null);
      return;
    }
    const values = p.facets
      .filter((f) => checked.has(f.value))
      .map((f) => f.value);
    p.onApply(values);
  };

  return (
    <div className="bcm2-xl-filter">
      <label className="bcm2-xl-filter-all-label">
        <input
          ref={allRef}
          className="bcm2-xl-filter-all"
          type="checkbox"
          checked={visibleAllChecked}
          onChange={toggleAll}
        />
        <span>全选</span>
      </label>
      <input
        className="bcm2-xl-filter-search"
        type="search"
        placeholder="搜索"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <ul className="bcm2-xl-filter-list">
        {visible.map((f) => {
          const label = p.labelOf(f.value);
          return (
            <li key={f.value}>
              <label className="bcm2-xl-filter-opt" data-value={f.value}>
                <input
                  type="checkbox"
                  checked={checked.has(f.value)}
                  onChange={() => toggleOne(f.value)}
                />
                <span className="bcm2-xl-filter-label">
                  {label === "" ? "（空）" : label}
                </span>
                <span className="bcm2-xl-filter-count">{f.count}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="bcm2-xl-filter-foot">
        <button
          className="bcm2-xl-filter-clear"
          type="button"
          onClick={() => p.onApply(null)}
        >
          清除筛选
        </button>
        <button
          className="bcm2-xl-filter-cancel"
          type="button"
          onClick={() => p.onCancel()}
        >
          取消
        </button>
        <button
          className="bcm2-xl-filter-ok mod-cta"
          type="button"
          onClick={handleOk}
        >
          确定
        </button>
      </div>
    </div>
  );
}
