import type {
	ApplyResult,
	ExcelCol,
	ExcelResult,
	ExcelRow,
	ExcelSpec,
	Op,
	Options,
	QueryResult,
	QuerySpec,
	SourceState,
	Store,
} from "../../modules/store/contract";
import { createFakeStoreBag, emptyOptions } from "../shared/testing";

export const EXCEL_COLS: readonly ExcelCol[] = [
	"kind",
	"primary",
	"secondary",
	"caseName",
	"short",
	"work",
	"target",
	"rhythm",
	"due",
	"status",
	"note",
	"owners",
	"helpers",
];

function cellText(row: ExcelRow, col: ExcelCol): string {
	switch (col) {
		case "kind":
			return row.kind;
		case "primary":
			return row.primary;
		case "secondary":
			return row.secondary;
		case "caseName":
			return row.caseName;
		case "short":
			return row.short;
		case "work":
			return row.work;
		case "target":
			return row.target === null ? "" : row.target.date + (row.target.time ? " " + row.target.time : "");
		case "rhythm":
			return row.rhythm;
		case "due":
			return row.due === null ? "" : row.due.date + (row.due.time ? " " + row.due.time : "");
		case "status":
			return row.status;
		case "note":
			return row.note;
		case "owners":
			return row.owners.join("、");
		case "helpers":
			return row.helpers.join("、");
	}
}

export function excelRow(p: Partial<ExcelRow> & { recordId: string }): ExcelRow {
	const merged: ExcelRow = {
		kind: "未完事项",
		primary: "工作",
		secondary: "甲公司",
		caseId: "c1",
		caseName: "甲公司年审",
		short: "",
		work: p.recordId,
		abbrOnly: false,
		target: null,
		rhythm: "每周一",
		rhythmHint: null,
		due: null,
		status: "未开始",
		note: "",
		owners: ["负责人甲"],
		helpers: [],
		ownerIds: [],
		helperIds: [],
		colorKey: "",
		cancelled: false,
		faded: false,
		revision: 1,
		cells: {} as Record<ExcelCol, string>,
		...p,
	};
	if (p.cells === undefined) {
		const cells: Record<ExcelCol, string> = {} as Record<ExcelCol, string>;
		for (const col of EXCEL_COLS) {
			cells[col] = cellText(merged, col);
		}
		merged.cells = cells;
	}
	return merged;
}

export function excelResult(
	rows: ExcelRow[],
	p: { total?: number; botsHidden?: number; options?: Options; revision?: number } = {},
): ExcelResult {
	const facets = {} as Record<ExcelCol, { value: string; count: number }[]>;
	for (const col of EXCEL_COLS) {
		const order: string[] = [];
		const counts = new Map<string, number>();
		for (const row of rows) {
			const value = row.cells[col];
			if (!counts.has(value)) {
				order.push(value);
				counts.set(value, 0);
			}
			counts.set(value, (counts.get(value) ?? 0) + 1);
		}
		facets[col] = order.map((value) => ({ value, count: counts.get(value) ?? 0 }));
	}
	return {
		view: "excel",
		rows,
		counts: {
			total: p.total ?? rows.length,
			visible: rows.length,
			botsHidden: p.botsHidden ?? 0,
		},
		facets,
		options: p.options ?? emptyOptions(),
		revision: p.revision ?? 1,
	};
}

export function createExcelStore(
	o: {
		query?: (spec: ExcelSpec) => ExcelResult;
		applyOp?: (op: Op) => Promise<ApplyResult>;
		writable?: boolean;
	} = {},
): { store: Store; emit(): void; specs: ExcelSpec[] } {
	const source: SourceState = {
		kind: o.writable === false ? "official-ro" : "sandbox",
		root: "",
		writable: o.writable !== false,
		sandboxExists: true,
	};
	const bag = createFakeStoreBag({
		source,
		...(o.applyOp ? { applyOp: o.applyOp } : {}),
	});
	const specs: ExcelSpec[] = [];
	const query = ((s: QuerySpec): QueryResult => {
		if (s.view === "excel") {
			specs.push(s);
			const handler = o.query ?? (() => excelResult([]));
			return handler(s);
		}
		return bag.store.query(s);
	}) as Store["query"];
	const store: Store = { ...bag.store, query };
	return { store, emit: bag.emit, specs };
}
