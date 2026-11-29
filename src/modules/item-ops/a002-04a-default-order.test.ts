// a-002-04a 默认视图组序：无 case-order 文件时 = 0.0.1 buildGroups 首次出现顺序（跳过未挂组）；有文件时 mergeCaseOrder 把 ids 放前面、其余保持相对序。计算 0.0.1 序须忽略 case-order.json。
import { describe, expect, it } from "vitest";
import { defaultViewCaseIds, mergeCaseOrder } from "./impl/order";
import { editRecords, projSnap } from "../../../tests/a002/helpers";
import { IDS, ROOT } from "../../../tests/fixtures/bc";

const C1 = IDS.C1, C2 = IDS.C2, C3 = IDS.C3;
const VIEW = [C1, C2, C3];

describe("a-002-04a defaultViewCaseIds / mergeCaseOrder", () => {
  it("夹具有 case-order.json（ids [C2,C1,C3]）仍返回 0.0.1 默认视图序 [C1,C2,C3]（忽略文件，跳过未挂组）", () => {
    expect(defaultViewCaseIds(projSnap())).toEqual(VIEW);
  });
  it("缺 case-order.json 同样是 [C1,C2,C3]", () => {
    expect(defaultViewCaseIds(projSnap((f) => { delete f[`${ROOT}/case-order.json`]; }))).toEqual(VIEW);
  });
  it("I4 改到最早到期且文件改成 [C3,C1,C2] → [C2,C1,C3]（不是表序，也不是文件序）", () => {
    expect(defaultViewCaseIds(projSnap((f) => {
      f[`${ROOT}/case-order.json`] = JSON.stringify({ schema: "bigcase-case-order/v1", seq: 2, ids: [C3, C1, C2] });
      editRecords(f, ROOT, { recI4: { 计划完成时间: "2026-01-01T09:00:00.000+08:00" } });
    }))).toEqual([C2, C1, C3]);
  });
  it("mergeCaseOrder 无文件：defaultViewIds 在前，rest 未出现的按相对序追加", () => {
    expect(mergeCaseOrder(null, [C2, C1, C3], [C1, C2, C3, "C9"])).toEqual([C2, C1, C3, "C9"]);
  });
  it("mergeCaseOrder 有文件：fileIds 在前，其余保持 default+rest 相对序", () => {
    expect(mergeCaseOrder([C3], VIEW, [C1, C2, C3, "C9"])).toEqual([C3, C1, C2, "C9"]);
  });
  it("mergeCaseOrder 已不存在的 id 保留不删", () => {
    expect(mergeCaseOrder(["Cx", C2], VIEW)).toEqual(["Cx", C2, C1, C3]);
  });
  it("不改入参", () => {
    const fileIds = [C3];
    const defaultViewIds = [C1, C2, C3];
    const restIds = [C1, C2, C3, "C9"];
    mergeCaseOrder(fileIds, defaultViewIds, restIds);
    expect(fileIds).toEqual([C3]);
    expect(defaultViewIds).toEqual([C1, C2, C3]);
    expect(restIds).toEqual([C1, C2, C3, "C9"]);
  });
});
