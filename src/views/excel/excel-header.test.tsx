// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { ExcelCol, ExcelFacet, ExcelSort } from "./excel-port";
import { all, cleanup, click, q, rerender, show, type } from "../shared/dom-test";
import { ExcelHeader, nextSort } from "./ExcelHeader";
import { FilterCard } from "./FilterCard";
afterEach(cleanup);
const COLS: ExcelCol[] = ["kind", "primary", "secondary", "caseName", "short", "work", "target", "rhythm", "due", "status", "note", "owners", "helpers"];
const facets = Object.fromEntries(COLS.map((c) => [c, [] as ExcelFacet[]])) as Record<ExcelCol, ExcelFacet[]>;
facets.status = [{ value: "未开始", count: 3 }, { value: "进行中", count: 2 }];

const LABELS: Record<ExcelCol, string> = {
  kind: "类型",
  primary: "一级",
  secondary: "二级",
  caseName: "所属事项",
  short: "简称",
  work: "具体工作",
  target: "目标完成",
  rhythm: "跟进节奏",
  due: "计划完成",
  status: "状态",
  note: "备注",
  owners: "负责人",
  helpers: "协助人",
};

function labelOf(col: ExcelCol, v: string): string {
  return v;
}

function renderHeader(
  sort: ExcelSort,
  filters: Partial<Record<ExcelCol, readonly string[]>>,
  onSort: (s: ExcelSort) => void,
  onFilter: (col: ExcelCol, values: readonly string[] | null) => void,
  root: HTMLElement | null,
): HTMLElement {
  return show(
    createElement(
      "table",
      null,
      createElement(ExcelHeader, { sort, filters, facets, root, labelOf, onSort, onFilter }),
    ),
  );
}

describe("nextSort", () => {
  it("cycles asc -> desc -> null and resets on new column", () => {
    expect(nextSort(null, "due")).toEqual({ col: "due", dir: "asc" });
    expect(nextSort({ col: "due", dir: "asc" }, "due")).toEqual({ col: "due", dir: "desc" });
    expect(nextSort({ col: "due", dir: "desc" }, "due")).toBeNull();
    expect(nextSort({ col: "due", dir: "desc" }, "work")).toEqual({ col: "work", dir: "asc" });
  });
});

describe("ExcelHeader", () => {
  it("renders 13 columns with labels, optional marks, freeze and aria-sort", () => {
    const onSort = () => {};
    const onFilter = () => {};
    const root = renderHeader({ col: "due", dir: "desc" }, {}, onSort, onFilter, null);
    const ths = all(root, "th.bcm2-xl-th");
    expect(ths).toHaveLength(13);
    const sortButtons = all(root, "button.bcm2-xl-sort");
    expect(sortButtons.map((b) => b.textContent)).toEqual(COLS.map((c) => LABELS[c]));
    const optional = all(root, "small.bcm2-xl-optional");
    expect(optional).toHaveLength(2);
    const targetTh = q(root, 'th.bcm2-xl-th[data-col="target"]');
    const rhythmTh = q(root, 'th.bcm2-xl-th[data-col="rhythm"]');
    expect(targetTh.querySelector("small.bcm2-xl-optional")).not.toBeNull();
    expect(rhythmTh.querySelector("small.bcm2-xl-optional")).not.toBeNull();
    expect(q(root, 'th.bcm2-xl-th[data-col="work"]').getAttribute("data-freeze")).toBe("both");
    expect(q(root, 'th.bcm2-xl-th[data-col="short"]').getAttribute("data-freeze")).toBe("wide");
    expect(q(root, 'th.bcm2-xl-th[data-col="due"]').getAttribute("data-freeze")).toBeNull();
    expect(q(root, 'th.bcm2-xl-th[data-col="due"]').getAttribute("aria-sort")).toBe("descending");
    expect(q(root, 'th.bcm2-xl-th[data-col="work"]').getAttribute("aria-sort")).toBe("none");
  });

  it("clicking active sort button emits null", () => {
    const received: (ExcelSort)[] = [];
    const root = renderHeader({ col: "due", dir: "desc" }, {}, (s) => received.push(s), () => {}, null);
    const dueTh = q(root, 'th.bcm2-xl-th[data-col="due"]');
    click(q(dueTh, "button.bcm2-xl-sort"));
    expect(received).toEqual([null]);
  });

  it("marks funnel active when filter present", () => {
    const root = renderHeader(null, { status: ["未开始"] }, () => {}, () => {}, null);
    expect(q(root, 'th[data-col="status"] button.bcm2-xl-funnel').getAttribute("data-active")).toBe("true");
    expect(q(root, 'th[data-col="kind"] button.bcm2-xl-funnel').getAttribute("data-active")).toBeNull();
  });

  it("opens filter card in portal and applies selection", () => {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const received: { col: ExcelCol; values: readonly string[] | null }[] = [];
    renderHeader(null, {}, () => {}, (col, values) => received.push({ col, values }), root);
    click(q(document, 'th[data-col="status"] button.bcm2-xl-funnel'));
    const pop = q(root, ".bcm2-xl-pop");
    expect(pop).not.toBeNull();
    const opts = all(pop, "label.bcm2-xl-filter-opt");
    expect(opts).toHaveLength(2);
    const counts = all(pop, "span.bcm2-xl-filter-count");
    expect(counts.map((c) => c.textContent)).toEqual(["3", "2"]);
    const inProgress = q(pop, 'label.bcm2-xl-filter-opt[data-value="进行中"] input');
    click(inProgress);
    click(q(pop, "button.bcm2-xl-filter-ok"));
    expect(received).toEqual([{ col: "status", values: ["未开始"] }]);
    expect(root.querySelector(".bcm2-xl-pop")).toBeNull();
  });
});

describe("FilterCard", () => {
  function renderCard(
    selected: readonly string[] | undefined,
    onApply: (values: readonly string[] | null) => void,
  ): HTMLElement {
    return show(
      createElement(FilterCard, {
        facets: facets.status,
        selected,
        labelOf: (v: string) => labelOf("status", v),
        onApply,
        onCancel: () => {},
      }),
    );
  }

  it("reflects all/none/indeterminate state", () => {
    const root = renderCard(undefined, () => {});
    const allBox = q(root, "input.bcm2-xl-filter-all") as HTMLInputElement;
    expect(allBox.checked).toBe(true);
    expect(allBox.indeterminate).toBe(false);
    const inProgress = q(root, 'label.bcm2-xl-filter-opt[data-value="进行中"] input');
    click(inProgress);
    expect(allBox.indeterminate).toBe(true);
  });

  it("clear emits null", () => {
    const received: (readonly string[] | null)[] = [];
    const root = renderCard(["未开始"], (v) => received.push(v));
    click(q(root, "button.bcm2-xl-filter-clear"));
    expect(received).toEqual([null]);
  });

  it("search narrows options", () => {
    const root = renderCard(undefined, () => {});
    type(q(root, "input.bcm2-xl-filter-search") as HTMLInputElement, "进");
    const opts = all(root, "label.bcm2-xl-filter-opt");
    expect(opts).toHaveLength(1);
    expect(opts[0]?.getAttribute("data-value")).toBe("进行中");
  });

  it("all selected emits null on ok", () => {
    const received: (readonly string[] | null)[] = [];
    const root = renderCard(undefined, (v) => received.push(v));
    click(q(root, "button.bcm2-xl-filter-ok"));
    expect(received).toEqual([null]);
  });
});
