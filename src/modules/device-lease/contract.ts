/** Each vault keeps its own device lease. */
export { LEASE_MS } from "./constants";

export interface GapState { missing: number; since: string }
export interface PluginStatusDoc {
  schema: "bigcase-plugin-status/v1";
  writer_device: string | null;
  plugin_version?: string;
  opened_at?: string;
  heartbeat_at: string;
  lease_expires_at?: string;
  orders_cursor: Record<string, number>;
  pending_count?: number;
  last_error?: string | null;
  gaps: Record<string, GapState>;
  seq?: number;
  [key: string]: unknown;
}

export type GuardLease = { deviceId: string; vaultName: string; expiresAt: number } | null;

export { parsePluginStatus, leaseFromStatus, isLeaseHolder, claimedStatus, cursorKey, leaseExpiryIso } from "./impl/status";
