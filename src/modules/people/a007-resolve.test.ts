import { describe, expect, it } from "vitest";
import { createPeople, isNonPersonName } from "./contract";

const peopleJson = JSON.stringify({
  people: [
    { id: "p_jia", name: "负责人甲", aliases: ["甲"], active: true },
    { id: "p_yi", name: "负责人乙", aliases: [], active: true },
  ],
});
const seed = JSON.stringify({ bots: [{ botId: "cli_placeholder_1", name: "机器人甲" }] });
const local = JSON.stringify({
  schema: "bigcase-people-local/v1",
  people: [{ person_id: "pending:1", name: "路人丙", aliases: ["丙"], status: "active", log_ids: [] }],
  groups: [],
  removed: [],
});
const identity = JSON.stringify({
  people: [{ name: "负责人甲", feishu_label: "甲飞书", feishu_id: "fs_placeholder_1", aliases: ["甲"] }],
});

describe("a007 人员一套解析", () => {
  it("people.json + local + bots-seed 内存合并，身份只提供飞书名/是否有 id", () => {
    const api = createPeople(peopleJson, seed, local, identity);
    expect(api.missing).toBe(false);
    const names = api.read().map((p) => p.name).sort();
    expect(names).toEqual(["负责人乙", "负责人甲", "机器人甲", "路人丙"].sort());
    const jia = api.read().find((p) => p.name === "负责人甲")!;
    expect(jia.hasFeishuId).toBe(true);
    expect(jia.displayName).toBe("甲飞书");
    expect(JSON.stringify(jia)).not.toMatch(/fs_placeholder_1/);
    expect(api.resolve("甲").display).toBe("甲飞书");
    expect(api.resolve("机器人甲").kind).toBe("bot");
    expect(api.resolve("路人丙").kind).toBe("person");
    expect(api.resolve("pending:1").kind).toBe("person");
  });

  it("非人名与缺失", () => {
    expect(isNonPersonName("示例财务")).toBe(true);
    expect(isNonPersonName("负责人甲")).toBe(false);
    const api = createPeople(null, seed);
    expect(api.missing).toBe(true);
    expect(api.resolve("示例财务").kind).toBe("non_person");
    expect(api.resolve("无名氏").kind).toBe("unresolved");
  });
});
