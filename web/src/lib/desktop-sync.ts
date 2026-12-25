import { remoteApiFetch } from "@/lib/desktop-bridge";
import {
  countPendingMutationsFromSqlite,
  listQueuedMutationsFromSqlite,
  saveSnapshotTransaction,
  updateMutationSyncResult,
} from "@/lib/desktop-sqlite";
import type { OfflineSnapshotDto } from "@/lib/offline-db";

export interface SyncCycleOutcome {
  ok: boolean;
  offline?: boolean;
  requiresReauth?: boolean;
  syncedCount: number;
  conflictCount: number;
  failedCount: number;
  pendingCount: number;
  snapshotRefreshed: boolean;
  error?: string;
}

let syncInFlight: Promise<SyncCycleOutcome> | null = null;

export async function pullRemoteSnapshotIntoSqlite(options?: {
  cookieOverride?: string | null;
  timeoutMs?: number;
}): Promise<{
  ok: boolean;
  offline?: boolean;
  requiresReauth?: boolean;
  syncedAt?: string;
  error?: string;
}> {
  const remote = await remoteApiFetch("/api/admin/offline/snapshot", {
    method: "GET",
    timeoutMs: options?.timeoutMs ?? 8000,
    cookieOverride: options?.cookieOverride,
  });

  if (!remote.ok) {
    return { ok: false, offline: true, error: remote.error };
  }

  if (remote.response.status === 401) {
    return {
      ok: false,
      requiresReauth: true,
      error: "Session expired. Sign in again.",
    };
  }

  const data = (await remote.response.json().catch(() => null)) as {
    snapshot?: OfflineSnapshotDto;
    error?: string;
  } | null;

  if (!remote.response.ok || !data?.snapshot) {
    return {
      ok: false,
      error: data?.error ?? "Unable to update workstation data right now.",
    };
  }

  saveSnapshotTransaction(data.snapshot);
  return {
    ok: true,
    syncedAt: data.snapshot.synced_at_iso,
  };
}

export async function runDesktopSyncCycle(options?: {
  pullSnapshotEvenIfEmpty?: boolean;
}): Promise<SyncCycleOutcome> {
  if (syncInFlight) {
    return syncInFlight;
  }

  const work = (async (): Promise<SyncCycleOutcome> => {
    const allQueued = listQueuedMutationsFromSqlite();
    const readyToSync = allQueued.filter((m) => m.sync_status === "Queued");

    let syncedCount = 0;
    let conflictCount = 0;
    let failedCount = 0;

    if (readyToSync.length > 0) {
      const remote = await remoteApiFetch("/api/admin/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        timeoutMs: 12000,
        body: JSON.stringify({
          mutations: readyToSync.map((m) => ({
            client_mutation_id: m.client_mutation_id,
            action_type: m.action_type,
            created_at: m.created_at,
            data: m.data,
          })),
        }),
      });

      if (!remote.ok) {
        const counts = countPendingMutationsFromSqlite();
        return {
          ok: false,
          offline: true,
          syncedCount: 0,
          conflictCount: 0,
          failedCount: 0,
          pendingCount: counts.total,
          snapshotRefreshed: false,
          error: remote.error,
        };
      }

      if (remote.response.status === 401) {
        const counts = countPendingMutationsFromSqlite();
        return {
          ok: false,
          requiresReauth: true,
          syncedCount: 0,
          conflictCount: 0,
          failedCount: 0,
          pendingCount: counts.total,
          snapshotRefreshed: false,
          error: "Session expired. Sign in again.",
        };
      }

      const data = (await remote.response.json().catch(() => null)) as {
        results?: Array<{
          client_mutation_id: string;
          sync_status: "Synced" | "Conflict Flagged" | "Failed";
          note: string;
        }>;
        syncedCount?: number;
        conflictCount?: number;
        failedCount?: number;
        error?: string;
      } | null;

      if (!remote.response.ok || !data?.results) {
        const counts = countPendingMutationsFromSqlite();
        return {
          ok: false,
          syncedCount: 0,
          conflictCount: 0,
          failedCount: 0,
          pendingCount: counts.total,
          snapshotRefreshed: false,
          error: data?.error ?? "Unable to sync offline actions right now.",
        };
      }

      for (const res of data.results) {
        updateMutationSyncResult({
          clientMutationId: res.client_mutation_id,
          syncStatus: res.sync_status,
          errorNote: res.sync_status === "Synced" ? null : res.note,
        });
      }

      syncedCount = data.syncedCount ?? 0;
      conflictCount = data.conflictCount ?? 0;
      failedCount = data.failedCount ?? 0;
    }

    let snapshotRefreshed = false;
    if (readyToSync.length > 0 || options?.pullSnapshotEvenIfEmpty) {
      const snap = await pullRemoteSnapshotIntoSqlite();
      if (snap.requiresReauth) {
        const counts = countPendingMutationsFromSqlite();
        return {
          ok: false,
          requiresReauth: true,
          syncedCount,
          conflictCount,
          failedCount,
          pendingCount: counts.total,
          snapshotRefreshed: false,
          error: snap.error,
        };
      }
      snapshotRefreshed = snap.ok;
    }

    const counts = countPendingMutationsFromSqlite();
    return {
      ok: true,
      syncedCount,
      conflictCount,
      failedCount,
      pendingCount: counts.total,
      snapshotRefreshed,
    };
  })();

  syncInFlight = work.finally(() => {
    syncInFlight = null;
  });
  return syncInFlight;
}
