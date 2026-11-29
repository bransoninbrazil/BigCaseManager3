/** L1 scheduler：每 60 秒发一次 tick；不写文件。 */
export { SCHEDULER_MS } from "./constants";
export interface Scheduler { start(): void; stop(): void }
export { createScheduler } from "./impl/tick";
