/** L2 migrate-chain：检查只读；修复/升级须确认且只写沙盒。损坏或更高版本只读，不当空文件覆盖。 */
import type { CheckReport } from "../store/contract";
import type { Snapshot } from "../repo/contract";

export type MigrationStatus = CheckReport["migration"];

export { inspectSnapshot } from "./impl/inspect";
export { planRepair, planUpgrade } from "./impl/repair";
