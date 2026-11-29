/**
 * 按新链规则（A）：golden.json 是 5.0.4 原样输出（链 = 大事项 + 完整标题），不改。
 * BCM2 链 = 大事项 + 简称（审合 11-15 19:55，DECISIONS D6），未完档每链取最新的未完成行（D7，A 默认，待 GBot 确认）。
 * 这里只列与 5.0.4 不同的地方，测试用 golden + 本表 得到 BCM2 期望；说明见 /workspace/bcm2/a-out/a-001-07-diff-vs-504.md。
 */
export interface GoldenRow { recordId: string; primary: string; secondary: string; caseId: string | null }
export interface GoldenSpec { spec: { who: string; primary: string | null; priority: boolean }; ids: string[]; count: number; groups: GoldenRow[] }
interface Delta { remove: readonly string[]; add: readonly { at: number; row: GoldenRow }[]; why: string }

const keyOf = (s: GoldenSpec["spec"]) => `${s.who}/${s.primary ?? "全部"}/${s.priority ? "重点" : "-"}`;

export const CHAIN_SHORT_DELTA: Readonly<Record<string, Delta>> = {
  "all/全部/-": {
    remove: ["recI1"],
    add: [],
    why: "recI1「税务-整理票据」与 recI2「税务-报税」同属 recC1|税务 一条链；两条创建时间相同，取表中靠后的 recI2",
  },
  "mine/全部/-": {
    remove: [],
    add: [{ at: 3, row: { recordId: "recI12", primary: "个人", secondary: "家务", caseId: "recC3" } }],
    why: "「我的」先筛人：recC3|家 链里我的只有 recI12（进行中）与 recI13（完成）；按 D7 取最新未完成 → recI12 出现（5.0.4 因同名链最新 recI13 已完成而整条隐藏）",
  },
};

export function expectedUnderChainShort(g: GoldenSpec): { ids: string[]; count: number; groups: GoldenRow[] } {
  const d = CHAIN_SHORT_DELTA[keyOf(g.spec)];
  if (d === undefined) return { ids: [...g.ids], count: g.count, groups: [...g.groups] };
  const groups = g.groups.filter((x) => !d.remove.includes(x.recordId));
  for (const { at, row } of d.add) groups.splice(at, 0, row);
  return { ids: groups.map((x) => x.recordId), count: groups.length, groups };
}
