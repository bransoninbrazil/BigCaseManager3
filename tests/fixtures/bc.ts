/**
 * 验收夹具：一份「BC/ 目录」的假数据（假名、固定日期 2026-01-05、3.2.0 之后的磁盘格式）。
 * 同一份夹具也用来在 5.0.4（v5.0.4 = 6ad49fb）上生成 golden-v504.json（见 tests/compat/v504/README.md）。
 */
export const ROOT = "99-System/bigcase";
/** 沙盒数据副本根（= ROOTS.sandbox 去尾斜杠）；SANDBOX_HOME 为沙盒根（_sw/_trash 所在）。审合 19:17 分层。 */
export const SANDBOX_HOME = "99-System/bigcase-bcm2-sandbox";
export const SANDBOX = `${SANDBOX_HOME}/data`;
export const NOW_ISO = "2026-01-05T15:00:00.000Z"; // 圣保罗 01-05 12:00，上海 01-05 23:00
export const ME = "成员甲";
export const MINE = [ME, "甲简称"] as const;
export const BOT = "机器人甲";
export const IDS = { C1: "recC1", C2: "recC2", C3: "recC3" } as const;

const PEOPLE = [ME, "成员乙", "成员丙", BOT];
const f = (name: string, type: string, options?: string[]) => ({
  id: `fld_${name}`, name, type, multiple: type === "select" && /人$/.test(name) ? true : null,
  ...(options ? { options: options.map((n) => ({ name: n })) } : {}),
});
const FIELDS = [
  f("标题", "text"), f("负责人", "select", PEOPLE), f("协助人", "select", PEOPLE),
  f("状态", "select", ["未开始", "进行中", "延期", "完成", "取消"]), f("一级标签", "select", ["工作", "个人"]),
  f("二级标签", "select", ["甲公司事项", "重点", "乙公司", "家务"]), f("事项编号", "text"),
  f("层级", "select", ["大事项", "事项"]), f("父事项", "link"), f("计划完成时间", "datetime"),
  f("事项目标完成时间", "datetime"), f("完成时间", "datetime"), f("创建时间", "datetime"),
  f("任务属性", "select", ["未完事项", "临时追加事项"]), f("跟进节奏", "text"), f("备注", "text"),
  f("旧状态", "text"), f("urgent", "checkbox"), f("archived", "checkbox"),
];
const at = (d: string, t = "09:00") => `${d}T${t}:00.000+08:00`;
type Rec = Record<string, unknown> & { record_id: string };
const rec = (id: string, o: Record<string, unknown>): Rec => ({
  record_id: id, 标题: "", 负责人: [ME], 协助人: [], 状态: ["进行中"], 一级标签: ["工作"], 二级标签: ["甲公司事项"],
  事项编号: "", 层级: ["事项"], 父事项: [{ id: IDS.C1 }], 计划完成时间: null, 事项目标完成时间: null, 完成时间: null,
  创建时间: at("2026-01-01"), 任务属性: ["未完事项"], 跟进节奏: null, 备注: "", 旧状态: "正常开展中", urgent: false, archived: false, ...o,
});
export const RECORDS: Rec[] = [
  rec(IDS.C1, { 标题: "年度税务", 事项编号: "U-W-00001", 层级: ["大事项"], 父事项: [] }),
  rec(IDS.C2, { 标题: "乙公司项目", 事项编号: "U-W-00002", 层级: ["大事项"], 父事项: [], 二级标签: ["重点"] }),
  rec(IDS.C3, { 标题: "家里整理", 事项编号: "U-P-00003", 层级: ["大事项"], 父事项: [], 一级标签: ["个人"], 二级标签: ["家务"], 负责人: ["成员乙"] }),
  // 链：I5（旧，完成）与 I1（新，进行中）同大事项同名 → 列表只出 I1
  // 按新链规则（A，D6）：recC1 下「税务-*」全部同链（I1/I2/I5/I6/I7/I8/I14），「全部」档只出 I2；与 5.0.4 差异见 tests/compat/v504/chain-short.ts
  rec("recI5", { 标题: "税务-整理票据", 事项编号: "U-W-00001-001", 状态: ["完成"], 完成时间: at("2026-01-02"), 创建时间: at("2025-12-20"), 旧状态: "完结" }),
  rec("recI1", { 标题: "税务-整理票据", 事项编号: "U-W-00001-002", 计划完成时间: at("2026-01-06"), 跟进节奏: "每周二" }),
  rec("recI2", { 标题: "税务-报税", 事项编号: "U-W-00001-003", 负责人: ["成员乙"], 状态: ["延期"], 计划完成时间: at("2026-01-04"), 旧状态: "延期未开始" }),
  rec("recI3", { 标题: "临时不挂", 事项编号: "U-W-00004", 父事项: [], 任务属性: ["临时追加事项"], 负责人: ["成员丙"], 协助人: [ME], 二级标签: ["乙公司"], 状态: ["未开始"], 旧状态: "未启动", 计划完成时间: at("2026-01-06", "07:00") }),
  // 规则 (a)：挂了大事项就跟大事项的一级/二级走（自身标签故意不同）
  rec("recI4", { 标题: "乙-周报", 事项编号: "U-W-00002-001", 父事项: [{ id: IDS.C2 }], 一级标签: ["个人"], 二级标签: ["家务"], 计划完成时间: at("2026-01-07") }),
  rec("recI6", { 标题: "税务-已取消", 事项编号: "U-W-00001-004", 状态: ["取消"], 旧状态: "取消" }),
  rec("recI7", { 标题: "税务-已删", 事项编号: "U-W-00001-005", 状态: ["取消"], 旧状态: "已删除/归档", archived: true }),
  rec("recI8", { 标题: "税务-机器人日报", 事项编号: "U-W-00001-006", 负责人: [BOT], 计划完成时间: at("2026-01-05") }),
  rec("recI9", { 标题: "家-打扫", 事项编号: "U-P-00003-001", 父事项: [{ id: IDS.C3 }], 一级标签: ["个人"], 二级标签: ["家务"], 负责人: ["成员乙"], 状态: ["未开始"], 旧状态: "未启动" }),
  rec("recI10", { 标题: "乙-已交付", 事项编号: "U-W-00002-002", 父事项: [{ id: IDS.C2 }], 二级标签: ["重点"], 状态: ["完成"], 完成时间: at("2026-01-03"), 旧状态: "完结" }),
  rec("recI11", { 标题: "无人认领", 事项编号: "U-W-00005", 父事项: [], 负责人: [], 二级标签: ["乙公司"], 状态: ["未开始"], 旧状态: "未启动" }),
  // 链整条隐藏：较新的一条是完成（5.0.4 口径）。按新链规则（A，D6/D7）：I9/I12/I13 同属 recC3|家，未完档取最新未完成 → 「全部」出 I9、「我的」出 I12
  rec("recI12", { 标题: "家-换季衣物", 事项编号: "U-P-00003-002", 父事项: [{ id: IDS.C3 }], 一级标签: ["个人"], 二级标签: ["家务"], 创建时间: at("2025-12-01") }),
  rec("recI13", { 标题: "家-换季衣物", 事项编号: "U-P-00003-003", 父事项: [{ id: IDS.C3 }], 一级标签: ["个人"], 二级标签: ["家务"], 状态: ["完成"], 完成时间: at("2026-01-04"), 创建时间: at("2026-01-02"), 旧状态: "完结" }),
  // 老记录：完成了但 day-marks 没有 prev、日志也没有 complete → 撤销要让用户选
  rec("recI14", { 标题: "税务-老记录", 事项编号: "U-W-00001-007", 状态: ["完成"], 完成时间: at("2025-11-01"), 旧状态: "完结", 创建时间: at("2025-10-01") }),
];

const tableHead = (name: string, fields: unknown[], records: unknown[]) => ({
  seq: 3, migrated_at: "2026-01-01T10:00-03:00", source: "feishu", table_name: name,
  exported_at: "2026-01-01 09:57 America/Sao_Paulo", feishu_records_count: records.length,
  exported_records_count: records.length, dropped_fields: [], redacted_value_fields: [], fields, records,
});

/** 整个 BC/ 目录（键是库内相对路径）。 */
export function bcFiles(root = ROOT): Record<string, string> {
  const T = `${root}/tables`;
  const j = (v: unknown) => JSON.stringify(v, null, 2);
  return {
    [`${T}/GBOT多维表格-未完事项管理清单.json`]: j(tableHead("GBOT多维表格-未完事项管理清单", FIELDS, RECORDS)),
    [`${T}/GBOT多维表格-下属日常工作清单-工程.json`]: j(tableHead("GBOT多维表格-下属日常工作清单-工程", [f("小事项", "text")], [])),
    [`${T}/GBOT多维表格-例行管理事项.json`]: j(tableHead("GBOT多维表格-例行管理事项", [f("事项", "text")], [])),
    [`${T}/GBOT多维表格-临时追加工作记录.json`]: j(tableHead("GBOT多维表格-临时追加工作记录", [f("临时追加工作", "text")], [])),
    [`${T}/GBOT多维表格-下属飞书身份映射-工程.json`]: j(tableHead("GBOT多维表格-下属飞书身份映射-工程", [f("显示名", "text")], [])),
    [`${T}/GBOT多维表格-日志记录-工程.json`]: j(tableHead("GBOT多维表格-日志记录-工程", [f("序号", "text")], [])),
    [`${root}/categories.json`]: j({ schema: "bigcase-categories/v1", seq: 1, updated_at: at("2026-01-01"),
      primaries: { 行程: [], 个人: ["家务"], 工作: ["甲公司事项", "重点", "乙公司"], 课程: [], 其他: [] } }),
    [`${root}/case-order.json`]: j({ schema: "bigcase-case-order/v1", seq: 1, ids: [IDS.C2, IDS.C1, IDS.C3] }),
    [`${root}/trash.json`]: j({ schema: "bigcase-trash/v1", seq: 1, entries: [{
      trashId: "trash_old_1", kind: "item", type: "未完事项", deletedAt: "2026-01-03T12:00:00.000Z", originalIndex: 3,
      caseId: IDS.C1, itemIds: ["recT1"], records: { recT1: rec("recT1", { 标题: "税务-旧删", 事项编号: "U-W-00001-008", 状态: ["取消"], 旧状态: "已删除/归档", archived: true }) },
    }] }),
    [`${root}/day-marks.json`]: j({ schema: "bigcase-day-marks/v1", seq: 1, marks: [
      { kind: "done", table: "pending", recordId: "recI10", actId: null, time: null, date: "2026-01-03", at: "2026-01-03T12:00:00.000Z", prev: { 状态: ["进行中"], 完成时间: null } },
    ] }),
    [`${root}/people.json`]: j({ version: 1, source: "fixture", synced_at: "2026-01-01T10:00:00-03:00", people: [
      { id: "p_001", name: ME, aliases: ["甲简称"], active: true }, { id: "p_002", name: "成员乙", aliases: [], active: true },
      { id: "p_003", name: "成员丙", aliases: [], active: true }, { id: "bot_1", name: BOT, aliases: [], active: true, kind: "bot", botId: "cli_bot_1" },
    ] }),
    [`${root}/plugin-status.json`]: j({ schema: "bigcase-plugin-status/v1", writer_device: "dev-old", plugin_version: "5.0.4",
      opened_at: "2026-01-05T10:00:00.000Z", heartbeat_at: "2026-01-05T14:59:00.000Z", orders_cursor: {}, pending_count: 0, last_error: null, gaps: {} }),
    [`${root}/tables-merge.json`]: j({ schema: "bigcase-tables-merge/v2", cutoff: "2026-01-01T00:00:00+08:00", merged: true, schema_320: true }),
    [`${root}/actions/2026-01-04.jsonl`]: `${JSON.stringify({ seq: 1, action_id: "act-old-1", ts: "2026-01-04T10:00:00+08:00",
      base_snapshot: { name: "tables", generated_at: "2026-01-04T02:00:00.000Z" }, table: "pending", record_id: "recI2",
      type: "set_status", before: { 状态: "进行中" }, after: { 状态: "延期" }, source: "plugin" })}\n`,
  };
}
