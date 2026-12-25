"use client";

import React, { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { pluralize } from "@/lib/format";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  CloudOff,
  Loader2,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { useOfflineSync } from "@/components/admin/offline-sync-provider";
import { toast } from "sonner";
import { UserFacingError, getSafeErrorMessage } from "@/lib/format";
import {
  getStatusTabTriggerClass,
  getStatusTextClass,
} from "@/lib/status-colors";
import type {
  CsrReservationCounts,
  ReservationRecord,
} from "@/lib/reservations";
import {
  DECLINE_REASONS,
  RESERVATION_DATE_RANGES,
  filterReservationsByDateRange,
  formatDeclineReasonText,
  formatTime12Hour,
  type ReservationDateRangeKey,
} from "@/lib/reservations-shared";
import {
  ReservationStatusBadge,
  formatDateTimeLabel,
  formatShortDate,
} from "@/components/reservations/reservation-ui";
import { dispatchNotificationRefresh } from "@/components/notifications/notification-bell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SearchableCombobox } from "@/components/ui/searchable-combobox";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

type ReviewTab =
  | "pending_csr"
  | "waiting_ci"
  | "appealed"
  | "approved"
  | "declined";
type RequestTypeFilter = "all" | "Student" | "Clinical Instructor";

interface ReservationsReviewProps {
  initialReservations: ReservationRecord[];
  initialCounts: CsrReservationCounts;
  initialOfflineMode?: boolean;
}

export function ReservationsReview({
  initialReservations,
  initialCounts,
  initialOfflineMode = false,
}: ReservationsReviewProps) {
  const router = useRouter();
  const { isDesktop, isOnline } = useOfflineSync();
  const [reservations, setReservations] =
    useState<ReservationRecord[]>(initialReservations);
  const [counts, setCounts] = useState<CsrReservationCounts>(initialCounts);
  const [offlineSnapshot, setOfflineSnapshot] = useState(initialOfflineMode);
  const isOffline = offlineSnapshot || (isDesktop && !isOnline);
  const [dateRange, setDateRange] = useState<ReservationDateRangeKey>("all");
  const [activeTab, setActiveTab] = useState<ReviewTab>("pending_csr");
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<RequestTypeFilter>("all");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Slide-over Sheet state
  const [selected, setSelected] = useState<ReservationRecord | null>(null);
  const [csrRemarks, setCsrRemarks] = useState("");
  const [declineMode, setDeclineMode] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [declineContext, setDeclineContext] = useState("");
  const [cancelApprovedMode, setCancelApprovedMode] = useState(false);
  const [cancelApprovedReason, setCancelApprovedReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<
    "approve" | "decline" | "cancel_approved" | null
  >(null);

  const refreshReservations = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetch("/api/reservations", { cache: "no-store" });
      const data = (await response.json()) as {
        reservations?: ReservationRecord[];
        counts?: CsrReservationCounts;
        offline?: boolean;
        error?: string;
      };
      if (!response.ok || !data.reservations || !data.counts) {
        throw new UserFacingError(
          data.error ?? "Unable to load reservations right now."
        );
      }
      setReservations(data.reservations);
      setCounts(data.counts);
      setOfflineSnapshot(Boolean(data.offline));
      router.refresh();
    } catch (err) {
      setLoadError(
        getSafeErrorMessage(
          err,
          "Unable to load reservations right now. Please try again."
        )
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  const dateFilteredReservations = useMemo(
    () => filterReservationsByDateRange(reservations, dateRange),
    [reservations, dateRange]
  );

  const visibleCounts = useMemo<CsrReservationCounts>(() => {
    if (dateRange === "all" && counts.total === reservations.length) {
      return counts;
    }
    let pending_csr = 0;
    let waiting_ci = 0;
    let appealed = 0;
    let approved = 0;
    let declined = 0;
    for (const row of dateFilteredReservations) {
      if (row.status === "Pending CSR Review") pending_csr += 1;
      else if (row.status === "Pending CI Review") waiting_ci += 1;
      else if (row.status === "Appealed") appealed += 1;
      else if (row.status === "Approved" || row.status === "Fulfilled") approved += 1;
      else if (
        row.status === "CI Declined" ||
        row.status === "CSR Declined" ||
        row.status === "Cancelled" ||
        row.status === "Expired"
      ) {
        declined += 1;
      }
    }
    return {
      pending_csr,
      waiting_ci,
      appealed,
      approved,
      declined,
      total: dateFilteredReservations.length,
    };
  }, [dateFilteredReservations, dateRange, counts, reservations.length]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return dateFilteredReservations.filter((res) => {
      if (activeTab === "pending_csr" && res.status !== "Pending CSR Review") {
        return false;
      }
      if (activeTab === "waiting_ci" && res.status !== "Pending CI Review") {
        return false;
      }
      if (activeTab === "appealed" && res.status !== "Appealed") {
        return false;
      }
      if (
        activeTab === "approved" &&
        res.status !== "Approved" &&
        res.status !== "Fulfilled"
      ) {
        return false;
      }
      if (
        activeTab === "declined" &&
        res.status !== "CI Declined" &&
        res.status !== "CSR Declined" &&
        res.status !== "Cancelled" &&
        res.status !== "Expired"
      ) {
        return false;
      }

      if (typeFilter !== "all" && res.request_type !== typeFilter) {
        return false;
      }

      if (!q) return true;
      return (
        res.code.toLowerCase().includes(q) ||
        res.requester.full_name.toLowerCase().includes(q) ||
        res.requester.id_number.toLowerCase().includes(q) ||
        (res.instructor?.full_name.toLowerCase().includes(q) ?? false) ||
        (res.class_section?.toLowerCase().includes(q) ?? false) ||
        (res.procedure?.procedure_name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [dateFilteredReservations, activeTab, typeFilter, searchQuery]);

  function openReviewSheet(res: ReservationRecord) {
    setSelected(res);
    setCsrRemarks(res.csr_remarks ?? "");
    setDeclineMode(false);
    setDeclineReason("");
    setDeclineContext("");
    setCancelApprovedMode(false);
    setCancelApprovedReason("");
    setActionError(null);
  }

  async function handleCancelApproved() {
    if (!selected) return;
    if (!cancelApprovedMode) {
      setCancelApprovedMode(true);
      setActionError(null);
      return;
    }
    const cleanReason = cancelApprovedReason.trim();
    if (cleanReason.length < 5) {
      setActionError(
        "Enter a cancellation reason (at least 5 characters) to notify the borrower."
      );
      return;
    }
    setActionError(null);
    setSubmitting("cancel_approved");
    try {
      const response = await fetch(`/api/reservations/${selected.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: cleanReason }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setActionError(data.error ?? "Unable to cancel approved reservation.");
        return;
      }
      toast.success(
        `${selected.code} cancelled. Borrower has been notified.`
      );
      setSelected(null);
      setCancelApprovedMode(false);
      setCancelApprovedReason("");
      await refreshReservations();
      dispatchNotificationRefresh();
    } catch {
      setActionError("Network error while cancelling reservation.");
    } finally {
      setSubmitting(null);
    }
  }

  async function handleCsrDecision(decision: "approve" | "decline") {
    if (!selected) return;
    if (decision === "decline") {
      if (!declineMode) {
        setDeclineMode(true);
        setActionError(null);
        return;
      }
      if (!declineReason) {
        setActionError("Select a decline reason before declining.");
        return;
      }
      if (declineReason === "Others" && !declineContext.trim()) {
        setActionError("Enter a reason when selecting Others.");
        return;
      }
    }

    setActionError(null);
    setSubmitting(decision);

    try {
      const response = await fetch(
        `/api/reservations/${selected.id}/csr-review`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision,
            remarks: csrRemarks.trim() || null,
            decline_reason: decision === "decline" ? declineReason : null,
            decline_context:
              decision === "decline" ? declineContext.trim() || null : null,
          }),
        }
      );

      const data = (await response.json()) as {
        reservation?: ReservationRecord;
        error?: string;
      };

      if (!response.ok || !data.reservation) {
        setActionError(
          data.error ?? "Unable to record CSR Custodian review decision."
        );
        return;
      }

      toast.success(
        decision === "approve"
          ? `${selected.code} approved for counter release.`
          : `${selected.code} declined.`
      );
      setSelected(null);
      await refreshReservations();
      dispatchNotificationRefresh();
    } catch {
      setActionError("Network error while saving CSR review decision.");
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-[#18181B]">Reservations</h1>
            <Badge className="bg-[#FEF9C3] text-[#854D0E] tabular-nums hover:bg-[#FEF9C3]">
              {counts.pending_csr} Pending
            </Badge>
          </div>
          <p className="mt-0.5 text-sm text-[#52525B]">
            Verify endorsements, appeals, and faculty requests against live
            stock.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={() => void refreshReservations()}
          disabled={loading}
          className="h-9 border-[#CBD5E1] bg-white text-[#18181B]"
        >
          <RefreshCw
            className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </Button>
      </div>

      {isOffline ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] px-4 py-2.5 text-xs font-medium text-[#92400E]"
        >
          <div className="flex items-center gap-2">
            <CloudOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Offline mode: showing saved reservations from your last sync. You
              can claim approved bookings at the counter; approving, declining,
              or cancelling requests requires an internet connection.
            </span>
          </div>
        </div>
      ) : null}

      {/* Inline Hairline-Divided Metric Strip */}
      <Card className="border-[#CBD5E1] bg-white shadow-sm">
        <div className="grid grid-cols-2 divide-y divide-[#E2E8F0] sm:grid-cols-5 sm:divide-x sm:divide-y-0">
          <div className="p-4">
            <p className={`text-xs font-semibold ${getStatusTextClass("pending")}`}>
              Pending
            </p>
            <p className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass("pending")}`}>
              {visibleCounts.pending_csr}
            </p>
            <p className="mt-0.5 text-xs text-[#52525B]">
              Ready for CSR decision
            </p>
          </div>
          <div className="p-4">
            <p className={`text-xs font-semibold ${getStatusTextClass("waiting")}`}>
              Waiting
            </p>
            <p className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass("waiting")}`}>
              {visibleCounts.waiting_ci}
            </p>
            <p className="mt-0.5 text-xs text-[#52525B]">
              Waiting on instructor
            </p>
          </div>
          <div className="p-4">
            <p className={`text-xs font-semibold ${getStatusTextClass("pending")}`}>
              Appealed
            </p>
            <p className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass("pending")}`}>
              {visibleCounts.appealed}
            </p>
            <p className="mt-0.5 text-xs text-[#52525B]">
              Needs your review
            </p>
          </div>
          <div className="p-4">
            <p className={`text-xs font-semibold ${getStatusTextClass("approved")}`}>
              Approved
            </p>
            <p className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass("approved")}`}>
              {visibleCounts.approved}
            </p>
            <p className="mt-0.5 text-xs text-[#52525B]">
              Cleared for pickup
            </p>
          </div>
          <div className="p-4">
            <p className={`text-xs font-semibold ${getStatusTextClass("danger")}`}>
              Declined
            </p>
            <p className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass("danger")}`}>
              {visibleCounts.declined}
            </p>
            <p className="mt-0.5 text-xs text-[#52525B]">
              Closed without release
            </p>
          </div>
        </div>
      </Card>

      {/* Main Queue Card */}
      <Card className="border-[#CBD5E1] bg-white shadow-sm">
        <div className="space-y-4 border-b border-[#E2E8F0] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Tabs
              value={activeTab}
              onValueChange={(v) => setActiveTab(v as ReviewTab)}
            >
              <TabsList className="h-auto flex-wrap gap-1 bg-[#F4F4F5] p-1">
                <TabsTrigger
                  value="pending_csr"
                  className={`text-xs tabular-nums ${getStatusTabTriggerClass("pending")}`}
                >
                  Pending ({visibleCounts.pending_csr})
                </TabsTrigger>
                <TabsTrigger
                  value="waiting_ci"
                  className={`text-xs tabular-nums ${getStatusTabTriggerClass("waiting")}`}
                >
                  Waiting ({visibleCounts.waiting_ci})
                </TabsTrigger>
                <TabsTrigger
                  value="appealed"
                  className={`text-xs tabular-nums ${getStatusTabTriggerClass("pending")}`}
                >
                  Appealed ({visibleCounts.appealed})
                </TabsTrigger>
                <TabsTrigger
                  value="approved"
                  className={`text-xs tabular-nums ${getStatusTabTriggerClass("approved")}`}
                >
                  Approved ({visibleCounts.approved})
                </TabsTrigger>
                <TabsTrigger
                  value="declined"
                  className={`text-xs tabular-nums ${getStatusTabTriggerClass("danger")}`}
                >
                  Declined ({visibleCounts.declined})
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <search className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:flex-initial">
              <div className="relative w-full sm:w-64">
                <label htmlFor="csr-reservations-search" className="sr-only">
                  Filter reservations by request ID, requester, CI, or procedure
                </label>
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#52525B]"
                  aria-hidden="true"
                />
                <Input
                  id="csr-reservations-search"
                  name="q"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by requester, CI, or #RES..."
                  className="h-9 border-[#CBD5E1] bg-white pl-9 text-sm"
                />
              </div>

              <label htmlFor="csr-date-range-filter" className="sr-only">
                Filter by date range
              </label>
              <select
                id="csr-date-range-filter"
                value={dateRange}
                onChange={(e) =>
                  setDateRange(e.target.value as ReservationDateRangeKey)
                }
                className="h-9 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#18181B]"
              >
                {RESERVATION_DATE_RANGES.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <label htmlFor="csr-request-type-filter" className="sr-only">
                Filter by request type
              </label>
              <select
                id="csr-request-type-filter"
                value={typeFilter}
                onChange={(e) =>
                  setTypeFilter(e.target.value as RequestTypeFilter)
                }
                className="h-9 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#18181B]"
              >
                <option value="all">All Requesters</option>
                <option value="Student">Student Requests</option>
                <option value="Clinical Instructor">CI Class Requests</option>
              </select>
            </search>
          </div>
        </div>

        {loadError ? (
          <div
            role="alert"
            className="m-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-[#FEE2E2] p-4 text-sm text-[#991B1B]"
          >
            <span>{loadError}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void refreshReservations()}
              className="border-red-300 bg-white text-[#991B1B]"
            >
              Retry
            </Button>
          </div>
        ) : null}

        {loading && reservations.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-[#52525B]">
            <Loader2 className="h-4 w-4 animate-spin text-[#006CA7]" />
            <span>Loading reservation queue...</span>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="p-10 text-center">
            <ClipboardList
              className="mx-auto h-7 w-7 text-[#52525B]"
              aria-hidden="true"
            />
            <p className="mt-2 text-sm font-semibold text-[#18181B]">
              No reservations in this view
            </p>
            <p className="mt-1 text-xs text-[#52525B]">
              Switch tabs or adjust your search filter to inspect other
              requests.
            </p>
          </div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Reservations review table"
            className="overflow-x-auto"
          >
            <Table>
              <TableHeader className="bg-[#F8FAFC]">
                <TableRow>
                  <TableHead className="w-[105px] text-xs font-semibold text-[#52525B]">
                    ID
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-[#52525B]">
                    Borrower
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-[#52525B]">
                    Items
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-[#52525B]">
                    Instructor
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-[#52525B]">
                    Schedule
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-[#52525B]">
                    Stock
                  </TableHead>
                  <TableHead className="text-right text-xs font-semibold text-[#52525B]">
                    Action
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRows.map((res) => (
                  <TableRow key={res.id} className="hover:bg-[#F8FAFC]">
                    <TableCell className="align-top font-mono text-xs font-bold text-[#005C8A] tabular-nums">
                      <div>{res.code}</div>
                      <div className="mt-1">
                        <ReservationStatusBadge status={res.status} />
                      </div>
                    </TableCell>
                    <TableCell className="align-top">
                      <p className="text-sm font-semibold text-[#18181B]">
                        {res.requester.full_name}
                      </p>
                      <p className="text-xs text-[#52525B] tabular-nums">
                        {res.request_type === "Student"
                          ? `Student · Level ${res.requester.year_level ?? "-"} · ${res.requester.id_number}`
                          : `CI · ${res.class_section ?? "Block Request"}`}
                      </p>
                    </TableCell>
                    <TableCell className="align-top">
                      <p className="text-sm font-medium text-[#18181B]">
                        {res.procedure?.procedure_name ??
                          "Ad-Hoc Apparatus Request"}
                      </p>
                      <p className="text-xs text-[#52525B] tabular-nums">
                        {pluralize(res.items.length, "item")} &bull; {res.total_quantity}{" "}
                        units &bull;{" "}
                        {res.procedure ? "Bundle" : "Individual"}
                      </p>
                    </TableCell>
                    <TableCell className="align-top text-xs">
                      {res.request_type === "Clinical Instructor" ? (
                        <Badge className="bg-[#E7F2F8] text-[#005C8A] hover:bg-[#E7F2F8]">
                          Direct CI
                        </Badge>
                      ) : (
                        <div className="space-y-0.5">
                          <p className="font-semibold text-[#18181B]">
                            {res.instructor?.full_name ?? "Assigned CI"}
                          </p>
                          <p className="text-[#52525B]">
                            {res.status === "Pending CI Review"
                              ? "Awaiting CI"
                              : res.status === "CI Declined"
                                ? "CI Declined"
                                : !res.ci_reviewed_at
                                  ? "CSR Override"
                                  : "CI Endorsed"}
                          </p>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="align-top text-xs text-[#3F4756] tabular-nums">
                      <p className="font-medium text-[#18181B]">
                        {formatShortDate(res.reserved_date)}
                      </p>
                      <p>{res.time_slot}</p>
                      {res.return_date ? (
                        <p className="text-[11px] text-[#005C8A]">
                          Return {formatShortDate(res.return_date)}
                          {res.return_time
                            ? `, ${formatTime12Hour(res.return_time)}`
                            : ""}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell className="align-top">
                      {res.stock_sufficient ? (
                        <Badge className="bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]">
                          All Ready
                        </Badge>
                      ) : (
                        <Badge className="bg-[#FEE2E2] text-[#991B1B] tabular-nums hover:bg-[#FEE2E2]">
                          {res.shortfall_count} Shortfall
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right align-top">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        {res.status === "Approved" ? (
                          <Link
                            href={`/admin/checkout?reservation=${res.id}`}
                            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#0070A8] px-2.5 text-xs font-semibold text-white hover:bg-[#005C8A]"
                          >
                            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Claim</span>
                          </Link>
                        ) : null}
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => openReviewSheet(res)}
                          variant={
                            res.status === "Pending CSR Review"
                              ? "default"
                              : "outline"
                          }
                          className={
                            res.status === "Pending CSR Review" ||
                            res.status === "Appealed"
                              ? "h-8 bg-[#0070A8] px-3 text-xs font-semibold text-white hover:bg-[#005C8A]"
                              : res.status === "Pending CI Review" ||
                                  res.status === "CI Declined"
                                ? "h-8 border-[#FDE68A] bg-[#FEF3C7]/60 px-3 text-xs font-semibold text-[#92400E] hover:bg-[#FEF3C7]"
                                : "h-8 border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#005C8A]"
                          }
                        >
                          {res.status === "Pending CSR Review" ||
                          res.status === "Appealed"
                            ? isOffline
                              ? "View"
                              : "Review"
                            : res.status === "Pending CI Review" ||
                                res.status === "CI Declined"
                              ? isOffline
                                ? "View"
                                : "Override"
                              : "View"}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      {/* CSR Slide-Over Review Sheet */}
      <Sheet
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 border-l border-[#CBD5E1] bg-[#F8FAFC] p-0 sm:max-w-lg"
        >
          {selected ? (
            <>
              <SheetHeader className="border-b border-[#CBD5E1] bg-white px-6 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
                  <div>
                    <SheetTitle className="text-lg font-bold text-[#18181B]">
                      Review {selected.code}
                    </SheetTitle>
                    <SheetDescription className="text-xs text-[#52525B]">
                      {selected.request_type === "Student"
                        ? "Student Request"
                        : "Clinical Instructor Class Request"}{" "}
                      &bull; {selected.status}
                    </SheetDescription>
                  </div>
                  <Badge className="bg-[#E7F2F8] text-[#005C8A] hover:bg-[#E7F2F8]">
                    {selected.status === "Pending CSR Review"
                      ? "Final CSR Review"
                      : selected.status}
                  </Badge>
                </div>
              </SheetHeader>

              <div className="flex-1 space-y-4 overflow-y-auto p-6">
                {actionError ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-[#FEE2E2] p-3 text-xs font-medium text-[#991B1B]"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{actionError}</span>
                  </div>
                ) : null}

                {/* Requester & Schedule Summary */}
                <div className="space-y-2 rounded-xl border border-[#CBD5E1] bg-white p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#18181B]">
                        {selected.requester.full_name}
                      </p>
                      <p className="text-[#52525B] tabular-nums">
                        {selected.requester.id_number} &bull;{" "}
                        {selected.request_type === "Student"
                          ? `BS Nursing Level ${selected.requester.year_level ?? "-"}`
                          : selected.class_section ?? "Block"}
                      </p>
                    </div>
                    <Badge
                      className={
                        selected.requester.status === "Clearance Freeze"
                          ? "bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]"
                          : "bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]"
                      }
                    >
                      {selected.requester.status}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-2 border-t border-[#E2E8F0] pt-2.5">
                    <div>
                      <span className="text-[#52525B]">Procedure / Kit</span>
                      <p className="font-semibold text-[#18181B]">
                        {selected.procedure?.procedure_name ??
                          "Ad-Hoc Equipment Request"}
                      </p>
                    </div>
                    <div>
                      <span className="text-[#52525B]">Pickup Slot</span>
                      <p className="font-semibold text-[#18181B] tabular-nums">
                        {formatShortDate(selected.reserved_date)} &bull;{" "}
                        {selected.time_slot}
                      </p>
                      {selected.return_date ? (
                        <p className="mt-0.5 text-[11px] font-medium text-[#005C8A] tabular-nums">
                          Target return: {formatShortDate(selected.return_date)}
                          {selected.return_time
                            ? ` at ${formatTime12Hour(selected.return_time)}`
                            : ""}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  {selected.request_notes ? (
                    <div className="mt-3 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-2.5 text-xs text-[#3F4756]">
                      <strong className="text-[#18181B]">Class Notes:</strong>{" "}
                      {selected.request_notes}
                    </div>
                  ) : null}
                </div>

                {/* CI Endorsement / Direct Routing Card */}
                {selected.request_type === "Student" ? (
                  <div className="rounded-xl border border-[#FDE68A] bg-[#FEF3C7]/60 p-4 text-xs text-[#92400E]">
                    <p className="font-bold">
                      CI Endorsement (
                      {selected.instructor?.full_name ?? "Assigned CI"})
                    </p>
                    <p className="mt-0.5 text-[11px] opacity-90">
                      {selected.ci_reviewed_at
                        ? `Reviewed ${formatDateTimeLabel(selected.ci_reviewed_at)}`
                        : "Pending Clinical Instructor review"}
                    </p>
                    <p className="mt-1.5 text-xs text-[#18181B]">
                      {selected.ci_remarks
                        ? `“${selected.ci_remarks}”`
                        : "No remarks provided by Clinical Instructor."}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#BAE6FD] bg-[#E7F2F8] p-4 text-xs text-[#005C8A]">
                    <p className="font-bold">
                      Direct Clinical Instructor Class Request
                    </p>
                    <p className="mt-1">
                      Block:{" "}
                      <strong>{selected.class_section ?? "-"}</strong>. Sent
                      directly to the CSR Custodian for block approval.
                    </p>
                  </div>
                )}

                {/* Stock Sufficiency Check */}
                <div className="rounded-xl border border-[#CBD5E1] bg-white p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#3F4756]">
                      Stock Sufficiency Check
                    </p>
                    {selected.stock_sufficient ? (
                      <Badge className="bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]">
                        All {selected.items.length} items available
                      </Badge>
                    ) : (
                      <Badge className="bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]">
                        {selected.shortfall_count} item shortfall
                      </Badge>
                    )}
                  </div>

                  <p className="mt-1 text-[11px] text-[#52525B]">
                    Compares requested quantities against live CSR available
                    stock minus already-approved bookings on{" "}
                    {formatShortDate(selected.reserved_date)}.
                  </p>

                  <div className="mt-3 divide-y divide-[#E2E8F0] text-xs">
                    {selected.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-[#18181B]">
                            {item.item_name}
                          </p>
                          <p className="text-[11px] text-[#52525B] tabular-nums">
                            {item.projected_available} available for this date
                            {!item.sufficient
                              ? ` (${item.available_quantity} in stock, ${item.committed_same_day} already reserved)`
                              : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-bold text-[#18181B] tabular-nums">
                            Req {item.quantity}
                          </span>
                          <Badge
                            className={
                              item.sufficient
                                ? "bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]"
                                : "bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]"
                            }
                          >
                            {item.sufficient ? "OK" : "Short"}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Preserved Decline Reason & Student Appeal Details */}
                {formatDeclineReasonText(
                  selected.decline_reason,
                  selected.decline_context
                ) ? (
                  <div className="rounded-xl border border-red-200 bg-[#FEE2E2]/70 p-4 text-xs text-[#991B1B]">
                    <p className="font-bold">
                      Previous Decline Reason
                      {selected.declined_by?.full_name
                        ? ` (${selected.declined_by.full_name})`
                        : ""}
                    </p>
                    <p className="mt-1 font-medium text-[#18181B]">
                      {selected.decline_reason ?? "Declined"}
                    </p>
                    {selected.decline_context ? (
                      <p className="mt-0.5 text-[#3F4756]">
                        {selected.decline_context}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {selected.appeal_message ? (
                  <div className="rounded-xl border border-[#FDE68A] bg-[#FEF9C3] p-4 text-xs text-[#854D0E]">
                    <p className="font-bold">
                      Student Appeal Message
                      {selected.appealed_at
                        ? ` (${formatDateTimeLabel(selected.appealed_at)})`
                        : ""}
                    </p>
                    <p className="mt-1 text-[#18181B]">
                      {selected.appeal_message}
                    </p>
                  </div>
                ) : null}

                {/* CSR Final Decision, Override, or Audit View */}
                {selected.status === "Pending CSR Review" ||
                selected.status === "Pending CI Review" ||
                selected.status === "CI Declined" ||
                selected.status === "Appealed" ? (
                  <div className="space-y-3">
                    {selected.status === "Pending CI Review" ||
                    selected.status === "CI Declined" ? (
                      <div className="flex items-start gap-2 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] p-3.5 text-xs text-[#92400E]">
                        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                          {selected.status === "Pending CI Review"
                            ? "Clinical Instructor verification is still pending. As CSR Custodian, you may override CI verification and approve or decline this request directly."
                            : "This request was declined by the Clinical Instructor. As CSR Custodian, you may override CI verification to approve or finalize this request."}
                        </span>
                      </div>
                    ) : null}

                    {declineMode ? (
                      <div className="space-y-3 rounded-xl border border-red-200 bg-[#FEF2F2] p-4">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-[#991B1B]">
                            Decline Request
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setDeclineMode(false);
                              setDeclineReason("");
                              setDeclineContext("");
                              setActionError(null);
                            }}
                            className="text-xs font-semibold text-[#52525B] hover:underline"
                          >
                            Cancel decline
                          </button>
                        </div>

                        <div className="space-y-1.5">
                          <label
                            htmlFor="csr-decline-reason"
                            className="block text-xs font-semibold text-[#3F4756]"
                          >
                            Decline Reason <span className="text-[#991B1B]">*</span>
                          </label>
                          <SearchableCombobox
                            id="csr-decline-reason"
                            name="decline_reason"
                            value={declineReason}
                            onChange={(val) => {
                              setDeclineReason(val);
                              setActionError(null);
                            }}
                            placeholder="None (select a reason)..."
                            searchPlaceholder="Search reason..."
                            emptyMessage="No matching reason."
                            options={DECLINE_REASONS.map((reason) => ({
                              value: reason,
                              label: reason,
                            }))}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label
                            htmlFor="csr-decline-context"
                            className="block text-xs font-semibold text-[#3F4756]"
                          >
                            Additional Context{" "}
                            {declineReason === "Others" ? (
                              <span className="text-[#991B1B]">*</span>
                            ) : (
                              "(optional)"
                            )}
                          </label>
                          <textarea
                            id="csr-decline-context"
                            name="decline_context"
                            rows={3}
                            maxLength={1000}
                            required={declineReason === "Others"}
                            value={declineContext}
                            onChange={(e) => {
                              setDeclineContext(e.target.value);
                              setActionError(null);
                            }}
                            placeholder={
                              declineReason === "Others"
                                ? "Explain why this request is being declined..."
                                : "Add more details or context for the borrower..."
                            }
                            className="w-full rounded-lg border border-[#CBD5E1] bg-white p-3 text-sm text-[#18181B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7]"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-[#CBD5E1] bg-white p-4">
                        <label
                          htmlFor="csr-remarks"
                          className="block text-xs font-semibold text-[#3F4756]"
                        >
                          CSR Custodian Remarks (optional)
                        </label>
                        <textarea
                          id="csr-remarks"
                          name="csr_remarks"
                          rows={3}
                          maxLength={1000}
                          value={csrRemarks}
                          onChange={(e) => setCsrRemarks(e.target.value)}
                          placeholder={
                            selected.status === "Pending CI Review" ||
                            selected.status === "CI Declined"
                              ? "e.g., Override authorized at CSR desk for scheduled RLE return demonstration."
                              : "e.g., Kit staged at Counter Window 1. Present Personal Identity QR upon pickup."
                          }
                          className="mt-2 w-full rounded-lg border border-[#CBD5E1] bg-white p-3 text-sm text-[#18181B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7]"
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5 rounded-xl border border-[#CBD5E1] bg-white p-4 text-xs">
                    <p className="font-bold text-[#18181B]">
                      CSR Custodian Decision
                    </p>
                    <p className="text-[#52525B]">
                      Processed by:{" "}
                      {selected.approved_by?.full_name ?? "CSR Custodian"} &bull;{" "}
                      {formatDateTimeLabel(selected.csr_reviewed_at)}
                    </p>
                    {selected.csr_remarks ? (
                      <p className="rounded-lg bg-[#E7F2F8] p-2.5 text-[#005C8A]">
                        <strong>CSR Remarks:</strong> {selected.csr_remarks}
                      </p>
                    ) : null}
                    {selected.status === "Approved" && cancelApprovedMode ? (
                      <div className="mt-3 space-y-2 rounded-lg border border-red-200 bg-[#FEE2E2]/50 p-3">
                        <label
                          htmlFor="cancel-approved-reason"
                          className="block text-xs font-semibold text-[#991B1B]"
                        >
                          Cancellation Reason (sent to borrower)
                        </label>
                        <textarea
                          id="cancel-approved-reason"
                          rows={3}
                          value={cancelApprovedReason}
                          onChange={(e) =>
                            setCancelApprovedReason(e.target.value)
                          }
                          placeholder="Explain why this approved reservation is being cancelled..."
                          className="w-full rounded-lg border border-red-200 bg-white p-2.5 text-xs text-[#18181B]"
                        />
                      </div>
                    ) : null}
                  </div>
                )}
              </div>

              {selected.status === "Approved" ? (
                <SheetFooter className="border-t border-[#CBD5E1] bg-white px-6 py-4">
                  <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`/admin/checkout?reservation=${selected.id}`}
                      className="inline-flex h-10 items-center gap-2 rounded-md bg-[#0070A8] px-4 text-sm font-semibold text-white hover:bg-[#005C8A]"
                    >
                      <QrCode className="h-4 w-4" aria-hidden="true" />
                      <span>Claim at Counter</span>
                    </Link>

                    <div className="flex items-center gap-2">
                      {cancelApprovedMode ? (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={submitting !== null}
                          onClick={() => {
                            setCancelApprovedMode(false);
                            setActionError(null);
                          }}
                        >
                          Back
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        disabled={submitting !== null || isOffline}
                        title={
                          isOffline
                            ? "Reconnect to the internet to cancel approved reservations."
                            : undefined
                        }
                        onClick={() => void handleCancelApproved()}
                        className="h-10 bg-[#B91C1C] text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                      >
                        {submitting === "cancel_approved" ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <XCircle className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span>
                          {cancelApprovedMode
                            ? "Confirm Cancellation"
                            : "Cancel Approval"}
                        </span>
                      </Button>
                    </div>
                  </div>
                </SheetFooter>
              ) : selected.status === "Pending CSR Review" ||
              selected.status === "Pending CI Review" ||
              selected.status === "CI Declined" ||
              selected.status === "Appealed" ? (
                <SheetFooter className="border-t border-[#CBD5E1] bg-white px-6 py-4">
                  {isOffline ? (
                    <div className="flex w-full flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-[#92400E]">
                        Reconnect to approve or decline this request.
                      </p>
                      <Link
                        href="/admin/checkout"
                        className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#005C8A] hover:bg-[#F8FAFC]"
                      >
                        <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Manual Checkout</span>
                      </Link>
                    </div>
                  ) : (
                    <div className="grid w-full grid-cols-2 gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={submitting !== null}
                        onClick={() => void handleCsrDecision("decline")}
                        className={
                          declineMode
                            ? "h-10 border-[#991B1B] bg-[#991B1B] text-sm font-semibold text-white hover:bg-red-800"
                            : "h-10 border-red-200 bg-white text-sm font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
                        }
                      >
                        {submitting === "decline" ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <XCircle className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span>
                          {declineMode
                            ? "Confirm"
                            : selected.status === "Pending CSR Review" ||
                                selected.status === "Appealed"
                              ? "Decline"
                              : "Override"}
                        </span>
                      </Button>
                      <Button
                        type="button"
                        disabled={submitting !== null}
                        onClick={() => void handleCsrDecision("approve")}
                        className="h-10 bg-[#0070A8] text-sm font-semibold text-white hover:bg-[#005C8A]"
                      >
                        {submitting === "approve" ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span>
                          {selected.status === "Pending CSR Review" ||
                          selected.status === "Appealed"
                            ? "Approve"
                            : "Approve"}
                        </span>
                      </Button>
                    </div>
                  )}
                </SheetFooter>
              ) : null}
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
