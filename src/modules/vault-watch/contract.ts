/** L1 vault-watch：只发事件。约 400ms 合并后由宿主走只读 load。 */
export { WATCH_DEBOUNCE_MS } from "./constants";
export type WatchUnsub = () => void;
export interface VaultWatch {
  trigger(): void;
  cancel(): void;
}
export { createVaultWatch } from "./impl/watch";
