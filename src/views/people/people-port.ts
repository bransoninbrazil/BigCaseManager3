import type { PeopleGroupRow, PeoplePageResult, PeopleRow } from "../../modules/store/contract";

/** 0.0.7 人员页端口：形状直接取自 A 的 data-api-007 §5（PeoplePageResult）。 */
export type PersonVM = PeopleRow;
export type GroupVM = PeopleGroupRow;
export type PeopleVM = Omit<PeoplePageResult, "view">;

/** 写入结果：失败带 field（name/owners/helpers，如 not_a_person）；删除成功带 undo（trash.restore）。 */
export type PeopleWrite =
  | { ok: true; createdId?: string; undo?: () => Promise<PeopleWrite> }
  | { ok: false; message: string; field: string | null };

export interface PersonPatch { name?: string; aliases?: readonly string[]; inactive?: boolean }
export interface GroupPatch { name?: string; memberIds?: readonly string[]; active?: boolean }

export interface PeoplePort {
  /** 打开人员页时调一次：people.scanDiff（写未识别差异日志）。load 本身只读。 */
  open(): Promise<PeopleWrite>;
  load(): PeopleVM;
  subscribe(listener: () => void): () => void;
  create(name: string, aliases: readonly string[]): Promise<PeopleWrite>;
  update(personId: string, patch: PersonPatch): Promise<PeopleWrite>;
  remove(personId: string): Promise<PeopleWrite>;
  createGroup(name: string, memberIds: readonly string[]): Promise<PeopleWrite>;
  updateGroup(groupId: string, patch: GroupPatch): Promise<PeopleWrite>;
  removeGroup(groupId: string): Promise<PeopleWrite>;
}
