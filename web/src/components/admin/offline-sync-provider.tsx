"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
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

const CORE_OFFLINE_ADMIN_ROUTES = [
  "/admin",
  "/admin/checkout",
  "/admin/returns",
  "/admin/sync",
  "/admin/reservations",
  "/admin/inventory",
  "/admin/terms-procedures",
  "/admin/analytics",
];

async function triggerServiceWorkerShellWarm(): Promise<void> {
  if (
    typeof window === "undefined" ||
    !("serviceWorker" in window.navigator) ||
    !window.navigator.onLine
  ) {
    return;
  }
  try {
    const registration = await window.navigator.serviceWorker.ready;
    const worker =
      registration.active ?? window.navigator.serviceWorker.controller;
    if (!worker) return;

    const loadedAssets =
      typeof window.performance?.getEntriesByType === "function"
        ? window.performance
            .getEntriesByType("resource")
            .map((entry) => entry.name)
            .filter(
              (name) =>
                name.includes("/_next/static/") ||
                name.includes("/brand/") ||
                name.includes("/icons/")
            )
        : [];

    worker.postMessage({
      type: "WARM_OFFLINE_SHELL",
      routes: CORE_OFFLINE_ADMIN_ROUTES,
      assets: loadedAssets,
    });
  } catch (err) {
    console.error("Failed to warm offline PWA shell:", err);
  }
}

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
  const [reauthOpen, setReauthOpen] = useState(false);
  const [reauthIdentifier, setReauthIdentifier] = useState("");
  const [reauthPassword, setReauthPassword] = useState("");
  const [reauthError, setReauthError] = useState<string | null>(null);
  const [reauthSubmitting, setReauthSubmitting] = useState(false);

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
        setIsOnline(true);
        if (response.status === 401) {
          setReauthError(null);
          setReauthOpen(true);
          toast.warning(
            "Your CSR Custodian session expired. Sign in to resume syncing queued actions."
          );
          return false;
        }

        const data = (await response.json()) as {
          snapshot?: OfflineSnapshotDto;
          error?: string;
        };
        if (!response.ok || !data.snapshot) {
          throw new Error(data.error ?? "Unable to update offline data copy.");
        }
        const updatedCounts = await saveOfflineSnapshot(data.snapshot);
        setCounts(updatedCounts);
        void triggerServiceWorkerShellWarm();
        if (!options?.silent) {
          toast.success("Offline data copy updated for counter use.");
        }
        return true;
      } catch (error) {
        if (error instanceof TypeError) {
          setIsOnline(false);
        }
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

        if (response.status === 401) {
          setReauthError(null);
          setReauthOpen(true);
          toast.warning(
            "Your CSR Custodian session expired. Sign in to resume syncing queued actions."
          );
          return;
        }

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
        if (error instanceof TypeError) {
          setIsOnline(false);
        }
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
        .then(() => {
          if (window.navigator.onLine) {
            void triggerServiceWorkerShellWarm();
          }
        })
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

  const handleReauthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReauthError(null);
    setReauthSubmitting(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: reauthIdentifier.trim(),
          password: reauthPassword,
          portal: "admin",
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        setReauthError(
          data.error ?? "Invalid CSR Custodian credentials. Please try again."
        );
        return;
      }
      setReauthOpen(false);
      setReauthPassword("");
      setReauthError(null);
      toast.success("Session refreshed. Resuming offline sync...");
      void triggerSync({ silent: false });
    } catch {
      setReauthError("Unable to verify credentials right now. Check your connection.");
    } finally {
      setReauthSubmitting(false);
    }
  };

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

      <Dialog
        open={reauthOpen}
        onOpenChange={(open) => {
          if (!reauthSubmitting) setReauthOpen(open);
        }}
      >
        <DialogContent className="border-[#CBD5E1] bg-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold text-[#18181B]">
              <ShieldCheck className="h-5 w-5 text-[#006CA7]" />
              <span>Re-Authenticate CSR Custodian</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-[#52525B]">
              Your session expired while offline. Sign in below to refresh your
              session and flush {pendingCount} queued counter action
              {pendingCount === 1 ? "" : "s"}.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleReauthSubmit(e)} className="space-y-3">
            {reauthError ? (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-[#FEE2E2] px-3 py-2 text-xs text-[#991B1B]"
              >
                {reauthError}
              </p>
            ) : null}

            <div className="space-y-1">
              <label
                htmlFor="reauth-identifier"
                className="text-xs font-semibold text-[#18181B]"
              >
                Staff ID or Email
              </label>
              <Input
                id="reauth-identifier"
                type="text"
                required
                autoComplete="username"
                value={reauthIdentifier}
                onChange={(e) => setReauthIdentifier(e.target.value)}
                placeholder="CSR ID or email"
                className="h-9 border-[#CBD5E1] bg-white text-sm"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="reauth-password"
                className="text-xs font-semibold text-[#18181B]"
              >
                Password
              </label>
              <Input
                id="reauth-password"
                type="password"
                required
                autoComplete="current-password"
                value={reauthPassword}
                onChange={(e) => setReauthPassword(e.target.value)}
                placeholder="Enter password"
                className="h-9 border-[#CBD5E1] bg-white text-sm"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={reauthSubmitting}
                onClick={() => setReauthOpen(false)}
                className="border-[#CBD5E1]"
              >
                Pause Sync
              </Button>
              <Button
                type="submit"
                disabled={reauthSubmitting}
                className="bg-[#0070A8] text-white hover:bg-[#005C8A]"
              >
                {reauthSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Signing In...</span>
                  </>
                ) : (
                  "Sign In & Sync"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </OfflineSyncContext.Provider>
  );
}
