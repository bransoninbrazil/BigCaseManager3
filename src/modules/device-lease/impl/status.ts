import type { GuardLease, PluginStatusDoc } from "../contract";
import { LEASE_MS } from "../constants";

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : null;
}

export function parsePluginStatus(text: string | null): PluginStatusDoc {
  const empty: PluginStatusDoc = {
    schema: "bigcase-plugin-status/v1", writer_device: null, heartbeat_at: "",
    orders_cursor: {}, gaps: {}, pending_count: 0, last_error: null, seq: 0,
  };
  if (text === null || text === "") return empty;
  try {
    const rec = asRecord(JSON.parse(text));
    if (rec === null) return empty;
    const cursorRaw = asRecord(rec["orders_cursor"]) ?? {};
    const orders_cursor: Record<string, number> = {};
    for (const [k, v] of Object.entries(cursorRaw)) if (typeof v === "number") orders_cursor[k] = v;
    const gapsRaw = asRecord(rec["gaps"]) ?? {};
    const gaps: PluginStatusDoc["gaps"] = {};
    for (const [k, v] of Object.entries(gapsRaw)) {
      const g = asRecord(v);
      if (g && typeof g["missing"] === "number" && typeof g["since"] === "string") {
        gaps[k] = { missing: g["missing"], since: g["since"] };
      }
    }
    return {
      ...rec,
      schema: "bigcase-plugin-status/v1",
      writer_device: typeof rec["writer_device"] === "string" ? rec["writer_device"] : null,
      plugin_version: typeof rec["plugin_version"] === "string" ? rec["plugin_version"] : undefined,
      opened_at: typeof rec["opened_at"] === "string" ? rec["opened_at"] : undefined,
      heartbeat_at: typeof rec["heartbeat_at"] === "string" ? rec["heartbeat_at"] : "",
      lease_expires_at: typeof rec["lease_expires_at"] === "string" ? rec["lease_expires_at"] : undefined,
      orders_cursor, gaps,
      pending_count: typeof rec["pending_count"] === "number" ? rec["pending_count"] : 0,
      last_error: typeof rec["last_error"] === "string" ? rec["last_error"] : null,
      seq: typeof rec["seq"] === "number" ? rec["seq"] : 0,
    };
  } catch {
    return empty;
  }
}

export function leaseFromStatus(doc: PluginStatusDoc, vaultName: string): GuardLease {
  if (!doc.lease_expires_at || !doc.writer_device) return null;
  const expiresAt = Date.parse(doc.lease_expires_at);
  if (Number.isNaN(expiresAt)) return null;
  return { deviceId: doc.writer_device, vaultName, expiresAt };
}

export function isLeaseHolder(doc: PluginStatusDoc, deviceId: string, nowMs: number): boolean {
  return doc.writer_device === deviceId && !!doc.lease_expires_at && Date.parse(doc.lease_expires_at) > nowMs;
}

export function claimedStatus(prev: PluginStatusDoc, deviceId: string, heartbeatAt: string, expiresAt: string, openedAt?: string): PluginStatusDoc {
  return {
    ...prev,
    schema: "bigcase-plugin-status/v1",
    writer_device: deviceId,
    heartbeat_at: heartbeatAt,
    lease_expires_at: expiresAt,
    opened_at: openedAt ?? prev.opened_at ?? heartbeatAt,
  };
}

export function cursorKey(source: string, deviceId?: string | null): string {
  return source === "mobile" && deviceId ? `mobile:${deviceId}` : source;
}

export function leaseExpiryIso(fromMs: number, storageIso: (d: Date) => string): string {
  return storageIso(new Date(fromMs + LEASE_MS));
}
