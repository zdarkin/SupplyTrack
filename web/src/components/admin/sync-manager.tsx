"use client";

import React, { useCallback, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudOff,
  Loader2,
  RefreshCw,
  Trash2,
  Wifi,
} from "lucide-react";
import type { SyncAuditLogDto } from "@/lib/sync-logs";
import { useOfflineSync } from "@/components/admin/offline-sync-provider";
import { formatDateTimeLabel } from "@/lib/format";
import { getStatusTextClass, type SemanticTone } from "@/lib/status-colors";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface SyncManagerProps {
  initialLogs: SyncAuditLogDto[];
  initialCounts: { synced: number; conflict: number; failed: number };
}

function formatActionLabel(actionType: string): string {
  if (actionType === "CHECKOUT") return "Counter Checkout";
  if (actionType === "RETURN_INSPECTION") return "Return Inspection";
  return actionType;
}

function getLogBadgeClass(
  status: "Synced" | "Conflict Flagged" | "Failed"
): string {
  if (status === "Synced") {
    return "bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]";
  }
  if (status === "Conflict Flagged") {
    return "bg-[#FEF3C7] text-[#92400E] hover:bg-[#FEF3C7]";
  }
  return "bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]";
}

function formatLogStatusLabel(
  status: "Synced" | "Conflict Flagged" | "Failed"
): string {
  if (status === "Conflict Flagged") return "Needs Review";
  return status;
}

export function SyncManager({ initialLogs, initialCounts }: SyncManagerProps) {
  const {
    isOnline,
    isSyncing,
    isRefreshingSnapshot,
    pendingCount,
    counts,
    queuedItems,
    refreshSnapshot,
    triggerSync,
    removeQueuedItem,
  } = useOfflineSync();

  const [logs, setLogs] = useState<SyncAuditLogDto[]>(initialLogs);
  const [logCounts, setLogCounts] = useState(initialCounts);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const reloadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const response = await fetch("/api/admin/sync", { cache: "no-store" });
      const data = (await response.json()) as {
        logs?: SyncAuditLogDto[];
        counts?: { synced: number; conflict: number; failed: number };
      };
      if (response.ok && data.logs && data.counts) {
        setLogs(data.logs);
        setLogCounts(data.counts);
      }
    } catch (error) {
      console.error("Unable to refresh sync history:", error);
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  async function handleSyncNow() {
    await triggerSync({ silent: false });
    await reloadLogs();
  }

  const totalSavedItems =
    counts.inventory +
    counts.procedures +
    counts.users +
    counts.reservations +
    counts.active_borrowings;

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#18181B]">Sync</h1>
          <p className="mt-0.5 text-sm text-[#52525B]">
            Review saved offline equipment data, pending counter checkouts and
            returns waiting to sync, and completed sync history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={!isOnline || isRefreshingSnapshot}
            onClick={() => void refreshSnapshot({ silent: false })}
            className="h-9 border-[#CBD5E1] bg-white text-xs font-semibold text-[#18181B]"
          >
            {isRefreshingSnapshot ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isRefreshingSnapshot ? "Refreshing..." : "Refresh"}</span>
          </Button>

          <Button
            type="button"
            disabled={!isOnline || isSyncing}
            onClick={() => void handleSyncNow()}
            className="h-9 bg-[#0070A8] text-xs font-semibold text-white hover:bg-[#005C8A]"
          >
            {isSyncing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isSyncing ? "Syncing..." : "Sync"}</span>
          </Button>
        </div>
      </div>

      {/* Inline Hairline-Divided 4-Metric Strip */}
      <Card className="border-[#CBD5E1] bg-white shadow-sm">
        <div className="grid grid-cols-2 divide-y divide-[#E2E8F0] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          {(() => {
            const connTone: SemanticTone = isOnline ? "approved" : "pending";
            const queueTone: SemanticTone =
              pendingCount > 0 ? "pending" : "approved";
            return (
              <>
                <div className="p-4">
                  <p
                    className={`text-xs font-semibold ${getStatusTextClass(connTone)}`}
                  >
                    Status
                  </p>
                  <p
                    className={`mt-1 flex items-center gap-1.5 text-xl font-bold ${getStatusTextClass(connTone)}`}
                  >
                    {isOnline ? (
                      <Wifi className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <CloudOff className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{isOnline ? "Online" : "Offline"}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-[#52525B] tabular-nums">
                    Last saved: {formatDateTimeLabel(counts.last_synced_at, "Not yet")}
                  </p>
                </div>

                <div className="p-4">
                  <p
                    className={`text-xs font-semibold ${getStatusTextClass(queueTone)}`}
                  >
                    Queued
                  </p>
                  <p
                    className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass(queueTone)}`}
                  >
                    {pendingCount}
                  </p>
                  <p className="mt-0.5 text-xs text-[#52525B]">
                    Sent in order when online
                  </p>
                </div>

                <div className="p-4">
                  <p
                    className={`text-xs font-semibold ${getStatusTextClass("active")}`}
                  >
                    Saved
                  </p>
                  <p
                    className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass("active")}`}
                  >
                    {totalSavedItems}
                  </p>
                  <p className="mt-0.5 text-xs text-[#52525B]">
                    Ready for offline lookup
                  </p>
                </div>

                <div className="p-4">
                  <p
                    className={`text-xs font-semibold ${getStatusTextClass("approved")}`}
                  >
                    Synced
                  </p>
                  <p
                    className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass("approved")}`}
                  >
                    {logCounts.synced}
                  </p>
                  <p className="mt-0.5 text-xs text-[#52525B] tabular-nums">
                    {logCounts.conflict + logCounts.failed} flagged for review
                  </p>
                </div>
              </>
            );
          })()}
        </div>
      </Card>

      {/* Saved Offline Data Snapshot Breakdown */}
      <Card className="border-[#CBD5E1] bg-white shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg font-bold text-[#18181B]">
            Saved Offline Data
          </CardTitle>
          <CardDescription className="text-xs text-[#52525B]">
            Stored on this workstation so checkouts and returns continue smoothly
            during campus Wi-Fi interruptions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-xs font-medium text-[#52525B]">Apparatus</p>
              <p className="mt-1 text-lg font-bold text-[#18181B] tabular-nums">
                {counts.inventory}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-xs font-medium text-[#52525B]">
                Clinical Procedures
              </p>
              <p className="mt-1 text-lg font-bold text-[#18181B] tabular-nums">
                {counts.procedures}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-xs font-medium text-[#52525B]">Borrowers</p>
              <p className="mt-1 text-lg font-bold text-[#18181B] tabular-nums">
                {counts.users}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-xs font-medium text-[#52525B]">
                Approved Pickups
              </p>
              <p className="mt-1 text-lg font-bold text-[#18181B] tabular-nums">
                {counts.reservations}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-xs font-medium text-[#52525B]">
                Active Borrowings
              </p>
              <p className="mt-1 text-lg font-bold text-[#18181B] tabular-nums">
                {counts.active_borrowings}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Pending Counter Actions */}
        <Card className="border-[#CBD5E1] bg-white shadow-sm">
          <CardHeader className="border-b border-[#E2E8F0] pb-3">
            <CardTitle className="flex items-center gap-2 text-lg font-bold text-[#18181B]">
              <Clock className="h-4 w-4 text-[#006CA7]" aria-hidden="true" />
              <span>Pending Counter Actions</span>
            </CardTitle>
            <CardDescription className="text-xs text-[#52525B]">
              Automatically sent in order once this device reconnects.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            {queuedItems.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center text-sm text-[#52525B]">
                No pending offline actions. Everything is up to date.
              </p>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {queuedItems.map((item) => (
                  <div
                    key={item.client_mutation_id}
                    className="flex items-start justify-between gap-3 py-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[#005C8A]">
                          {formatActionLabel(item.action_type)}
                        </span>
                        <Badge
                          className={
                            item.sync_status === "Queued"
                              ? "bg-[#FEF3C7] text-[#92400E] hover:bg-[#FEF3C7]"
                              : "bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]"
                          }
                        >
                          {item.sync_status === "Queued"
                            ? "Queued for Sync"
                            : item.sync_status === "Conflict Flagged"
                              ? "Needs Review"
                              : "Failed"}
                        </Badge>
                      </div>
                      <p className="text-sm font-medium text-[#18181B]">
                        {item.summary}
                      </p>
                      <p className="text-xs text-[#52525B] tabular-nums">
                        Recorded {formatDateTimeLabel(item.created_at)}
                      </p>
                      {item.error_note ? (
                        <p className="flex items-start gap-1 text-xs font-medium text-[#991B1B]">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{item.error_note}</span>
                        </p>
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="outline"
                      aria-label={`Remove ${item.summary}`}
                      onClick={() => void removeQueuedItem(item.client_mutation_id)}
                      className="border-[#CBD5E1] text-[#991B1B] hover:bg-[#FEE2E2]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Sync History */}
        <Card className="border-[#CBD5E1] bg-white shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
            <div>
              <CardTitle className="text-lg font-bold text-[#18181B]">
                Sync History
              </CardTitle>
              <CardDescription className="text-xs text-[#52525B]">
                Recent offline counter actions processed by the CSR system.
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!isOnline || loadingLogs}
              onClick={() => void reloadLogs()}
              aria-label="Refresh sync history"
              className="h-8 border-[#CBD5E1] bg-white text-xs"
            >
              {loadingLogs ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </Button>
          </CardHeader>

          <div
            role="region"
            aria-label="Offline sync history table"
            tabIndex={0}
            className="max-h-[420px] overflow-auto"
          >
            <Table>
              <TableHeader className="bg-[#F8FAFC]">
                <TableRow>
                  <TableHead className="text-xs font-semibold text-[#3F4756]">
                    Time
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-[#3F4756]">
                    Action
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-[#3F4756]">
                    Staff
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-[#3F4756]">
                    Status
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={4}
                      className="py-10 text-center text-sm text-[#52525B]"
                    >
                      No offline sync history yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  logs.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="text-xs text-[#3F4756] tabular-nums whitespace-nowrap">
                        {formatDateTimeLabel(log.processed_at)}
                      </TableCell>
                      <TableCell className="text-sm font-medium text-[#18181B]">
                        {formatActionLabel(log.action_type)}
                      </TableCell>
                      <TableCell className="text-xs text-[#52525B]">
                        {log.admin_name}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Badge className={getLogBadgeClass(log.sync_status)}>
                          {formatLogStatusLabel(log.sync_status)}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
      </div>
    </div>
  );
}
