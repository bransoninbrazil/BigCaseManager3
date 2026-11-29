import { useState, type ReactElement } from "react";
import type { ExcelCol, ExcelFacet, ExcelFilters, ExcelSort } from "./excel-port";
import { EXCEL_COLUMNS } from "./excel-columns";
import { CellPopover } from "./CellPopover";
import { FilterCard } from "./FilterCard";

export function nextSort(cur: ExcelSort, col: ExcelCol): ExcelSort {
  if (cur === null || cur.col !== col) {
    return { col, dir: "asc" };
  }
  if (cur.dir === "asc") {
    return { col, dir: "desc" };
  }
  return null;
}

export interface ExcelHeaderProps {
  sort: ExcelSort;
  filters: ExcelFilters;
  facets: Record<ExcelCol, readonly ExcelFacet[]>;
  root: HTMLElement | null;
  labelOf(col: ExcelCol, value: string): string;
  onSort(sort: ExcelSort): void;
  onFilter(col: ExcelCol, values: readonly string[] | null): void;
}

interface OpenState {
  col: ExcelCol;
  anchor: HTMLElement;
}

export function ExcelHeader(p: ExcelHeaderProps): ReactElement {
  const [open, setOpen] = useState<OpenState | null>(null);

  return (
    <thead className="bcm2-xl-head">
      <tr>
        <th className="bcm2-xl-rowhead" data-freeze="both" scope="col">
          <span className="bcm2-xl-sr">行</span>
        </th>
        {EXCEL_COLUMNS.map((column) => {
          const col = column.col;
          const label = column.label;
          const selected = p.filters[col];
          const active = Array.isArray(selected) && selected.length > 0;
          const ariaSort =
            p.sort?.col === col
              ? p.sort.dir === "asc"
                ? "ascending"
                : "descending"
              : "none";
          return (
            <th
              key={col}
              scope="col"
              className="bcm2-xl-th"
              data-col={col}
              data-freeze={column.freeze ?? undefined}
              aria-sort={ariaSort}
            >
              <button
                type="button"
                className="bcm2-xl-sort"
                onClick={() => p.onSort(nextSort(p.sort, col))}
              >
                {label}
              </button>
              {column.optional ? (
                <small className="bcm2-xl-optional">可选</small>
              ) : null}
              <button
                type="button"
                className="bcm2-xl-funnel"
                aria-label={`筛选 ${label}`}
                data-active={active ? "true" : undefined}
                onClick={(e) => {
                  const anchor = e.currentTarget;
                  setOpen((prev) =>
                    prev !== null && prev.col === col ? null : { col, anchor },
                  );
                }}
              />
              {open !== null && open.col === col ? (
                <CellPopover
                  root={p.root}
                  anchor={open.anchor}
                  label={`筛选 ${label}`}
                  onClose={() => setOpen(null)}
                >
                  <FilterCard
                    facets={p.facets[col]}
                    selected={p.filters[col]}
                    labelOf={(v) => p.labelOf(col, v)}
                    onApply={(v) => {
                      p.onFilter(col, v);
                      setOpen(null);
                    }}
                    onCancel={() => setOpen(null)}
                  />
                </CellPopover>
              ) : null}
            </th>
          );
        })}
      </tr>
    </thead>
  );
}
