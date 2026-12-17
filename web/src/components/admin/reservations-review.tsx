"use client";

import React, { useCallback, useMemo, useState } from "react";
import { pluralize } from "@/lib/format";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { UserFacingError, getSafeErrorMessage } from "@/lib/format";
import type {
  CsrReservationCounts,
  ReservationRecord,
} from "@/lib/reservations";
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

type ReviewTab = "pending_csr" | "waiting_ci" | "approved" | "declined";
type RequestTypeFilter = "all" | "Student" | "Clinical Instructor";

interface ReservationsReviewProps {
  initialReservations: ReservationRecord[];
  initialCounts: CsrReservationCounts;
}

export function ReservationsReview({
  initialReservations,
  initialCounts,
}: ReservationsReviewProps) {
  const router = useRouter();
  const [reservations, setReservations] =
    useState<ReservationRecord[]>(initialReservations);
  const [counts, setCounts] = useState<CsrReservationCounts>(initialCounts);
  const [activeTab, setActiveTab] = useState<ReviewTab>("pending_csr");
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<RequestTypeFilter>("all");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Slide-over Sheet state
  const [selected, setSelected] = useState<ReservationRecord | null>(null);
  const [csrRemarks, setCsrRemarks] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<"approve" | "decline" | null>(
    null
  );

  const refreshReservations = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetch("/api/reservations", { cache: "no-store" });
      const data = (await response.json()) as {
        reservations?: ReservationRecord[];
        counts?: CsrReservationCounts;
        error?: string;
      };
      if (!response.ok || !data.reservations || !data.counts) {
        throw new UserFacingError(
          data.error ?? "Unable to load reservations right now."
        );
      }
      setReservations(data.reservations);
      setCounts(data.counts);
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

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return reservations.filter((res) => {
      if (activeTab === "pending_csr" && res.status !== "Pending CSR Review") {
        return false;
      }
      if (activeTab === "waiting_ci" && res.status !== "Pending CI Review") {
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
        res.status !== "Cancelled"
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
  }, [reservations, activeTab, typeFilter, searchQuery]);

  function openReviewSheet(res: ReservationRecord) {
    setSelected(res);
    setCsrRemarks(res.csr_remarks ?? "");
    setActionError(null);
  }

  async function handleCsrDecision(decision: "approve" | "decline") {
    if (!selected) return;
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
            <h1 className="text-2xl font-bold text-[#18181B]">
              Reservations Review &amp; Two-Tier Approval
            </h1>
            <Badge className="bg-[#E7F2F8] text-[#005C8A] tabular-nums hover:bg-[#E7F2F8]">
              {counts.pending_csr} Pending CSR Review
            </Badge>
          </div>
          <p className="mt-0.5 text-sm text-[#52525B]">
            Verify Clinical Instructor endorsements and direct faculty class
            requests against live Central Supply Room stock.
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
          <span>Refresh Queue</span>
        </Button>
      </div>

      {/* Inline Hairline-Divided Metric Strip */}
      <Card className="border-[#CBD5E1] bg-white shadow-sm">
        <div className="grid grid-cols-2 divide-y divide-[#E2E8F0] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="p-4">
            <p className="text-xs font-medium text-[#52525B]">
              Pending CSR Review
            </p>
            <p className="mt-1 text-2xl font-bold text-[#005C8A] tabular-nums">
              {counts.pending_csr}
            </p>
            <p className="mt-0.5 text-xs text-[#52525B]">
              Ready for CSR Custodian decision
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-[#52525B]">
              Waiting on CI
            </p>
            <p className="mt-1 text-2xl font-bold text-[#92400E] tabular-nums">
              {counts.waiting_ci}
            </p>
            <p className="mt-0.5 text-xs text-[#52525B]">
              Waiting for Clinical Instructor endorsement
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-[#52525B]">
              Approved
            </p>
            <p className="mt-1 text-2xl font-bold text-[#166534] tabular-nums">
              {counts.approved}
            </p>
            <p className="mt-0.5 text-xs text-[#52525B]">
              Cleared for desk release
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-[#52525B]">
              Declined / Cancelled
            </p>
            <p className="mt-1 text-2xl font-bold text-[#991B1B] tabular-nums">
              {counts.declined}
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
                  className="text-xs font-semibold tabular-nums data-active:bg-white data-active:text-[#005C8A]"
                >
                  Pending CSR Review ({counts.pending_csr})
                </TabsTrigger>
                <TabsTrigger
                  value="waiting_ci"
                  className="text-xs font-semibold tabular-nums data-active:bg-white data-active:text-[#92400E]"
                >
                  Waiting on CI ({counts.waiting_ci})
                </TabsTrigger>
                <TabsTrigger
                  value="approved"
                  className="text-xs font-semibold tabular-nums data-active:bg-white data-active:text-[#166534]"
                >
                  Approved ({counts.approved})
                </TabsTrigger>
                <TabsTrigger
                  value="declined"
                  className="text-xs font-semibold tabular-nums data-active:bg-white data-active:text-[#991B1B]"
                >
                  Declined ({counts.declined})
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
                    Req ID
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-[#52525B]">
                    Requester
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-[#52525B]">
                    Procedure / Items
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-[#52525B]">
                    CI Review
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-[#52525B]">
                    Slot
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
                          res.status === "Pending CSR Review"
                            ? "h-8 bg-[#0070A8] px-3 text-xs font-semibold text-white hover:bg-[#005C8A]"
                            : res.status === "Pending CI Review" ||
                                res.status === "CI Declined"
                              ? "h-8 border-[#FDE68A] bg-[#FEF3C7]/60 px-3 text-xs font-semibold text-[#92400E] hover:bg-[#FEF3C7]"
                              : "h-8 border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#005C8A]"
                        }
                      >
                        {res.status === "Pending CSR Review"
                          ? "Review"
                          : res.status === "Pending CI Review" ||
                              res.status === "CI Declined"
                            ? "Override / Review"
                            : "Inspect"}
                      </Button>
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
                    </div>
                  </div>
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

                {/* CSR Final Decision, Override, or Audit View */}
                {selected.status === "Pending CSR Review" ||
                selected.status === "Pending CI Review" ||
                selected.status === "CI Declined" ? (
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
                  </div>
                )}
              </div>

              {selected.status === "Pending CSR Review" ||
              selected.status === "Pending CI Review" ||
              selected.status === "CI Declined" ? (
                <SheetFooter className="border-t border-[#CBD5E1] bg-white px-6 py-4">
                  <div className="grid w-full grid-cols-2 gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={submitting !== null}
                      onClick={() => void handleCsrDecision("decline")}
                      className="h-10 border-red-200 bg-white text-sm font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
                    >
                      {submitting === "decline" ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>
                        {selected.status === "Pending CSR Review"
                          ? "Decline"
                          : "Decline (Override)"}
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
                        {selected.status === "Pending CSR Review"
                          ? "Approve Reservation"
                          : "Approve (Override CI)"}
                      </span>
                    </Button>
                  </div>
                </SheetFooter>
              ) : null}
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
