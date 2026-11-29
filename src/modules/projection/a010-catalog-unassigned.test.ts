/** 0.1.0：空二级事项计入一级，并出现只读「未分二级」子行。只用占位名。 */
import { describe, expect, it } from "vitest";
import type { CatalogResult } from "../store/contract";
import { UNASSIGNED_SECONDARY_NAME } from "../store/contract";
import { editRecords, projSnap, query } from "../../../tests/a002/helpers";
import { ROOT, bcFiles, MINE, NOW_ISO } from "../../../tests/fixtures/bc";
import { createMemoryStore } from "../store/testing";

function withEmptyWork(f: Record<string, string>): void {
  editRecords(f, ROOT, {}, [
    {
      record_id: "recU1", 标题: "占位-空二级开", 负责人: ["成员甲"], 协助人: [], 状态: ["进行中"],
      一级标签: ["工作"], 二级标签: [], 事项编号: "U-W-00006", 层级: ["事项"], 父事项: [],
      计划完成时间: null, 事项目标完成时间: null, 完成时间: null, 创建时间: "2026-01-01T09:00:00.000+08:00",
      任务属性: ["临时追加事项"], 跟进节奏: null, 备注: "", 旧状态: "正常开展中", urgent: false, archived: false,
    },
    {
      record_id: "recU2", 标题: "占位-空二级完", 负责人: ["成员甲"], 协助人: [], 状态: ["完成"],
      一级标签: ["工作"], 二级标签: [], 事项编号: "U-W-00007", 层级: ["事项"], 父事项: [],
      计划完成时间: null, 事项目标完成时间: null, 完成时间: "2026-01-03T09:00:00.000+08:00",
      创建时间: "2026-01-01T09:00:00.000+08:00", 任务属性: ["临时追加事项"], 跟进节奏: null, 备注: "", 旧状态: "完结",
      urgent: false, archived: false,
    },
  ]);
}

const cat = () => query(projSnap(withEmptyWork), { view: "catalog" }) as CatalogResult;

describe("a010 目录未分二级", () => {
  it("空二级事项计入一级，并出现只读「未分二级」子行", () => {
    const r = cat();
    const primary = r.rows.find((x) => x.id === "p:工作");
    const unassigned = r.rows.find((x) => x.id === "s:工作/");
    expect(primary?.counts).toEqual({ open: 7, done: 4, cancelled: 1 });
    expect(unassigned).toMatchObject({
      name: "",
      parentId: "p:工作",
      level: 1,
      kind: "secondary",
      writable: false,
      deletable: false,
      unassigned: true,
      counts: { open: 1, done: 1, cancelled: 0 },
    });
    expect(r.rows.some((x) => x.id === "s:工作/未分二级")).toBe(false);
    expect(r.options.secondaries).not.toContain(UNASSIGNED_SECONDARY_NAME);
    const registered = r.rows.find((x) => x.id === "s:工作/乙公司");
    expect(registered?.unassigned).toBeUndefined();
    expect(registered?.writable).toBe(true);
  });

  it("该一级没有空二级事项时不出现未分二级行", () => {
    const r = query(projSnap(), { view: "catalog" }) as CatalogResult;
    expect(r.rows.find((x) => x.id === "s:工作/")).toBeUndefined();
    expect(r.rows.find((x) => x.unassigned === true)).toBeUndefined();
    expect(r.rows.find((x) => x.id === "p:工作")?.counts).toEqual({ open: 6, done: 3, cancelled: 1 });
  });

  it("可写数据源下未分二级仍不可写、且不写入目录文件", async () => {
    const files: Record<string, string> = { ...bcFiles(), ".obsidian/community-plugins.json": "[]" };
    editRecords(files, ROOT, {}, [
      {
        record_id: "recU1", 标题: "占位-空二级开", 负责人: ["成员甲"], 协助人: [], 状态: ["进行中"],
        一级标签: ["工作"], 二级标签: [], 事项编号: "U-W-00006", 层级: ["事项"], 父事项: [],
        计划完成时间: null, 事项目标完成时间: null, 完成时间: null, 创建时间: "2026-01-01T09:00:00.000+08:00",
        任务属性: ["临时追加事项"], 跟进节奏: null, 备注: "", 旧状态: "正常开展中", urgent: false, archived: false,
      },
    ]);
    const catsBefore = files[`${ROOT}/categories.json`];
    const { store, files: port } = await createMemoryStore(files, {
      source: "official-rw",
      vaultName: "Project vault",
      deviceId: "dev-test",
      displayTimeZone: "America/Sao_Paulo",
      nowIso: NOW_ISO,
      mine: [...MINE],
    });
    expect((await store.claimWriter()).ok).toBe(true);
    const r = store.query({ view: "catalog" }) as CatalogResult;
    const unassigned = r.rows.find((x) => x.unassigned === true);
    expect(unassigned).toMatchObject({ id: "s:工作/", writable: false, deletable: false, name: "", unassigned: true });
    expect(r.rows.find((x) => x.id === "s:工作/乙公司")?.writable).toBe(true);
    expect(await port.read(`${ROOT}/categories.json`)).toBe(catsBefore);
  });
});
