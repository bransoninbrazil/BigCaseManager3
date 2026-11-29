// a-006 item.create / item.update：abbrOnly、invalid_abbr、follow 锁定、previous、跟进频率不回写。
import { describe, expect, it } from "vitest";
import type { ItemInput, Op } from "../store/contract";
import { planWith } from "./a002-fixtures";
import { clock, codeOf, extrasOf, fieldOf, hasKey, recOf, textOf, world } from "../../../tests/a002/helpers";
import { BOT } from "../../../tests/fixtures/bc";

const plan = planWith(clock);

const baseInput = (o: Partial<ItemInput> = {}): ItemInput => ({
  kind: "未完事项",
  short: "甲事",
  work: "推进",
  caseId: "recC1",
  primary: "工作",
  secondary: "甲公司事项",
  owners: ["负责人甲"],
  helpers: [],
  due: "2026-01-10",
  target: "2026-01-20",
  rhythm: null,
  status: "未开始",
  note: "",
  urgent: false,
  ...o,
});

const create = (o: Partial<ItemInput> = {}): Op => ({ kind: "item.create", expectRevision: 0, input: baseInput(o) });
const update = (id: string, patch: Partial<ItemInput>): Op => ({ kind: "item.update", expectRevision: 0, ref: { recordId: id }, patch });

describe("a-006 excel 写入规则", () => {
  it("只填简称可以创建，标题不加连接符，侧车标 abbrOnly", async () => {
    const { snap } = await world();
    const r = plan(create({ short: "甲称", work: "" }), snap);
    expect(r.ok).toBe(true);
    if (!r.ok || r.batch === null) return;
    expect(recOf(r.batch, "recNew1")["标题"]).toBe("甲称");
    expect(hasKey(r.batch, "excelLocal")).toBe(true);
    const side = textOf(r.batch, "excelLocal") as { schema: string; abbrOnly: Record<string, true> };
    expect(side.schema).toBe("bigcase-excel-local/v1");
    expect(side.abbrOnly["recNew1"]).toBe(true);
  });

  it("abbrOnly 行补上具体工作后合并为 简称-工作 并清标记", async () => {
    const { snap } = await world((files) => {
      const p = Object.keys(files).find((k) => k.endsWith("excel-local.json"));
      const path = p ?? `${Object.keys(files)[0]!.split("/tables/")[0]}/excel-local.json`;
      // world() 的 files 键是沙盒路径；先建一条只填简称的事项再更新。
      void path;
    });
    const created = plan(create({ short: "甲称", work: "" }), snap);
    expect(created.ok && created.batch).toBeTruthy();
    // 直接在同一快照上更新原记录不够（侧车还没写回 snap）。用第二次 world 打补丁。
    const { snap: snap2 } = await world((files) => {
      const pendingKey = Object.keys(files).find((k) => k.includes("未完事项管理清单"))!;
      const doc = JSON.parse(files[pendingKey]!) as { records: Record<string, unknown>[] };
      doc.records.push({
        record_id: "recA1", 标题: "甲称", 负责人: ["负责人甲"], 协助人: [], 状态: ["未开始"],
        一级标签: ["工作"], 二级标签: ["甲公司事项"], 事项编号: "U-W-00001-009", 层级: ["事项"],
        父事项: [{ id: "recC1" }], 计划完成时间: "2026-01-10", 事项目标完成时间: null,
        创建时间: "2026-01-05T12:00:00.000+08:00", 任务属性: ["未完事项"], 跟进节奏: "每周一", 备注: "",
        archived: false, urgent: false,
      });
      files[pendingKey] = JSON.stringify(doc);
      const root = pendingKey.slice(0, pendingKey.indexOf("/tables/"));
      files[`${root}/excel-local.json`] = JSON.stringify({ schema: "bigcase-excel-local/v1", seq: 1, abbrOnly: { recA1: true } });
    });
    const r = plan(update("recA1", { work: "补具体" }), snap2);
    expect(r.ok).toBe(true);
    if (!r.ok || r.batch === null) return;
    expect(recOf(r.batch, "recA1")["标题"]).toBe("甲称-补具体");
    const side = textOf(r.batch, "excelLocal") as { abbrOnly: Record<string, true> };
    expect(side.abbrOnly["recA1"]).toBeUndefined();
  });

  it("无标记且无连接符的旧标题：只改 work 则整串替换，不拼接", async () => {
    const { snap } = await world((files) => {
      const pendingKey = Object.keys(files).find((k) => k.includes("未完事项管理清单"))!;
      const doc = JSON.parse(files[pendingKey]!) as { records: Record<string, unknown>[] };
      doc.records.push({
        record_id: "recOld", 标题: "历史上的整串", 负责人: ["负责人甲"], 协助人: [], 状态: ["进行中"],
        一级标签: ["工作"], 二级标签: ["甲公司事项"], 事项编号: "U-W-00001-010", 层级: ["事项"],
        父事项: [{ id: "recC1" }], 计划完成时间: "2026-01-10", 创建时间: "2026-01-01T09:00:00.000+08:00",
        任务属性: ["未完事项"], 跟进节奏: "每周一", 备注: "", archived: false, urgent: false,
      });
      files[pendingKey] = JSON.stringify(doc);
    });
    const r = plan(update("recOld", { work: "新的整串" }), snap);
    expect(r.ok).toBe(true);
    if (!r.ok || r.batch === null) return;
    expect(recOf(r.batch, "recOld")["标题"]).toBe("新的整串");
  });

  it("简称含连接符 → invalid_abbr；short/work 都空 → validation_failed", async () => {
    const { snap } = await world();
    expect(codeOf(plan(create({ short: "甲-称", work: "工作" }), snap))).toBe("invalid_abbr");
    expect(fieldOf(plan(create({ short: "甲-称", work: "工作" }), snap))).toBe("short");
    expect(codeOf(plan(create({ short: "甲称－X", work: "工作" }), snap))).toBe("invalid_abbr");
    expect(codeOf(plan(create({ short: "", work: "" }), snap))).toBe("validation_failed");
    expect(fieldOf(plan(create({ short: "", work: "" }), snap))).toBe("work");
  });

  it("挂了大事项后显式改一级/二级 → case_labels_locked 且不写入；改挂只动本行", async () => {
    const { snap } = await world();
    const locked = plan(update("recI1", { primary: "个人" }), snap);
    expect(codeOf(locked)).toBe("case_labels_locked");
    expect(fieldOf(locked)).toBe("primary");
    const moved = plan(update("recI1", { caseId: "recC3" }), snap);
    expect(moved.ok).toBe(true);
    if (!moved.ok || moved.batch === null) return;
    expect(recOf(moved.batch, "recI1")["一级标签"]).toEqual(["个人"]);
    expect(recOf(moved.batch, "recI1")["二级标签"]).toEqual(["家务"]);
    expect(recOf(moved.batch, "recI2")["一级标签"]).toEqual(["工作"]);
    expect(extrasOf(moved).notices).toEqual([{ code: "follow_case" }]);
  });

  it("item.update 成功带回 extras.previous.item，供撤销回写", async () => {
    const { snap } = await world();
    const r = plan(update("recI2", { note: "新备注" }), snap);
    expect(r.ok).toBe(true);
    const previous = extrasOf(r).previous as { due: string | null; item: { recordId: string; work: string; note: string } };
    expect(previous.item.recordId).toBe("recI2");
    expect(previous.item.work).toBe("报税");
    expect(previous.item.note).toBe("");
    expect(previous.due).toBe("2026-01-04T09:00:00.000+08:00");
  });

  it("写入不改「跟进频率」列", async () => {
    const { snap } = await world((files) => {
      const pendingKey = Object.keys(files).find((k) => k.includes("未完事项管理清单"))!;
      const doc = JSON.parse(files[pendingKey]!) as { records: Record<string, unknown>[] };
      const rec = doc.records.find((x) => x.record_id === "recI2")!;
      rec["跟进频率"] = "每旬一次";
      files[pendingKey] = JSON.stringify(doc);
    });
    const r = plan(update("recI2", { rhythm: "每周五", note: "动节奏" }), snap);
    expect(r.ok).toBe(true);
    if (!r.ok || r.batch === null) return;
    expect(recOf(r.batch, "recI2")["跟进节奏"]).toBe("每周五");
    expect(recOf(r.batch, "recI2")["跟进频率"]).toBe("每旬一次");
  });

  it("due/target 非法格式 → invalid_time；合法仅日期可写", async () => {
    const { snap } = await world();
    expect(codeOf(plan(create({ due: "明年三月", rhythm: null }), snap))).toBe("invalid_time");
    expect(fieldOf(plan(create({ due: "明年三月", rhythm: null }), snap))).toBe("due");
    expect(codeOf(plan(create({ target: "32:00", due: "2026-01-10" }), snap))).toBe("invalid_time");
    expect(fieldOf(plan(create({ target: "32:00", due: "2026-01-10" }), snap))).toBe("target");
    const ok = plan(create({ kind: "临时追加", caseId: null, secondary: "乙公司", due: "2026-01-12", target: "2026-01-30", rhythm: null }), snap);
    expect(ok.ok).toBe(true);
    if (!ok.ok || ok.batch === null) return;
    expect(recOf(ok.batch, "recNew1")["计划完成时间"]).toBe("2026-01-12");
    expect(recOf(ok.batch, "recNew1")["任务属性"]).toEqual(["临时追加事项"]);
  });

  it("负责人改成只剩机器人：仍写入并 notices row_will_leave", async () => {
    const { snap } = await world();
    const r = plan(update("recI3", { owners: [BOT] }), snap);
    // recI11 可能缺节奏和 due，先给 rhythm
    expect(r.ok).toBe(true);
    if (!r.ok || r.batch === null) return;
    expect(recOf(r.batch, "recI3")["负责人"]).toEqual([BOT]);
    expect(extrasOf(r).notices).toEqual([{ code: "row_will_leave" }]);
  });
});
