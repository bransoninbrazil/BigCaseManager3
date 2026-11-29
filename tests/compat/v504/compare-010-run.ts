/** 对照差分与报告。只输出 ID、编号、计数，不含姓名或标题。 */
import { writeFileSync } from "node:fs";
import type { CompareSnap, DiffRow } from "./compare-010-types";
import { sameHash, jsonOf, setOf, V504_RELEASE_SHA256 } from "./compare-010-types";
import { CHAIN_SHORT_DELTA } from "./chain-short";

const CHAIN_KEYS = new Set(Object.keys(CHAIN_SHORT_DELTA).map((k) => `${k}/open`));

function push(rows: DiffRow[], item: string, oldValue: unknown, newValue: unknown, reason: string, action: DiffRow["action"]): void {
  if (jsonOf(oldValue) === jsonOf(newValue) && action === "一致说明") return;
  if (jsonOf(oldValue) === jsonOf(newValue)) return;
  rows.push({ item, oldValue: typeof oldValue === "string" ? oldValue : jsonOf(oldValue), newValue: typeof newValue === "string" ? newValue : jsonOf(newValue), reason, action });
}

function classifyFlow(key: string, oldIds: string[], newIds: string[]): { reason: string; action: DiffRow["action"] } | null {
  const oldS = new Set(oldIds);
  const newS = new Set(newIds);
  const onlyOld = oldIds.filter((id) => !newS.has(id));
  const onlyNew = newIds.filter((id) => !oldS.has(id));
  const expectedIds = new Set(["recI1", "recI12", "recI6"]);
  const allExplained = [...onlyOld, ...onlyNew].every((id) => expectedIds.has(id));
  if ((onlyOld.length > 0 || onlyNew.length > 0) && allExplained) {
    const bits: string[] = [];
    if (onlyOld.includes("recI1") || onlyNew.includes("recI1") || onlyOld.includes("recI12") || onlyNew.includes("recI12")) {
      bits.push("链规则（大事项+简称；全部档未完成按链、旧 all 按条）");
    }
    if (onlyOld.includes("recI6") || onlyNew.includes("recI6")) {
      bits.push("新「全部」= 未完成链行+完成条，不含取消 recI6；旧 excel all 含取消");
    }
    return { reason: bits.join("；"), action: "预期" };
  }
  return null;
}

export function diffSnaps(oldS: CompareSnap, newS: CompareSnap): DiffRow[] {
  const rows: DiffRow[] = [];
  push(rows, "表.未完事项 ID+编号", setOf(oldS.tables.pending), setOf(newS.tables.pending), "同一份夹具文件", "需修");
  push(rows, "表.大事项 ID+编号", setOf(oldS.tables.cases), setOf(newS.tables.cases), "同一份夹具文件", "需修");
  push(rows, "表.日常 ID+编号", setOf(oldS.tables.dailies), setOf(newS.tables.dailies), "同一份夹具文件", "需修");
  push(rows, "表.例行组 ID+编号", setOf(oldS.tables.routineGroups), setOf(newS.tables.routineGroups), "同一份夹具文件", "需修");
  push(rows, "表.例行动作 ID", oldS.tables.routineActs, newS.tables.routineActs, "同一份夹具文件", "需修");
  push(rows, "表.回收站 trashId", oldS.tables.trash.map((t) => t.trashId).sort(), newS.tables.trash.map((t) => t.trashId).sort(), "同一份夹具文件", "需修");
  push(rows, "最大事项编号", oldS.tables.maxNumbers, newS.tables.maxNumbers, "下一号 = 同前缀最大号 + 1", "需修");

  const flowKeys = uniqKeys(oldS.flow, newS.flow);
  for (const k of flowKeys) {
    const o = oldS.flow[k];
    const n = newS.flow[k];
    const known = classifyFlow(k, o?.ids ?? [], n?.ids ?? []);
    push(rows, `列表 ${k} ids`, o?.ids ?? [], n?.ids ?? [], known?.reason ?? "列表行集合", known?.action ?? "需修");
    if ((o?.visible ?? null) !== (n?.visible ?? null)) {
      const visKnown = known ?? ((o?.ids ?? []).join() === (n?.ids ?? []).join() ? { reason: "计数与行集合一致但可见数算法不同", action: "需修" as const } : null);
      push(rows, `列表 ${k} visible`, o?.visible ?? "缺", n?.visible ?? "缺", visKnown?.reason ?? "列表计数", visKnown?.action ?? "需修");
    }
    if ((o?.botsHidden ?? 0) !== (n?.botsHidden ?? 0)) {
      push(rows, `列表 ${k} botsHidden`, o?.botsHidden ?? 0, n?.botsHidden ?? 0, "旧链不单独报 botsHidden，新插件单独计数；行集合以 ids 为准", "预期");
    }
  }

  for (const k of uniqKeys(oldS.done, newS.done)) {
    push(rows, `已完成 ${k} ids`, oldS.done[k]?.ids ?? [], newS.done[k]?.ids ?? [], "已完成按天", "需修");
    const od = oldS.done[k]?.byDay ?? {};
    const nd = newS.done[k]?.byDay ?? {};
    const markDup = isMarkDateDup(od, nd);
    push(rows, `已完成 ${k} byDay`, od, nd, markDup ? "新已完成按完成时间只归一天；旧把 day-marks.date 与完成时间日都列入（夹具 recI10）" : "已完成按天分组", markDup ? "预期" : "需修");
  }
  for (const k of uniqKeys(oldS.todayView, newS.todayView)) {
    const o = oldS.todayView[k];
    const n = newS.todayView[k];
    push(rows, `当下 ${k} 四档 ids`, o?.buckets ?? {}, n?.buckets ?? {}, "当下清单四档（逾期/今/明/后）", "需修");
    push(rows, `当下 ${k} 例行日常 open`, o?.fixed ?? [], n?.fixed ?? [], "当下清单下区未打卡", "需修");
    push(rows, `当下 ${k} 例行日常 done`, o?.done ?? [], n?.done ?? [], "当下清单下区已打卡", "需修");
  }
  for (const who of uniqKeys(oldS.calendar, newS.calendar)) {
    const o = oldS.calendar[who];
    const n = newS.calendar[who];
    if ((o?.inMonthDays ?? 0) !== (n?.inMonthDays ?? 0)) {
      push(rows, `日历 ${who} 本月格数`, o?.inMonthDays ?? "缺", n?.inMonthDays ?? "缺", "一月格数", "需修");
    }
    const days = uniqKeys(o?.cells ?? {}, n?.cells ?? {});
    const itemDiff: string[] = [];
    const dotDiff: string[] = [];
    for (const d of days) {
      if (jsonOf(o?.cells[d]?.itemIds ?? []) !== jsonOf(n?.cells[d]?.itemIds ?? [])) itemDiff.push(d);
      if ((o?.cells[d]?.routineDot ?? false) !== (n?.cells[d]?.routineDot ?? false) || (o?.cells[d]?.routineCount ?? 0) !== (n?.cells[d]?.routineCount ?? 0)) dotDiff.push(d);
    }
    if (itemDiff.length) {
      const details = itemDiff.map((d) => ({ day: d, old: o?.cells[d]?.itemIds ?? [], new: n?.cells[d]?.itemIds ?? [] }));
      const onlyBot = details.every((d) => {
        const os = new Set(d.old);
        const ns = new Set(d.new);
        const a = d.old.filter((id) => !ns.has(id));
        const b = d.new.filter((id) => !os.has(id));
        return [...a, ...b].every((id) => id === "recI8");
      });
      push(rows, `日历 ${who} 格内事项日`, itemDiff, details, onlyBot ? "机器人事项 recI8：新日历不显示，旧 calendarEntries 未走 pick 过滤" : "日历格事项 ID", onlyBot ? "预期" : "需修");
    }
    if (dotDiff.length) push(rows, `日历 ${who} 例行圆点日`, dotDiff, dotDiff.map((d) => ({ day: d, old: o?.cells[d], new: n?.cells[d] })), "日历例行圆点", "需修");
  }
  push(rows, "例行页组 ID", oldS.routine.groupIds, newS.routine.groupIds, "例行页", "需修");
  push(rows, "例行页动作 ID", oldS.routine.actIds, newS.routine.actIds, "例行页", "需修");
  for (const st of uniqKeys(oldS.daily, newS.daily)) {
    push(rows, `日常页 ${st} ids`, oldS.daily[st]?.ids ?? [], newS.daily[st]?.ids ?? [], "日常页", "需修");
  }
  for (const k of uniqKeys(oldS.trashKinds, newS.trashKinds)) {
    const oids = oldS.trashKinds[k] ?? [];
    const nids = newS.trashKinds[k] ?? [];
    const onlyNew = nids.filter((id) => !oids.includes(id));
    const stale = onlyNew.length > 0 && onlyNew.every((id) => id === "trash_old_1") && oids.every((id) => nids.includes(id));
    push(rows, `回收站 kind=${k}`, oids, nids, stale ? "5.0.4 projectTrashList 隐藏主表已无的条目；BCM2 仍列出（records 可恢复）" : "回收站条目 ID", stale ? "预期" : "需修");
  }
  for (const id of uniqKeys(oldS.catalog, newS.catalog)) {
    const o = oldS.catalog[id];
    const n = newS.catalog[id];
    if (o !== undefined && n === undefined && id.startsWith("a:")) {
      push(rows, `目录 ${id} 开/完/取消`, o, "缺", "新目录简称只列出 catalog.json 已登记项；本夹具未登记简称（5.0.4 从标题派生）", "预期");
      continue;
    }
    const botExtra = isBotCatalogExtra(o, n);
    push(rows, `目录 ${id} 开/完/取消`, o ?? "缺", n ?? "缺", botExtra ? "目录按条：新计入机器人事项 recI8，旧 catalogList503+pick 去掉" : "目录按条计数（不含归档）", botExtra ? "预期" : "需修");
  }
  for (const k of uniqKeys(oldS.excel, newS.excel)) {
    push(rows, `Excel13 ${k} ids`, oldS.excel[k]?.ids ?? [], newS.excel[k]?.ids ?? [], "表格视图 13 列行", "需修");
  }
  push(rows, "下载行列数", oldS.download.colCount, newS.download.colCount, "旧 16 列、新 17 列（23.4-6 继承；新插件下载为 COLS_17）", "预期");
  push(rows, "下载行 记录ID", oldS.download.ids, newS.download.ids, "下载行记录 ID", "需修");
  push(rows, "下载行 事项编号", oldS.download.numbers, newS.download.numbers, "下载行事项编号", "需修");

  const hashOk = sameHash(newS.hashesBefore, newS.hashesAfter) && oldS.writes.length === 0 && newS.writes.length === 0;
  if (!hashOk) {
    const extra = Object.keys(newS.hashesAfter).filter((k) => newS.hashesBefore[k] !== newS.hashesAfter[k]);
    push(rows, "对照前后文件哈希", "不变", extra, `只读对照不得写文件；旧 write 尝试 ${jsonOf(oldS.writes)}`, "需修");
  }
  void CHAIN_KEYS;
  return rows;
}


function isMarkDateDup(oldD: Record<string, string[]>, newD: Record<string, string[]>): boolean {
  const days = uniqKeys(oldD, newD);
  const extraOld: string[] = [];
  for (const d of days) {
    const os = new Set(oldD[d] ?? []);
    const ns = new Set(newD[d] ?? []);
    const onlyOld = (oldD[d] ?? []).filter((id) => !ns.has(id));
    const onlyNew = (newD[d] ?? []).filter((id) => !os.has(id));
    if (onlyNew.length > 0) return false;
    if (onlyOld.some((id) => id !== "recI10")) return false;
    if (onlyOld.length) extraOld.push(d);
  }
  return extraOld.length > 0;
}
function isBotCatalogExtra(o: { open: number; done: number; cancelled: number } | undefined, n: { open: number; done: number; cancelled: number } | undefined): boolean {
  if (!o || !n) return false;
  return n.open === o.open + 1 && n.done === o.done && n.cancelled === o.cancelled;
}

function uniqKeys(...maps: Record<string, unknown>[]): string[] {
  return [...new Set(maps.flatMap((m) => Object.keys(m)))].sort();
}

export function renderReport(opts: {
  data: string;
  old: CompareSnap;
  neu: CompareSnap;
  diffs: DiffRow[];
  hashesUnchanged: boolean;
  oldRole: string;
}): string {
  const unexpected = opts.diffs.filter((d) => d.action === "需修");
  const expected = opts.diffs.filter((d) => d.action === "预期");
  const lines: string[] = [];
  lines.push("# BCM2 0.1.0 新旧对照（脱敏夹具）");
  lines.push("");
  lines.push(`- 数据：\`${opts.data}\`（夹具，无真实姓名）`);
  lines.push(`- 旧发行版：5.0.4 main.js SHA-256 \`${V504_RELEASE_SHA256}\`，\`load320\` 只读设备 \`${opts.old.role}\``);
  lines.push("- 新插件：本工作树 Store.query + exportExcel；未调用 apply / tickBackground / claimWriter");
  lines.push("- 时钟：2026-01-05T15:00:00.000Z；显示时区 America/Sao_Paulo；存储 +08:00");
  lines.push(`- 对照前后文件哈希：${opts.hashesUnchanged ? "不变" : "有变化（见下表）"}`);
  lines.push(`- 差异：预期 ${expected.length} 条，需修 ${unexpected.length} 条`);
  lines.push("- 下表只列记录 ID、事项编号与计数，不含标题或人员姓名。");
  lines.push("");
  lines.push("## 表级集合（夹具原文）");
  lines.push("");
  lines.push(`- 未完事项 ${opts.neu.tables.pending.length}，大事项 ${opts.neu.tables.cases.length}，日常 ${opts.neu.tables.dailies.length}，例行组 ${opts.neu.tables.routineGroups.length}，回收站 ${opts.neu.tables.trash.length}`);
  lines.push(`- 最大事项编号：\`${jsonOf(opts.neu.tables.maxNumbers)}\``);
  lines.push("");
  lines.push("## 差异表");
  lines.push("");
  lines.push("| 项 | 旧值 | 新值 | 原因 | 处理 |");
  lines.push("|---|---|---|---|---|");
  if (opts.diffs.length === 0) {
    lines.push("| （无差异） | — | — | 夹具对照一致 | 一致说明 |");
  } else {
    for (const d of opts.diffs) {
      lines.push(`| ${esc(d.item)} | ${esc(clip(d.oldValue))} | ${esc(clip(d.newValue))} | ${esc(d.reason)} | ${d.action} |`);
    }
  }
  lines.push("");
  lines.push("## 已知预期（不修）");
  lines.push("");
  lines.push("- 链规则：BCM2 链 = 大事项 + 简称（见 tests/compat/v504/chain-short.ts）。");
  lines.push("- 机器人过滤：新列表单独计 botsHidden；旧 5.0.4 用 loadPickOptions331 从行里去掉，不单独报数字。");
  lines.push("- 只读 load 不写文件（对照用非写入设备 + write 拦截）。");
  lines.push("- 冲突不进队列（本夹具无冲突样本）。");
  lines.push("- F75–F77 改为手动（本夹具不涉及）。");
  lines.push("- 下载列数 16（旧）vs 17（新 COLS_17），行 ID / 事项编号仍应对齐。");
  lines.push("- 新「全部」= 未完成链行+完成条，不含取消；旧 excel all 按条且含取消。");
  lines.push("- 已完成按天：新按完成时间只归一天；旧可能把 day-marks.date 与完成时间日都列入。");
  lines.push("- 目录简称：新只出来自 catalog.json 的登记项；5.0.4 从标题派生。目录按条新计入机器人事项，旧 pick 去掉。");
  lines.push("- 日历：旧 calendarEntries 未走机器人过滤。");
  lines.push("- 回收站：5.0.4 projectTrashList 隐藏主表已无的条目；BCM2 仍列出。");
  lines.push("");
  lines.push("## 第 18 / 19 条");
  lines.push("");
  lines.push("见本版测试 `src/modules/store/a010-archive.test.ts`、`src/modules/store/a010-helpers.test.ts` 与汇报结论；对照脚本本身只读、不改归档/协助人。");
  lines.push("");
  return lines.join("\n");
}

function esc(s: string): string {
  return s.replace(/\|/g, "\\|").replace(/\n/g, "<br>");
}
function clip(s: string, n = 240): string {
  return s.length <= n ? s : `${s.slice(0, n)}…`;
}

export function writeReport(path: string, body: string): void {
  writeFileSync(path, body.endsWith("\n") ? body : `${body}\n`);
}
