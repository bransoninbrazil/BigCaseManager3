/** 租约：接手写一次 plugin-status，约 10 分钟续租；official-rw 与沙盒可领取，official-ro 仍 read_only_source。 */
import type { LeaseState, Result } from "../contract";
import { encodeJournalLine } from "../../journal-lite/contract";
import {
  claimedStatus, isLeaseHolder, leaseExpiryIso, leaseFromStatus, parsePluginStatus,
} from "../../device-lease/contract";
import { recoverOfficial } from "./source-recovery";
import { applyInspectGate } from "./inspect-gate";
import { checkWrite } from "../../write-guard/contract";
import { emit, rebuild, rawRepoOf, canWriteSource, contextOf, refreshPluginCache, loadOnce, type StoreRuntime } from "./source";

export function leaseStateOf(rt: StoreRuntime): LeaseState {
  const text = rt.snapshot?.files.pluginStatus?.text ?? null;
  const doc = parsePluginStatus(text);
  const now = rt.deps.clock.now().getTime();
  const lease = leaseFromStatus(doc, rt.deps.vaultName);
  const writer = canWriteSource(rt);
  return {
    writer,
    deviceId: lease && lease.expiresAt > now ? lease.deviceId : doc.writer_device,
    expiresAt: lease && lease.expiresAt > now ? lease.expiresAt : null,
    vaultName: rt.deps.vaultName,
  };
}

function defaultId(): string {
  return `rec${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export async function claimOrRenew(rt: StoreRuntime, mode: "claim" | "renew"): Promise<Result<LeaseState>> {
  if (rt.kind === "official-ro") return { ok: false, error: { code: "read_only_source" } };
  if (rt.kind !== "sandbox" && rt.kind !== "official-rw") return { ok: false, error: { code: "read_only_source" } };
  if (rt.kind === "official-rw" && mode === "claim") {
    if (!await loadOnce(rt)) return { ok: false, error: { code: "io_failed" } };
    const recovered = await recoverOfficial(rt, true);
    if (!recovered.ok) return recovered;
    // A rollback may restore plugin-status and its previous lease. Re-read it before the claim CAS.
    if (recovered.value && !await loadOnce(rt)) return { ok: false, error: { code: "io_failed" } };
    applyInspectGate(rt);
  }
  if (rt.kind === "official-rw") {
    await refreshPluginCache(rt);
    const guard = checkWrite(contextOf(rt));
    if (!guard.ok && guard.code === "old_plugin_active") return { ok: false, error: { code: guard.code } };
  }
  const text = rt.snapshot?.files.pluginStatus?.text ?? null;
  const prev = parsePluginStatus(text);
  const now = rt.deps.clock.now();
  const nowMs = now.getTime();
  const lease = leaseFromStatus(prev, rt.deps.vaultName);
  if (lease && lease.deviceId !== rt.deps.deviceId && lease.expiresAt > nowMs) {
    return { ok: false, error: { code: "lease_conflict" } };
  }
  if (mode === "renew" && !isLeaseHolder(prev, rt.deps.deviceId, nowMs) && lease !== null && lease.expiresAt > nowMs) {
    return { ok: false, error: { code: "lease_conflict" } };
  }
  const clock = rt.deps.clock;
  const heartbeatAt = clock.storageIso(now);
  const expiresAt = leaseExpiryIso(nowMs, (d) => clock.storageIso(d));
  const next = claimedStatus(prev, rt.deps.deviceId, heartbeatAt, expiresAt, prev.opened_at ?? heartbeatAt);
  const existing = text != null;
  const expectSeq = existing ? (typeof prev.seq === "number" && prev.seq >= 1 ? prev.seq : 1) : null;
  const seq = (expectSeq ?? 0) + 1;
  const statusText = JSON.stringify({ ...next, seq }, null, 2);
  const actionId = `act-${(rt.deps.createId ?? defaultId)()}`;
  const encoded = encodeJournalLine({
    action_id: actionId,
    base_snapshot: { name: "tables", generated_at: heartbeatAt },
    table: "pending",
    type: "lease",
    before: {},
    after: { writer_device: rt.deps.deviceId, lease_expires_at: expiresAt },
    source: "plugin",
    origin: "ui",
  }, now, (rt.snapshot?.seq.actions ?? 0) + 1, clock);
  const res = await rawRepoOf(rt).commit(() => ({
    ok: true as const,
    value: {
      actionId,
      entries: [{ key: "pluginStatus" as const, expectSeq, text: statusText }],
      journal: { day: encoded.day, line: encoded.line },
    },
  }));
  if (!res.ok) return { ok: false, error: { code: res.code } };
  rt.revision += 1;
  rebuild(rt, res.value);
  emit(rt, { revision: rt.revision, seq: res.value.seq.pending ?? 0, changed: ["pluginStatus"], reason: mode === "claim" ? "apply" : "background" });
  return { ok: true, value: leaseStateOf(rt) };
}
