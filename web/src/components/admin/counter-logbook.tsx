"use client";

import React, { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Boxes,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Download,
  Loader2,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { UserFacingError, getSafeErrorMessage, pluralize } from "@/lib/format";
import {
  getStatusPillButtonClass,
  getStatusTextClass,
  type SemanticTone,
} from "@/lib/status-colors";
import type {
  BorrowingTransactionRecord,
  ClearanceHoldRecord,
  CounterLogbookMetrics,
} from "@/lib/borrowings";
import {
  BorrowerStandingBadge,
  BorrowingStatusBadge,
} from "@/components/admin/borrowing-status-badge";
import { formatDateTimeLabel } from "@/components/reservations/reservation-ui";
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
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type StatusFilter =
  | "all"
  | "Borrowed"
  | "Overdue"
  | "Damaged Hold"
  | "Returned"
  | "Clearance Frozen";

type BorrowerTypeFilter =
  | "all"
  | "Nursing Student"
  | "Clinical Instructor"
  | "Walk-In";

interface CounterLogbookProps {
  initialBorrowings: BorrowingTransactionRecord[];
  initialMetrics: CounterLogbookMetrics;
  initialClearanceHolds: ClearanceHoldRecord[];
  lowStockCount: number;
  pendingReservationsCount: number;
  activeTermLabel: string | null;
}

export function CounterLogbook({
  initialBorrowings,
  initialMetrics,
  initialClearanceHolds,
  lowStockCount,
  pendingReservationsCount,
  activeTermLabel,
}: CounterLogbookProps) {
  const router = useRouter();
  const [borrowings, setBorrowings] =
    useState<BorrowingTransactionRecord[]>(initialBorrowings);
  const [metrics, setMetrics] = useState<CounterLogbookMetrics>(initialMetrics);
  const [clearanceHolds, setClearanceHolds] = useState<ClearanceHoldRecord[]>(
    initialClearanceHolds
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [typeFilter, setTypeFilter] = useState<BorrowerTypeFilter>("all");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedTx, setSelectedTx] =
    useState<BorrowingTransactionRecord | null>(null);
  const [clearanceSheetOpen, setClearanceSheetOpen] = useState(false);
  const [liftingKey, setLiftingKey] = useState<string | null>(null);

  const refreshLogbook = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetch("/api/admin/borrowings?refresh=1", {
        cache: "no-store",
      });
      const data = (await response.json()) as {
        borrowings?: BorrowingTransactionRecord[];
        metrics?: CounterLogbookMetrics;
        clearanceHolds?: ClearanceHoldRecord[];
        error?: string;
      };
      if (
        !response.ok ||
        !data.borrowings ||
        !data.metrics ||
        !data.clearanceHolds
      ) {
        throw new UserFacingError(
          data.error ?? "Unable to refresh digital logbook."
        );
      }
      setBorrowings(data.borrowings);
      setMetrics(data.metrics);
      setClearanceHolds(data.clearanceHolds);
      router.refresh();
    } catch (err) {
      setLoadError(
        getSafeErrorMessage(
          err,
          "Unable to refresh the Counter Logbook. Please try again."
        )
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  const filteredBorrowings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return borrowings.filter((tx) => {
      if (statusFilter === "Clearance Frozen") {
        if (tx.borrower_status !== "Clearance Freeze") return false;
      } else if (statusFilter !== "all" && tx.status !== statusFilter) {
        return false;
      }

      if (typeFilter !== "all" && tx.borrower_type !== typeFilter) {
        return false;
      }

      if (!q) return true;
      const itemHit = tx.items.some(
        (i) =>
          i.item_name.toLowerCase().includes(q) ||
          i.sku_code.toLowerCase().includes(q)
      );
      return (
        tx.code.toLowerCase().includes(q) ||
        (tx.reservation_code?.toLowerCase().includes(q) ?? false) ||
        tx.borrower_name.toLowerCase().includes(q) ||
        tx.borrower_id_number.toLowerCase().includes(q) ||
        (tx.procedure_name?.toLowerCase().includes(q) ?? false) ||
        itemHit
      );
    });
  }, [borrowings, statusFilter, typeFilter, searchQuery]);

  async function handleQuickLiftFreeze(hold: ClearanceHoldRecord) {
    setLiftingKey(hold.key);
    try {
      const response = await fetch("/api/admin/clearance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target_type: hold.target_type,
          target_id: hold.target_id,
          status: "Active",
          settle_holds: true,
        }),
      });
      const data = (await response.json()) as {
        holds?: ClearanceHoldRecord[];
        error?: string;
      };
      if (!response.ok) {
        toast.error(data.error ?? "Unable to lift clearance freeze.");
        return;
      }
      toast.success(`Clearance Freeze lifted for ${hold.full_name}.`);
      await refreshLogbook();
    } catch {
      toast.error("Network error while lifting clearance freeze.");
    } finally {
      setLiftingKey(null);
    }
  }

  const returnedCount = useMemo(
    () => borrowings.filter((b) => b.status === "Returned").length,
    [borrowings]
  );

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-[#18181B]">Logbook</h1>
          <p className="mt-0.5 text-sm text-[#52525B]">
            Live borrowings, releases, overdue returns, and holds.
          </p>
          {activeTermLabel ? (
            <p className="mt-0.5 text-sm text-[#52525B] tabular-nums">
              {activeTermLabel}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => void refreshLogbook()}
            disabled={loading}
            className="h-9 border-[#CBD5E1] bg-white text-xs font-semibold text-[#3F4756]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setClearanceSheetOpen(true)}
            className={`h-9 text-xs font-semibold tabular-nums ${
              metrics.clearance_freezes > 0
                ? "border-red-200 bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FECACA]"
                : "border-[#CBD5E1] bg-white text-[#3F4756]"
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Holds ({metrics.clearance_freezes})</span>
          </Button>
          <a
            href={`/api/admin/borrowings/export?status=${encodeURIComponent(statusFilter)}&borrowerType=${encodeURIComponent(typeFilter)}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#005C8A] transition-colors hover:bg-[#E7F2F8] print:hidden"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Excel</span>
          </a>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            className="h-9 border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#18181B] hover:bg-[#F4F4F5] print:hidden"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print</span>
          </Button>
          <Link
            href="/admin/returns"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-xs font-semibold text-[#18181B] transition-colors hover:bg-[#F4F4F5]"
          >
            <ClipboardCheck className="h-4 w-4 text-[#006CA7]" />
            <span>Returns</span>
          </Link>
          <Link
            href="/admin/checkout"
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0070A8] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#005C8A]"
          >
            <QrCode className="h-4 w-4" />
            <span>Checkout</span>
          </Link>
        </div>
      </div>

      {/* Inline Hairline-Divided 4-Metric Strip */}
      <Card className="border-[#CBD5E1] bg-white shadow-sm">
        <div className="grid grid-cols-2 divide-y divide-[#E2E8F0] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          {(() => {
            const overdueTone: SemanticTone =
              metrics.overdue_returns > 0 ? "danger" : "approved";
            const frozenTone: SemanticTone =
              metrics.clearance_freezes > 0 ? "danger" : "approved";
            return (
              <>
                <div className="p-4">
                  <p
                    className={`text-xs font-semibold ${getStatusTextClass("active")}`}
                  >
                    Active
                  </p>
                  <p
                    className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass("active")}`}
                  >
                    {metrics.active_borrowings}
                  </p>
                  <p className="mt-0.5 text-xs text-[#52525B] tabular-nums">
                    {pluralize(metrics.active_units_out, "unit")} currently out
                  </p>
                </div>

                <div className="p-4">
                  <p
                    className={`text-xs font-semibold ${getStatusTextClass(overdueTone)}`}
                  >
                    Overdue
                  </p>
                  <p
                    className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass(overdueTone)}`}
                  >
                    {metrics.overdue_returns}
                  </p>
                  <p className="mt-0.5 text-xs text-[#52525B]">
                    {pluralize(metrics.damaged_holds, "damaged hold")}
                  </p>
                </div>

                <div className="p-4">
                  <p
                    className={`text-xs font-semibold ${getStatusTextClass(frozenTone)}`}
                  >
                    Frozen
                  </p>
                  <p
                    className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass(frozenTone)}`}
                  >
                    {metrics.clearance_freezes}
                  </p>
                  <p className="mt-0.5 text-xs text-[#52525B]">
                    Blocked from new checkouts
                  </p>
                </div>

                <div className="p-4">
                  <p
                    className={`text-xs font-semibold ${getStatusTextClass("approved")}`}
                  >
                    Pickups
                  </p>
                  <p
                    className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass("approved")}`}
                  >
                    {metrics.pending_csr_pickups}
                  </p>
                  <p className="mt-0.5 text-xs text-[#52525B] tabular-nums">
                    {metrics.released_today} released today
                  </p>
                </div>
              </>
            );
          })()}
        </div>
      </Card>

      {/* Search & Filter Toolbar */}
      <Card className="border-[#CBD5E1] bg-white p-4 shadow-sm">
        <search className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[240px] flex-1">
              <label htmlFor="logbook-search" className="sr-only">
                Search borrowing logbook
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#52525B]"
                aria-hidden="true"
              />
              <Input
                id="logbook-search"
                name="q"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by borrowing ID, borrower, or apparatus"
                className="h-9 border-[#CBD5E1] bg-white pl-9 text-sm text-[#18181B]"
              />
            </div>

            <label htmlFor="logbook-borrower-type" className="sr-only">
              Filter by borrower type
            </label>
            <select
              id="logbook-borrower-type"
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(e.target.value as BorrowerTypeFilter)
              }
              className="h-9 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold text-[#18181B]"
            >
              <option value="all">All borrower types</option>
              <option value="Nursing Student">Nursing Students</option>
              <option value="Clinical Instructor">Clinical Instructors</option>
              <option value="Walk-In">Walk-In Borrowers</option>
            </select>
          </div>

          <div
            role="tablist"
            aria-label="Filter logbook by status"
            className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#F4F4F5] p-1"
          >
            {(
              [
                {
                  key: "all",
                  label: `All (${borrowings.length})`,
                  tone: "active" as SemanticTone,
                },
                {
                  key: "Borrowed",
                  label: `Borrowed (${
                    borrowings.filter((b) => b.status === "Borrowed").length
                  })`,
                  tone: "active" as SemanticTone,
                },
                {
                  key: "Overdue",
                  label: `Overdue (${metrics.overdue_returns})`,
                  tone: "danger" as SemanticTone,
                },
                {
                  key: "Damaged Hold",
                  label: `Damaged (${metrics.damaged_holds})`,
                  tone: "danger" as SemanticTone,
                },
                {
                  key: "Clearance Frozen",
                  label: "Frozen",
                  tone: "danger" as SemanticTone,
                },
                {
                  key: "Returned",
                  label: `Returned (${returnedCount})`,
                  tone: "approved" as SemanticTone,
                },
              ] as const
            ).map((pill) => {
              const isSelected = statusFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setStatusFilter(pill.key)}
                  className={`h-8 rounded-md px-3 text-xs tabular-nums transition-all ${getStatusPillButtonClass(pill.tone, isSelected)}`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </search>
      </Card>

      {/* Error State */}
      {loadError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-[#FEE2E2] p-4 text-sm text-[#991B1B]"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void refreshLogbook()}
            className="border-red-300 bg-white text-xs text-[#991B1B]"
          >
            Retry
          </Button>
        </div>
      ) : null}

      {/* Digital Logbook Table */}
      <Card className="overflow-hidden border-[#CBD5E1] bg-white shadow-sm">
        <div
          tabIndex={0}
          role="region"
          aria-label="Digital Borrowing Logbook Table"
          className="max-h-[600px] overflow-auto"
        >
          <Table className="[&_td]:px-2 [&_th]:px-2 xl:[&_td]:px-3.5 xl:[&_th]:px-3.5">
            <TableCaption className="sr-only">
              CSR Counter Digital Borrowing Logbook
            </TableCaption>
            <TableHeader className="sticky top-0 z-10 bg-[#F8FAFC]">
              <TableRow className="border-b border-[#E2E8F0]">
                <TableHead
                  scope="col"
                  className="text-xs font-semibold text-[#3F4756]"
                >
                  ID
                </TableHead>
                <TableHead
                  scope="col"
                  className="text-xs font-semibold text-[#3F4756]"
                >
                  Borrower
                </TableHead>
                <TableHead
                  scope="col"
                  className="text-xs font-semibold text-[#3F4756]"
                >
                  Items
                </TableHead>
                <TableHead
                  scope="col"
                  className="hidden text-xs font-semibold text-[#3F4756] xl:table-cell"
                >
                  Schedule
                </TableHead>
                <TableHead
                  scope="col"
                  className="text-xs font-semibold text-[#3F4756]"
                >
                  Status
                </TableHead>
                <TableHead
                  scope="col"
                  className="text-right text-xs font-semibold text-[#3F4756]"
                >
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && borrowings.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-12 text-center">
                    <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#006CA7]" />
                    <p className="mt-2 text-xs text-[#52525B]">
                      Loading counter logbook...
                    </p>
                  </TableCell>
                </TableRow>
              ) : filteredBorrowings.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-12 text-center">
                    <ClipboardList
                      className="mx-auto h-7 w-7 text-[#52525B]"
                      aria-hidden="true"
                    />
                    <p className="mt-2 text-sm font-semibold text-[#18181B]">
                      No matching borrowings
                    </p>
                    <p className="mt-1 text-xs text-[#52525B]">
                      Release equipment from Scan &amp; Checkout or clear the
                      active filters above.
                    </p>
                  </TableCell>
                </TableRow>
              ) : (
                filteredBorrowings.map((tx) => {
                  const needsReturn =
                    tx.status === "Borrowed" || tx.status === "Overdue";
                  return (
                    <TableRow
                      key={tx.id}
                      className="border-b border-[#E2E8F0] hover:bg-[#F8FAFC]"
                    >
                      <TableCell className="align-top font-mono text-xs font-bold text-[#005C8A] tabular-nums">
                        <div>{tx.code}</div>
                        {tx.reservation_code ? (
                          <span className="mt-1 inline-block rounded bg-[#E7F2F8] px-1.5 py-0.5 font-sans text-[10px] font-semibold text-[#005C8A]">
                            {tx.reservation_code}
                          </span>
                        ) : null}
                      </TableCell>

                      <TableCell className="align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-[#18181B]">
                            {tx.borrower_name}
                          </span>
                          {tx.borrower_status === "Clearance Freeze" ? (
                            <Badge className="bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]">
                              Frozen
                            </Badge>
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-xs text-[#52525B] tabular-nums">
                          {tx.borrower_id_number} &bull; {tx.borrower_type}
                          {tx.walk_in_category
                            ? ` (${tx.walk_in_category})`
                            : ""}
                        </p>
                      </TableCell>

                      <TableCell className="align-top">
                        <p className="text-sm font-medium text-[#18181B]">
                          {tx.procedure_name ?? "Ad-Hoc Counter Kit"}
                        </p>
                        <p className="mt-0.5 text-xs text-[#52525B] tabular-nums">
                          {pluralize(tx.items.length, "item type")}, {pluralize(tx.total_quantity, "unit")}
                          {tx.total_damaged_quantity > 0 ? (
                            <span className="ml-1.5 font-semibold text-[#991B1B]">
                              &bull; {tx.total_damaged_quantity} damaged/lost
                            </span>
                          ) : null}
                        </p>
                        <p
                          className={`mt-0.5 text-[11px] tabular-nums xl:hidden ${
                            tx.is_overdue && tx.status !== "Returned"
                              ? "font-semibold text-[#991B1B]"
                              : "text-[#52525B]"
                          }`}
                        >
                          Due: {formatDateTimeLabel(tx.due_at)}
                        </p>
                      </TableCell>

                      <TableCell className="hidden align-top text-xs tabular-nums xl:table-cell">
                        <p className="text-[#3F4756]">
                          Out: {formatDateTimeLabel(tx.borrowed_at)}
                        </p>
                        <p
                          className={`mt-0.5 font-semibold ${
                            tx.is_overdue && tx.status !== "Returned"
                              ? "text-[#991B1B]"
                              : "text-[#18181B]"
                          }`}
                        >
                          Due: {formatDateTimeLabel(tx.due_at)}
                        </p>
                      </TableCell>

                      <TableCell className="align-top">
                        <BorrowingStatusBadge status={tx.status} />
                      </TableCell>

                      <TableCell className="align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setSelectedTx(tx)}
                            className="h-8 border-[#CBD5E1] bg-white text-xs font-semibold text-[#3F4756]"
                          >
                            Details
                          </Button>
                          {needsReturn ? (
                            <Link
                              href={`/admin/returns?id=${tx.id}`}
                              className="inline-flex h-8 items-center rounded-md bg-[#0070A8] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#005C8A]"
                            >
                              Inspect
                            </Link>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* Secondary Operational Shortcuts */}
      <div className="grid gap-3 md:grid-cols-3">
        <Link
          href="/admin/reservations"
          className="flex items-center justify-between rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-sm transition-colors hover:bg-[#F8FAFC]"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#E7F2F8] text-[#006CA7]">
              <ClipboardList className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#18181B]">
                Reservations
              </p>
              <p className="text-xs text-[#52525B] tabular-nums">
                {pendingReservationsCount} pending review
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-[#52525B]" />
        </Link>

        <Link
          href="/admin/inventory"
          className="flex items-center justify-between rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-sm transition-colors hover:bg-[#F8FAFC]"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#E7F2F8] text-[#006CA7]">
              <Boxes className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#18181B]">
                Inventory
              </p>
              <p className="text-xs text-[#52525B] tabular-nums">
                {pluralize(lowStockCount, "low-stock alert")}
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-[#52525B]" />
        </Link>

        <Link
          href="/admin/terms-procedures"
          className="flex items-center justify-between rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-sm transition-colors hover:bg-[#F8FAFC]"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#E7F2F8] text-[#006CA7]">
              <CalendarClock className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#18181B]">
                Terms
              </p>
              <p className="text-xs text-[#52525B]">
                Manage term hours &amp; kits
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-[#52525B]" />
        </Link>
      </div>

      {/* Transaction Detail Slide-Over Sheet */}
      <Sheet
        open={Boolean(selectedTx)}
        onOpenChange={(open) => {
          if (!open) setSelectedTx(null);
        }}
      >
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 border-l border-[#CBD5E1] bg-[#F8FAFC] p-0 sm:max-w-lg"
        >
          {selectedTx ? (
            <>
              <SheetHeader className="border-b border-[#CBD5E1] bg-white px-5 py-4">
                <div className="flex items-center justify-between gap-2 pr-8">
                  <div>
                    <SheetTitle className="text-lg font-bold text-[#18181B] tabular-nums">
                      Borrowing {selectedTx.code}
                    </SheetTitle>
                    <SheetDescription className="text-xs text-[#52525B]">
                      Processed by {selectedTx.processed_by_name}
                    </SheetDescription>
                  </div>
                  <BorrowingStatusBadge status={selectedTx.status} />
                </div>
              </SheetHeader>

              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                <div className="rounded-xl border border-[#CBD5E1] bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#18181B]">
                        {selectedTx.borrower_name}
                      </p>
                      <p className="text-xs text-[#52525B] tabular-nums">
                        {selectedTx.borrower_id_number} &bull;{" "}
                        {selectedTx.borrower_type}
                        {selectedTx.borrower_year_level
                          ? ` · Level ${selectedTx.borrower_year_level}`
                          : ""}
                      </p>
                      {selectedTx.borrower_department ? (
                        <p className="mt-0.5 text-xs text-[#52525B]">
                          {selectedTx.borrower_department}
                        </p>
                      ) : null}
                    </div>
                    <BorrowerStandingBadge status={selectedTx.borrower_status} />
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs tabular-nums">
                    <div>
                      <p className="text-[#52525B]">Released At</p>
                      <p className="font-semibold text-[#18181B]">
                        {formatDateTimeLabel(selectedTx.borrowed_at)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#52525B]">Due Back</p>
                      <p className="font-semibold text-[#18181B]">
                        {formatDateTimeLabel(selectedTx.due_at)}
                      </p>
                    </div>
                    {selectedTx.returned_at ? (
                      <div className="col-span-2">
                        <p className="text-[#52525B]">Returned / Inspected</p>
                        <p className="font-semibold text-[#18181B]">
                          {formatDateTimeLabel(selectedTx.returned_at)}
                        </p>
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="rounded-xl border border-[#CBD5E1] bg-white p-4">
                  <p className="text-sm font-bold text-[#18181B]">
                    {selectedTx.procedure_name ?? "Counter Apparatus Checklist"}
                  </p>
                  <ul className="mt-3 divide-y divide-[#E2E8F0] text-xs">
                    {selectedTx.items.map((item) => (
                      <li key={item.id} className="space-y-1 py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#18181B]">
                            {item.item_name}
                          </span>
                          <span className="font-bold text-[#3F4756] tabular-nums">
                            &times;{item.quantity}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#52525B]">
                          <span className="tabular-nums">{item.sku_code}</span>
                          {item.return_condition ? (
                            <Badge
                              className={
                                item.return_condition === "Damaged" ||
                                item.return_condition === "Lost"
                                  ? "bg-[#FEE2E2] text-[#991B1B]"
                                  : "bg-[#DCFCE7] text-[#166534]"
                              }
                            >
                              {item.return_condition}
                              {item.damaged_quantity > 0
                                ? ` (${item.damaged_quantity})`
                                : ""}
                            </Badge>
                          ) : (
                            <span>Awaiting return inspection</span>
                          )}
                        </div>
                        {item.condition_notes ? (
                          <p className="rounded bg-[#FEF2F2] px-2 py-1 text-[11px] text-[#991B1B]">
                            Note: {item.condition_notes}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <SheetFooter className="border-t border-[#CBD5E1] bg-white px-5 py-4">
                <div className="flex w-full flex-wrap items-center justify-end gap-2">
                  <Link
                    href={`/admin/receipt/${selectedTx.id}`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-xs font-semibold text-[#005C8A] hover:bg-[#E7F2F8]"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Receipt</span>
                  </Link>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setSelectedTx(null)}
                    className="border-[#CBD5E1] bg-white text-xs text-[#3F4756]"
                  >
                    Close
                  </Button>
                  {selectedTx.status === "Borrowed" ||
                  selectedTx.status === "Overdue" ? (
                    <Link
                      href={`/admin/returns?id=${selectedTx.id}`}
                      className="inline-flex h-9 items-center rounded-lg bg-[#0070A8] px-4 text-xs font-semibold text-white hover:bg-[#005C8A]"
                    >
                      Open Return Inspection
                    </Link>
                  ) : selectedTx.borrower_status === "Clearance Freeze" ? (
                    <Link
                      href="/admin/returns?tab=clearance"
                      className="inline-flex h-9 items-center rounded-lg bg-[#0070A8] px-4 text-xs font-semibold text-white hover:bg-[#005C8A]"
                    >
                      Manage Clearance Hold
                    </Link>
                  ) : null}
                </div>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Quick Clearance Holds Sheet */}
      <Sheet open={clearanceSheetOpen} onOpenChange={setClearanceSheetOpen}>
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 border-l border-[#CBD5E1] bg-[#F8FAFC] p-0 sm:max-w-lg"
        >
          <SheetHeader className="border-b border-[#CBD5E1] bg-white px-5 py-4">
            <SheetTitle className="text-lg font-bold text-[#18181B]">
              Active Clearance Holds ({clearanceHolds.length})
            </SheetTitle>
            <SheetDescription className="text-xs text-[#52525B]">
              Borrowers with overdue or damaged/lost holds are blocked from
              counter checkout until cleared.
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 space-y-3 overflow-y-auto p-5">
            {clearanceHolds.length === 0 ? (
              <div className="rounded-xl border border-[#CBD5E1] bg-white p-6 text-center">
                <CheckCircle2 className="mx-auto h-7 w-7 text-[#166534]" />
                <p className="mt-2 text-sm font-semibold text-[#18181B]">
                  No active Clearance Freezes
                </p>
                <p className="mt-1 text-xs text-[#52525B]">
                  All Nursing Students, Clinical Instructors, and Walk-In
                  borrowers are in good standing.
                </p>
              </div>
            ) : (
              clearanceHolds.map((hold) => {
                const hasOpenOverdue = hold.flagged_transactions.some(
                  (t) => t.status === "Overdue"
                );
                return (
                  <div
                    key={hold.key}
                    className="space-y-2.5 rounded-xl border border-red-200 bg-white p-4 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[#18181B]">
                          {hold.full_name}
                        </p>
                        <p className="text-xs text-[#52525B] tabular-nums">
                          {hold.id_number} &bull; {hold.role_label}
                        </p>
                      </div>
                      <Badge className="bg-[#FEE2E2] text-[#991B1B]">
                        Clearance Freeze
                      </Badge>
                    </div>

                    {hold.flagged_transactions.length > 0 ? (
                      <div className="space-y-1.5 rounded-lg bg-[#FEF2F2] p-2.5 text-xs text-[#991B1B]">
                        {hold.flagged_transactions.map((ft) => (
                          <div key={ft.id}>
                            <span className="font-bold tabular-nums">
                              {ft.code} ({ft.status})
                            </span>{" "}
                            &mdash; {ft.summary}
                            {ft.issue_notes.length > 0 ? (
                              <p className="mt-0.5 text-[11px]">
                                {ft.issue_notes.join("; ")}
                              </p>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    ) : null}

                    <div className="flex items-center justify-end gap-2">
                      {hasOpenOverdue ? (
                        <Link
                          href="/admin/returns"
                          className="inline-flex h-8 items-center rounded-md border border-red-300 bg-white px-3 text-xs font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
                        >
                          Return Overdue Items First
                        </Link>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          disabled={liftingKey === hold.key}
                          onClick={() => void handleQuickLiftFreeze(hold)}
                          className="h-8 bg-[#0070A8] text-xs font-semibold text-white hover:bg-[#005C8A]"
                        >
                          {liftingKey === hold.key ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <ShieldCheck className="h-3.5 w-3.5" />
                          )}
                          <span>Lift Clearance Freeze</span>
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <SheetFooter className="border-t border-[#CBD5E1] bg-white px-5 py-4">
            <Link
              href="/admin/returns?tab=clearance"
              className="inline-flex h-9 w-full items-center justify-center rounded-lg border border-[#CBD5E1] bg-white text-xs font-semibold text-[#005C8A] hover:bg-[#E7F2F8]"
            >
              Open Full Clearance Manager in Return Inspection
            </Link>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
