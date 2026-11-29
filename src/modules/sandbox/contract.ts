import type { SandboxResult } from "../store/contract";
export interface Sandbox { create(options?: { rebuild?: boolean }): Promise<SandboxResult> }
export { createSandbox } from "./impl/create-sandbox";
