import type { ExcelCol } from "./excel-port";
import type { CellNav } from "./ExcelTextCell";

export interface CellPos {
	rowId: string;
	col: ExcelCol;
}

export function navTarget(
	rowIds: readonly string[],
	cols: readonly ExcelCol[],
	at: CellPos,
	dir: CellNav,
): CellPos | null {
	const rowIndex = rowIds.indexOf(at.rowId);
	const colIndex = cols.indexOf(at.col);
	if (rowIndex < 0 || colIndex < 0) {
		return null;
	}

	if (dir === "next") {
		if (colIndex < cols.length - 1) {
			const nextCol = cols[colIndex + 1];
			if (nextCol === undefined) {
				return null;
			}
			return { rowId: at.rowId, col: nextCol };
		}
		if (rowIndex < rowIds.length - 1) {
			const nextRow = rowIds[rowIndex + 1];
			const firstCol = cols[0];
			if (nextRow === undefined || firstCol === undefined) {
				return null;
			}
			return { rowId: nextRow, col: firstCol };
		}
		return null;
	}

	if (dir === "prev") {
		if (colIndex > 0) {
			const prevCol = cols[colIndex - 1];
			if (prevCol === undefined) {
				return null;
			}
			return { rowId: at.rowId, col: prevCol };
		}
		if (rowIndex > 0) {
			const prevRow = rowIds[rowIndex - 1];
			const lastCol = cols[cols.length - 1];
			if (prevRow === undefined || lastCol === undefined) {
				return null;
			}
			return { rowId: prevRow, col: lastCol };
		}
		return null;
	}

	if (rowIndex < rowIds.length - 1) {
		const nextRow = rowIds[rowIndex + 1];
		if (nextRow === undefined) {
			return null;
		}
		return { rowId: nextRow, col: at.col };
	}
	return null;
}
