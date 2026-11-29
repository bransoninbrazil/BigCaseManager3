import type { Repo, RepoDeps, RepoResult, Snapshot } from "../contract";
import { load } from "./load";
import { commit, createSandbox } from "./commit";

export function createRepo(deps: RepoDeps): Repo {
  return {
    load: (): Promise<RepoResult<Snapshot>> => load(deps.files, deps.root),
    commit: (build) => commit(deps, build),
    createSandbox: (options) => createSandbox(deps, options),
  };
}
