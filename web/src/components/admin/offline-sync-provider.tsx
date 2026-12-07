"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import {
  OFFLINE_QUEUE_CHANGED_EVENT,
  type OfflineMutationEntry,
  type OfflineSnapshotDto,
  type OfflineStoreCounts,
  getOfflineStoreCounts,
  isIndexedDbAvailable,
  listQueuedMutations,
  markQueuedMutationIssue,
  removeQueuedMutation,
  saveOfflineSnapshot,
} from "@/lib/offline-db";

interface OfflineSyncContextValue {
  isOnline: boolean;
  isSyncing: boolean;
  isRefreshingSnapshot: boolean;
  pendingCount: number;
  counts: OfflineStoreCounts;
  queuedItems: OfflineMutationEntry[];
  refreshSnapshot: (options?: { silent?: boolean }) => Promise<boolean>;
  triggerSync: (options?: { silent?: boolean }) => Promise<void>;
  removeQueuedItem: (clientMutationId: string) => Promise<void>;
}

const DEFAULT_COUNTS: OfflineStoreCounts = {
  inventory: 0,
  procedures: 0,
  users: 0,
  reservations: 0,
  active_borrowings: 0,
  queued_mutations: 0,
  last_synced_at: null,
};

const OfflineSyncContext = createContext<OfflineSyncContextValue>({
  isOnline: true,
  isSyncing: false,
  isRefreshingSnapshot: false,
  pendingCount: 0,
  counts: DEFAULT_COUNTS,
  queuedItems: [],
  refreshSnapshot: async () => false,
  triggerSync: async () => undefined,
  removeQueuedItem: async () => undefined,
});

export function useOfflineSync(): OfflineSyncContextValue {
  return useContext(OfflineSyncContext);
}

export function OfflineSyncProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isRefreshingSnapshot, setIsRefreshingSnapshot] = useState(false);
  const [counts, setCounts] = useState<OfflineStoreCounts>(DEFAULT_COUNTS);
  const [queuedItems, setQueuedItems] = useState<OfflineMutationEntry[]>([]);

  const syncInFlightRef = useRef(false);
  const snapshotInFlightRef = useRef(false);

  const reloadLocalState = useCallback(async () => {
    if (!isIndexedDbAvailable()) return;
    try {
      const [nextCounts, nextQueue] = await Promise.all([
        getOfflineStoreCounts(),
        listQueuedMutations(),
      ]);
      setCounts(nextCounts);
      setQueuedItems(nextQueue);
    } catch (error) {
      console.error("Failed to read offline storage:", error);
    }
  }, []);

  const refreshSnapshot = useCallback(
    async (options?: { silent?: boolean }): Promise<boolean> => {
      if (snapshotInFlightRef.current) return false;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        if (!options?.silent) {
          toast.error("You are offline. Reconnect to update offline data.");
        }
        return false;
      }

      snapshotInFlightRef.current = true;
      setIsRefreshingSnapshot(true);
      try {
        const response = await fetch("/api/admin/offline/snapshot", {
          cache: "no-store",
        });
        const data = (await response.json()) as {
          snapshot?: OfflineSnapshotDto;
          error?: string;
        };
        if (!response.ok || !data.snapshot) {
          throw new Error(data.error ?? "Unable to update offline data copy.");
        }
        const updatedCounts = await saveOfflineSnapshot(data.snapshot);
        setCounts(updatedCounts);
        if (!options?.silent) {
          toast.success("Offline data copy updated for counter use.");
        }
        return true;
      } catch (error) {
        console.error("Offline snapshot refresh failed:", error);
        if (!options?.silent) {
          toast.error("Unable to refresh offline data copy right now.");
        }
        return false;
      } finally {
        snapshotInFlightRef.current = false;
        setIsRefreshingSnapshot(false);
      }
    },
    []
  );

  const triggerSync = useCallback(
    async (options?: { silent?: boolean }) => {
      if (syncInFlightRef.current) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        if (!options?.silent) {
          toast.error("Cannot sync while offline.");
        }
        return;
      }

      const pending = await listQueuedMutations();
      const readyToSync = pending.filter((m) => m.sync_status === "Queued");
      if (readyToSync.length === 0) {
        if (!options?.silent) {
          toast.info("No pending offline actions to sync.");
        }
        return;
      }

      syncInFlightRef.current = true;
      setIsSyncing(true);
      try {
        const response = await fetch("/api/admin/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mutations: readyToSync.map((m) => ({
              client_mutation_id: m.client_mutation_id,
              action_type: m.action_type,
              created_at: m.created_at,
              data: m.data,
            })),
          }),
        });

        const data = (await response.json()) as {
          results?: Array<{
            client_mutation_id: string;
            sync_status: "Synced" | "Conflict Flagged" | "Failed";
            note: string;
          }>;
          syncedCount?: number;
          conflictCount?: number;
          failedCount?: number;
          error?: string;
        };

        if (!response.ok || !data.results) {
          if (!options?.silent) {
            toast.error(
              data.error ?? "Unable to sync offline actions right now."
            );
          }
          return;
        }

        for (const res of data.results) {
          if (res.sync_status === "Synced") {
            await removeQueuedMutation(res.client_mutation_id);
          } else {
            await markQueuedMutationIssue(
              res.client_mutation_id,
              res.sync_status,
              res.note
            );
          }
        }

        await reloadLocalState();
        await refreshSnapshot({ silent: true });

        const synced = data.syncedCount ?? 0;
        const conflicts = data.conflictCount ?? 0;
        const failed = data.failedCount ?? 0;

        if (synced > 0) {
          toast.success(
            `Synced ${synced} offline counter action${synced === 1 ? "" : "s"}.`
          );
        }
        if (conflicts > 0 || failed > 0) {
          toast.warning(
            `${conflicts + failed} offline action${
              conflicts + failed === 1 ? "" : "s"
            } need review in Offline Mode & Sync Queue.`
          );
        }
      } catch (error) {
        console.error("Offline sync failed:", error);
        if (!options?.silent) {
          toast.error("Connection issue while syncing. Actions remain safely queued.");
        }
      } finally {
        syncInFlightRef.current = false;
        setIsSyncing(false);
      }
    },
    [refreshSnapshot, reloadLocalState]
  );

  const removeQueuedItem = useCallback(
    async (clientMutationId: string) => {
      await removeQueuedMutation(clientMutationId);
      await reloadLocalState();
      toast.success("Removed queued action.");
    },
    [reloadLocalState]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;

    setIsOnline(window.navigator.onLine);

    if ("serviceWorker" in window.navigator) {
      window.navigator.serviceWorker
        .register("/sw.js")
        .catch((err) => console.error("Service worker registration failed:", err));
    }

    void reloadLocalState().then(() => {
      if (window.navigator.onLine) {
        void refreshSnapshot({ silent: true });
        void triggerSync({ silent: true });
      }
    });

    const handleOnline = () => {
      setIsOnline(true);
      void triggerSync({ silent: true }).then(() => {
        void refreshSnapshot({ silent: true });
      });
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    const handleQueueChanged = () => {
      void reloadLocalState();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener(OFFLINE_QUEUE_CHANGED_EVENT, handleQueueChanged);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener(OFFLINE_QUEUE_CHANGED_EVENT, handleQueueChanged);
    };
  }, [refreshSnapshot, reloadLocalState, triggerSync]);

  const pendingCount = queuedItems.length;

  return (
    <OfflineSyncContext.Provider
      value={{
        isOnline,
        isSyncing,
        isRefreshingSnapshot,
        pendingCount,
        counts,
        queuedItems,
        refreshSnapshot,
        triggerSync,
        removeQueuedItem,
      }}
    >
      {children}
    </OfflineSyncContext.Provider>
  );
}
