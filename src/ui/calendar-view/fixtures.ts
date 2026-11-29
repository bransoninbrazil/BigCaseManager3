// 本模块假数据：固定「今天」，测试不读系统时钟
export const FIXED_TODAY = "2026-11-16";
/** 2026-11：1 号周日、30 号周一 → 5 行。 */
export const MONTH_5 = { year: 2026, month: 11, first: "2026-11-01", last: "2026-12-05", rows: 5 } as const;
/** 2026-08：1 号周六、31 号周一 → 6 行。 */
export const MONTH_6 = { year: 2026, month: 8, first: "2026-07-26", last: "2026-09-05", rows: 6 } as const;
/** 2026-02：1 号周日、28 号周六 → 4 行。 */
export const MONTH_4 = { year: 2026, month: 2, first: "2026-02-01", last: "2026-02-28", rows: 4 } as const;
