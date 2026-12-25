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
import { isDesktopClient, type DesktopStatus } from "@/lib/desktop-mode";
import type { OfflineMutationEntry } from "@/lib/offline-db";

interface OfflineSyncContextValue {
  isDesktop: boolean;
  isOnline: boolean;
  isSyncing: boolean;
  isRefreshingSnapshot: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  queuedItems: OfflineMutationEntry[];
  refreshSnapshot: (options?: { silent?: boolean }) => Promise<boolean>;
  triggerSync: (options?: { silent?: boolean }) => Promise<void>;
  removeQueuedItem: (clientMutationId: string) => Promise<void>;
  reloadQueue: () => Promise<void>;
}

const OfflineSyncContext = createContext<OfflineSyncContextValue>({
  isDesktop: false,
  isOnline: true,
  isSyncing: false,
  isRefreshingSnapshot: false,
  pendingCount: 0,
  lastSyncedAt: null,
  queuedItems: [],
  refreshSnapshot: async () => false,
  triggerSync: async () => undefined,
  removeQueuedItem: async () => undefined,
  reloadQueue: async () => undefined,
});

export function useOfflineSync(): OfflineSyncContextValue {
  return useContext(OfflineSyncContext);
}

export function OfflineSyncProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isDesktop, setIsDesktop] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isRefreshingSnapshot, setIsRefreshingSnapshot] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [queuedItems, setQueuedItems] = useState<OfflineMutationEntry[]>([]);

  const [reauthOpen, setReauthOpen] = useState(false);
  const [reauthIdentifier, setReauthIdentifier] = useState("");
  const [reauthPassword, setReauthPassword] = useState("");
  const [reauthError, setReauthError] = useState<string | null>(null);
  const [reauthSubmitting, setReauthSubmitting] = useState(false);

  const reauthPromptedRef = useRef(false);

  const reloadQueue = useCallback(async () => {
    if (!isDesktopClient()) return;
    try {
      const response = await fetch("/api/admin/sync", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as {
        queuedItems?: OfflineMutationEntry[];
        lastSyncedAt?: string | null;
      };
      if (Array.isArray(data.queuedItems)) {
        setQueuedItems(data.queuedItems);
        setPendingCount(data.queuedItems.length);
      }
      if (data.lastSyncedAt !== undefined) {
        setLastSyncedAt(data.lastSyncedAt);
      }
    } catch {
      // Ignore transient loopback errors
    }
  }, []);

  const applyDesktopStatus = useCallback(
    (status: DesktopStatus) => {
      setIsDesktop(true);
      setIsOnline(status.isOnline);
      setIsSyncing(status.isSyncing);
      setPendingCount(status.pendingCount);
      setLastSyncedAt(status.lastSyncedAt);

      if (status.requiresReauth && !reauthPromptedRef.current) {
        reauthPromptedRef.current = true;
        setReauthError(null);
        setReauthOpen(true);
      } else if (!status.requiresReauth) {
        reauthPromptedRef.current = false;
      }

      void reloadQueue();
    },
    [reloadQueue]
  );

  useEffect(() => {
    if (!isDesktopClient() || !window.supplyTrackDesktop) {
      setIsDesktop(false);
      return;
    }

    setIsDesktop(true);
    const bridge = window.supplyTrackDesktop;

    void bridge.getStatus().then(applyDesktopStatus).catch(() => undefined);
    const unsubscribe = bridge.onStatusChange(applyDesktopStatus);

    const handleWindowOnline = () => {
      bridge.notifyBrowserOnline();
    };
    window.addEventListener("online", handleWindowOnline);

    return () => {
      unsubscribe();
      window.removeEventListener("online", handleWindowOnline);
    };
  }, [applyDesktopStatus]);

  const refreshSnapshot = useCallback(
    async (options?: { silent?: boolean }): Promise<boolean> => {
      if (!isDesktopClient() || !window.supplyTrackDesktop) {
        return false;
      }
      setIsRefreshingSnapshot(true);
      try {
        const res = await window.supplyTrackDesktop.refreshSnapshot();
        if (!res.ok) {
          if (!options?.silent) {
            toast.error(
              res.error ?? "Unable to refresh workstation data right now."
            );
          }
          return false;
        }
        await reloadQueue();
        if (!options?.silent) {
          toast.success("Workstation data updated.");
        }
        return true;
      } catch {
        if (!options?.silent) {
          toast.error("Unable to refresh workstation data right now.");
        }
        return false;
      } finally {
        setIsRefreshingSnapshot(false);
      }
    },
    [reloadQueue]
  );

  const triggerSync = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!isDesktopClient() || !window.supplyTrackDesktop) {
        return;
      }
      setIsSyncing(true);
      try {
        const result = await window.supplyTrackDesktop.triggerSync();
        if (result.requiresReauth) {
          setReauthError(null);
          setReauthOpen(true);
          toast.warning("Session expired. Sign in again to resume syncing.");
          return;
        }
        if (!result.ok && result.offline) {
          if (!options?.silent) {
            toast.error("Cannot sync while offline.");
          }
          return;
        }
        if (!result.ok) {
          if (!options?.silent) {
            toast.error(result.error ?? "Unable to sync right now.");
          }
          return;
        }

        await reloadQueue();

        if (result.syncedCount > 0) {
          toast.success(
            `Synced ${result.syncedCount} offline counter action${
              result.syncedCount === 1 ? "" : "s"
            }.`
          );
        } else if (!options?.silent && result.conflictCount === 0 && result.failedCount === 0) {
          toast.info("Everything is already up to date.");
        }

        if (result.conflictCount > 0 || result.failedCount > 0) {
          const flagged = result.conflictCount + result.failedCount;
          toast.warning(
            `${flagged} offline action${
              flagged === 1 ? "" : "s"
            } need review on the Sync page.`
          );
        }
      } catch {
        if (!options?.silent) {
          toast.error("Unable to sync right now. Actions remain safely saved.");
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [reloadQueue]
  );

  const removeQueuedItem = useCallback(
    async (clientMutationId: string) => {
      if (!isDesktopClient()) return;
      const res = await fetch(
        `/api/admin/sync?id=${encodeURIComponent(clientMutationId)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        await reloadQueue();
        toast.success("Removed queued action.");
      }
    },
    [reloadQueue]
  );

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
      reauthPromptedRef.current = false;
      setReauthOpen(false);
      setReauthPassword("");
      setReauthError(null);
      toast.success("Signed in. Resuming sync...");
      void triggerSync({ silent: false });
    } catch {
      setReauthError(
        "Unable to verify credentials right now. Check your connection."
      );
    } finally {
      setReauthSubmitting(false);
    }
  };

  return (
    <OfflineSyncContext.Provider
      value={{
        isDesktop,
        isOnline,
        isSyncing,
        isRefreshingSnapshot,
        pendingCount,
        lastSyncedAt,
        queuedItems,
        refreshSnapshot,
        triggerSync,
        removeQueuedItem,
        reloadQueue,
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
              <span>Sign In to Resume Sync</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-[#52525B]">
              Your session expired. Sign in below to sync{" "}
              {pendingCount > 0
                ? `${pendingCount} saved counter action${pendingCount === 1 ? "" : "s"}`
                : "your workstation"}
              .
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => void handleReauthSubmit(e)}
            className="space-y-3"
          >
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
                Later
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
