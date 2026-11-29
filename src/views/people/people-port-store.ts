import type { ApplyResult, Op, Store } from "../../modules/store/contract";
import type { ErrorTextCode } from "../shared/services";
import type { GroupPatch, PeoplePort, PeopleVM, PeopleWrite, PersonPatch } from "./people-port";

type OmitRev<T> = T extends unknown ? Omit<T, "expectRevision"> : never;
type OpInput = OmitRev<Op>;

export function createStorePeoplePort(store: Store, errorText: (e: { code: ErrorTextCode }) => string): PeoplePort {
  let revision = 0;

  const run = (op: OpInput): Promise<ApplyResult> => store.apply({ ...op, expectRevision: revision } as Op);

  const toWrite = (res: ApplyResult, undo?: () => Promise<PeopleWrite>): PeopleWrite => {
    if (!res.ok) return { ok: false, message: errorText(res.error), field: res.error.field ?? null };
    const out: PeopleWrite = { ok: true };
    if (res.created?.recordId !== undefined) out.createdId = res.created.recordId;
    if (undo !== undefined) out.undo = undo;
    return out;
  };

  const load = (): PeopleVM => {
    const r = store.query({ view: "people" });
    revision = r.revision;
    const { view: _v, ...vm } = r;
    return vm;
  };

  const open = async (): Promise<PeopleWrite> => {
    load();
    return toWrite(await run({ kind: "people.scanDiff" }));
  };

  const subscribe = (listener: () => void): (() => void) => store.subscribe(() => listener());

  const create = async (name: string, aliases: readonly string[]): Promise<PeopleWrite> =>
    toWrite(await run({ kind: "people.create", name, aliases }));

  const update = async (personId: string, patch: PersonPatch): Promise<PeopleWrite> =>
    toWrite(await run({ kind: "people.update", personId, ...patch }));

  const remove = async (personId: string): Promise<PeopleWrite> => {
    const res = await run({ kind: "people.delete", personId });
    const trashId = res.ok ? res.trashId : undefined;
    const undo =
      trashId !== undefined
        ? async (): Promise<PeopleWrite> => toWrite(await run({ kind: "trash.restore", trashId }))
        : undefined;
    return toWrite(res, undo);
  };

  const createGroup = async (name: string, memberIds: readonly string[]): Promise<PeopleWrite> =>
    toWrite(await run({ kind: "people.groupCreate", name, memberIds }));

  const updateGroup = async (groupId: string, patch: GroupPatch): Promise<PeopleWrite> =>
    toWrite(await run({ kind: "people.groupUpdate", groupId, ...patch }));

  const removeGroup = async (groupId: string): Promise<PeopleWrite> =>
    toWrite(await run({ kind: "people.groupDelete", groupId }));

  return { open, load, subscribe, create, update, remove, createGroup, updateGroup, removeGroup };
}
