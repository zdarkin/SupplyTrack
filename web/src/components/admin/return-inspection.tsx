"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pluralize } from "@/lib/format";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { UserFacingError, getSafeErrorMessage } from "@/lib/format";
import {
  getStatusTabTriggerClass,
  getStatusTextClass,
  type SemanticTone,
} from "@/lib/status-colors";
import {
  enqueueOfflineMutation,
  lookupOfflineBorrower,
} from "@/lib/offline-db";
import { parseBorrowerQrPayload } from "@/lib/qr-protocol";
import type {
  BorrowingTransactionRecord,
  ClearanceHoldRecord,
  CounterLogbookMetrics,
  CounterLookupResult,
} from "@/lib/borrowings";
import { QrScannerPanel } from "@/components/admin/qr-scanner-panel";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

type ReturnTab = "pending" | "holds" | "completed" | "clearance";
type InspectionGrade =
  | "Good"
  | "Minor Wear"
  | "Damaged"
  | "Lost"
  | "Consumed"
  | "Available"
  | "Under Calibration";

interface ItemInspectionDraft {
  borrowing_item_id: number;
  return_condition: InspectionGrade;
  damaged_quantity: number;
  condition_notes: string;
}

interface ReturnInspectionProps {
  initialBorrowings: BorrowingTransactionRecord[];
  initialMetrics: CounterLogbookMetrics;
  initialHolds: ClearanceHoldRecord[];
  initialTab?: ReturnTab;
  initialOpenBorrowingId?: number | null;
}

function buildInitialDrafts(
  tx: BorrowingTransactionRecord
): Record<number, ItemInspectionDraft> {
  const map: Record<number, ItemInspectionDraft> = {};
  for (const item of tx.items) {
    const existingGrade = item.return_condition;
    const defaultGrade: InspectionGrade =
      existingGrade === "Good" ||
      existingGrade === "Minor Wear" ||
      existingGrade === "Damaged" ||
      existingGrade === "Lost" ||
      existingGrade === "Consumed" ||
      existingGrade === "Available" ||
      existingGrade === "Under Calibration"
        ? existingGrade
        : item.is_disposable
          ? "Consumed"
          : "Good";

    map[item.id] = {
      borrowing_item_id: item.id,
      return_condition: defaultGrade,
      damaged_quantity:
        item.damaged_quantity > 0
          ? item.damaged_quantity
          : defaultGrade === "Damaged" || defaultGrade === "Lost"
            ? 1
            : 0,
      condition_notes: item.condition_notes ?? "",
    };
  }
  return map;
}

function calculateRestockUnits(
  isDisposable: boolean,
  quantity: number,
  grade: InspectionGrade,
  damagedQuantity: number
): number {
  if (isDisposable) {
    return grade === "Good" || grade === "Available" ? quantity : 0;
  }
  if (grade === "Good" || grade === "Minor Wear" || grade === "Available") {
    return quantity;
  }
  if (grade === "Under Calibration") {
    return 0;
  }
  return Math.max(0, quantity - damagedQuantity);
}

export function ReturnInspection({
  initialBorrowings,
  initialMetrics,
  initialHolds,
  initialTab = "pending",
  initialOpenBorrowingId = null,
}: ReturnInspectionProps) {
  const router = useRouter();
  const [borrowings, setBorrowings] =
    useState<BorrowingTransactionRecord[]>(initialBorrowings);
  const [metrics, setMetrics] = useState<CounterLogbookMetrics>(initialMetrics);
  const [holds, setHolds] = useState<ClearanceHoldRecord[]>(initialHolds);

  const [activeTab, setActiveTab] = useState<ReturnTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanningBorrower, setScanningBorrower] = useState(false);
  const [loadedReturnQrToken, setLoadedReturnQrToken] = useState<string | null>(
    null
  );

  // Inspection Sheet state
  const [inspectingTx, setInspectingTx] =
    useState<BorrowingTransactionRecord | null>(null);
  const [drafts, setDrafts] = useState<Record<number, ItemInspectionDraft>>({});
  const [flagOverdueFreeze, setFlagOverdueFreeze] = useState(true);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [submittingInspection, setSubmittingInspection] = useState(false);

  // Lift Freeze Sheet state
  const [selectedHold, setSelectedHold] = useState<ClearanceHoldRecord | null>(
    null
  );
  const [settleHolds, setSettleHolds] = useState(true);
  const [liftRemarks, setLiftRemarks] = useState("");
  const [liftError, setLiftError] = useState<string | null>(null);
  const [liftingHold, setLiftingHold] = useState(false);

  const hasAutoOpenedRef = useRef(false);

  const openInspection = useCallback((tx: BorrowingTransactionRecord) => {
    setInspectingTx(tx);
    setDrafts(buildInitialDrafts(tx));
    setFlagOverdueFreeze(true);
    setInspectError(null);
  }, []);

  const handleQrLookup = useCallback(
    async (rawQuery: string) => {
      const trimmed = rawQuery.trim();
      if (!trimmed) return;
      const parsedQr = parseBorrowerQrPayload(trimmed);
      if (
        parsedQr.kind === "user" &&
        loadedReturnQrToken &&
        trimmed === loadedReturnQrToken &&
        inspectingTx !== null
      ) {
        toast.warning(
          "This Personal Identity QR is already loaded for return inspection."
        );
        return;
      }

      setScanningBorrower(true);
      try {
        let data: (CounterLookupResult & { error?: string }) | null = null;
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          data = await lookupOfflineBorrower(trimmed);
        } else {
          try {
            const response = await fetch(
              `/api/admin/borrowers/lookup?q=${encodeURIComponent(trimmed)}`,
              { cache: "no-store" }
            );
            const json = (await response.json()) as CounterLookupResult & {
              error?: string;
            };
            if (!response.ok) {
              throw new UserFacingError(
                json.error ?? "Unable to look up borrower QR pass."
              );
            }
            data = json;
          } catch (err) {
            if (err instanceof UserFacingError) throw err;
            data = await lookupOfflineBorrower(trimmed);
          }
        }

        if (data.qrError) {
          toast.error(data.qrError);
          return;
        }

        if (data.matchedBorrower) {
          setLoadedReturnQrToken(data.scannedQrToken ?? null);
          const matchedIdNumber = data.matchedBorrower.id_number;
          setActiveTab("pending");
          setSearchQuery(matchedIdNumber);

          const matchingPending = borrowings.filter(
            (b) =>
              (b.status === "Borrowed" || b.status === "Overdue") &&
              b.borrower_id_number.toLowerCase() ===
                matchedIdNumber.toLowerCase()
          );

          if (matchingPending.length === 1) {
            openInspection(matchingPending[0]);
            toast.success(
              `Loaded ${matchingPending[0].code} for ${data.matchedBorrower.full_name}.`
            );
          } else if (matchingPending.length > 1) {
            toast.info(
              `Filtered ${matchingPending.length} pending returns for ${data.matchedBorrower.full_name}.`
            );
          } else {
            toast.info(
              `${data.matchedBorrower.full_name} has no pending returns.`
            );
          }
          return;
        }

        if (data.matches.length > 0) {
          setActiveTab("pending");
          setSearchQuery(data.matches[0].id_number);
          toast.info(`Filtered results for "${trimmed}".`);
          return;
        }

        toast.error(`No registered borrower matched "${trimmed}".`);
      } catch (err) {
        toast.error(
          getSafeErrorMessage(err, "Unable to verify borrower QR pass.")
        );
      } finally {
        setScanningBorrower(false);
      }
    },
    [borrowings, inspectingTx, loadedReturnQrToken, openInspection]
  );

  useEffect(() => {
    if (hasAutoOpenedRef.current) return;
    if (initialOpenBorrowingId) {
      const target = initialBorrowings.find(
        (b) => b.id === initialOpenBorrowingId
      );
      if (target) {
        hasAutoOpenedRef.current = true;
        openInspection(target);
      }
    }
  }, [initialOpenBorrowingId, initialBorrowings, openInspection]);

  const refreshData = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/borrowings", {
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
          data.error ?? "Unable to refresh the Return Inspection list."
        );
      }
      setBorrowings(data.borrowings);
      setMetrics(data.metrics);
      setHolds(data.clearanceHolds);
      router.refresh();
    } catch (err) {
      toast.error(
        getSafeErrorMessage(
          err,
          "Unable to refresh the Return Inspection list."
        )
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  const pendingReturns = useMemo(
    () =>
      borrowings.filter(
        (b) => b.status === "Borrowed" || b.status === "Overdue"
      ),
    [borrowings]
  );

  const damagedHoldRows = useMemo(
    () => borrowings.filter((b) => b.status === "Damaged Hold"),
    [borrowings]
  );

  const completedRows = useMemo(
    () => borrowings.filter((b) => b.status === "Returned"),
    [borrowings]
  );

  const visibleTransactions = useMemo(() => {
    const base =
      activeTab === "pending"
        ? pendingReturns
        : activeTab === "holds"
          ? damagedHoldRows
          : completedRows;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((tx) => {
      const itemHit = tx.items.some(
        (i) =>
          i.item_name.toLowerCase().includes(q) ||
          i.sku_code.toLowerCase().includes(q)
      );
      return (
        tx.code.toLowerCase().includes(q) ||
        tx.borrower_name.toLowerCase().includes(q) ||
        tx.borrower_id_number.toLowerCase().includes(q) ||
        (tx.procedure_name?.toLowerCase().includes(q) ?? false) ||
        itemHit
      );
    });
  }, [
    activeTab,
    pendingReturns,
    damagedHoldRows,
    completedRows,
    searchQuery,
  ]);

  const visibleHolds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return holds;
    return holds.filter(
      (h) =>
        h.full_name.toLowerCase().includes(q) ||
        h.id_number.toLowerCase().includes(q) ||
        h.role_label.toLowerCase().includes(q)
    );
  }, [holds, searchQuery]);

  function updateItemGrade(
    itemId: number,
    maxQty: number,
    grade: InspectionGrade
  ) {
    setDrafts((prev) => {
      const current = prev[itemId];
      if (!current) return prev;
      const nextDamaged =
        grade === "Damaged" || grade === "Lost"
          ? Math.min(maxQty, Math.max(1, current.damaged_quantity || 1))
          : 0;
      return {
        ...prev,
        [itemId]: {
          ...current,
          return_condition: grade,
          damaged_quantity: nextDamaged,
        },
      };
    });
  }

  function updateItemDamagedQty(itemId: number, maxQty: number, raw: string) {
    const num = Number(raw);
    const clamped = Number.isNaN(num)
      ? 1
      : Math.min(maxQty, Math.max(1, Math.trunc(num)));
    setDrafts((prev) => {
      const current = prev[itemId];
      if (!current) return prev;
      return {
        ...prev,
        [itemId]: {
          ...current,
          damaged_quantity: clamped,
        },
      };
    });
  }

  function updateItemNotes(itemId: number, notes: string) {
    setDrafts((prev) => {
      const current = prev[itemId];
      if (!current) return prev;
      return {
        ...prev,
        [itemId]: {
          ...current,
          condition_notes: notes,
        },
      };
    });
  }

  const inspectionSummary = useMemo(() => {
    if (!inspectingTx) {
      return {
        restockedUnits: 0,
        hasDamageOrLoss: false,
        willFreeze: false,
      };
    }

    let restockedUnits = 0;
    let hasDamageOrLoss = false;
    for (const item of inspectingTx.items) {
      const draft = drafts[item.id];
      if (!draft) continue;
      if (
        draft.return_condition === "Damaged" ||
        draft.return_condition === "Lost"
      ) {
        hasDamageOrLoss = true;
      }
      restockedUnits += calculateRestockUnits(
        item.is_disposable,
        item.quantity,
        draft.return_condition,
        draft.damaged_quantity
      );
    }

    const willFreeze =
      hasDamageOrLoss || (inspectingTx.is_overdue && flagOverdueFreeze);

    return { restockedUnits, hasDamageOrLoss, willFreeze };
  }, [inspectingTx, drafts, flagOverdueFreeze]);

  async function handleSubmitInspection() {
    if (!inspectingTx) return;
    setInspectError(null);
    setSubmittingInspection(true);

    const payloadItems = inspectingTx.items
      .filter(
        (item) => !(item.is_disposable && item.return_condition === "Consumed")
      )
      .map((item) => {
        const draft = drafts[item.id];
        return {
          borrowing_item_id: item.id,
          return_condition: draft.return_condition,
          damaged_quantity:
            draft.return_condition === "Damaged" ||
            draft.return_condition === "Lost"
              ? draft.damaged_quantity
              : 0,
          condition_notes: draft.condition_notes.trim() || null,
        };
      });

    const queueReturnOffline = async () => {
      await enqueueOfflineMutation({
        action_type: "RETURN_INSPECTION",
        summary: `Return inspection for ${inspectingTx.code} (${inspectingTx.borrower_name})`,
        data: {
          borrowing_id: inspectingTx.id,
          items: payloadItems,
          flag_overdue_freeze: flagOverdueFreeze,
        },
      });
      setBorrowings((prev) =>
        prev.map((b) =>
          b.id === inspectingTx.id
            ? {
                ...b,
                status: inspectionSummary.hasDamageOrLoss
                  ? "Damaged Hold"
                  : "Returned",
                returned_at: new Date().toISOString(),
              }
            : b
        )
      );
      toast.success(
        "Saved offline. This return inspection will sync automatically when you reconnect."
      );
      setInspectingTx(null);
      setLoadedReturnQrToken(null);
    };

    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await queueReturnOffline();
        return;
      }

      const response = await fetch(
        `/api/admin/borrowings/${inspectingTx.id}/return`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: payloadItems,
            flag_overdue_freeze: flagOverdueFreeze,
          }),
        }
      );

      const data = (await response.json()) as {
        borrowing?: BorrowingTransactionRecord;
        freezeApplied?: boolean;
        restockedTotal?: number;
        error?: string;
      };

      if (!response.ok || !data.borrowing) {
        setInspectError(
          data.error ?? "Unable to save return condition inspection."
        );
        return;
      }

      toast.success(
        data.freezeApplied
          ? `${data.borrowing.code} recorded (${data.restockedTotal ?? 0} ${(data.restockedTotal ?? 0) === 1 ? "unit" : "units"} restocked). Clearance Freeze applied.`
          : `${data.borrowing.code} returned (${data.restockedTotal ?? 0} usable ${(data.restockedTotal ?? 0) === 1 ? "unit" : "units"} restocked).`
      );
      setInspectingTx(null);
      setLoadedReturnQrToken(null);
      await refreshData();
    } catch {
      try {
        await queueReturnOffline();
      } catch {
        setInspectError("Unable to save return inspection right now.");
      }
    } finally {
      setSubmittingInspection(false);
    }
  }

  async function handleLiftFreeze() {
    if (!selectedHold) return;
    setLiftError(null);
    setLiftingHold(true);

    try {
      const response = await fetch("/api/admin/clearance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target_type: selectedHold.target_type,
          target_id: selectedHold.target_id,
          status: "Active",
          settle_holds: settleHolds,
          remarks: liftRemarks.trim() || null,
        }),
      });
      const data = (await response.json()) as {
        holds?: ClearanceHoldRecord[];
        error?: string;
      };
      if (!response.ok) {
        setLiftError(data.error ?? "Unable to lift clearance freeze.");
        return;
      }

      toast.success(`Clearance Freeze lifted for ${selectedHold.full_name}.`);
      setSelectedHold(null);
      setLiftRemarks("");
      await refreshData();
    } catch {
      setLiftError("Network error while updating clearance status.");
    } finally {
      setLiftingHold(false);
    }
  }

  const canSubmitInspection =
    inspectingTx !== null &&
    (inspectingTx.status === "Borrowed" || inspectingTx.status === "Overdue");

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#18181B]">Returns</h1>
          <p className="mt-0.5 text-sm text-[#52525B]">
            Inspect returned items, log damage or loss, restock usable units,
            and manage holds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={scannerOpen ? "default" : "outline"}
            onClick={() => setScannerOpen((prev) => !prev)}
            className={
              scannerOpen
                ? "h-9 bg-[#006CA7] text-xs font-semibold text-white hover:bg-[#005C8A]"
                : "h-9 border-[#CBD5E1] bg-white text-xs font-semibold text-[#3F4756]"
            }
          >
            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{scannerOpen ? "Close" : "Scan QR"}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => void refreshData()}
            disabled={loading}
            className="h-9 border-[#CBD5E1] bg-white text-xs font-semibold text-[#3F4756]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </Button>
          <Link
            href="/admin"
            className="inline-flex h-9 items-center rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-xs font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
          >
            Logbook
          </Link>
          <Link
            href="/admin/checkout"
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0070A8] px-3.5 text-xs font-semibold text-white hover:bg-[#005C8A]"
          >
            <QrCode className="h-4 w-4" />
            <span>Checkout</span>
          </Link>
        </div>
      </div>

      {/* Collapsible QR Scanner for Return Lookup */}
      {scannerOpen ? (
        <Card className="border-[#CBD5E1] bg-white p-4 shadow-sm">
          <QrScannerPanel
            onLookup={(val) => void handleQrLookup(val)}
            searching={scanningBorrower}
          />
        </Card>
      ) : null}

      {/* Inline Hairline-Divided 4-Metric Strip */}
      <Card className="border-[#CBD5E1] bg-white shadow-sm">
        <div className="grid grid-cols-2 divide-y divide-[#E2E8F0] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          {(() => {
            const overdueTone: SemanticTone =
              metrics.overdue_returns > 0 ? "danger" : "approved";
            const damagedTone: SemanticTone =
              damagedHoldRows.length > 0 ? "danger" : "approved";
            const frozenTone: SemanticTone =
              holds.length > 0 ? "danger" : "approved";
            return (
              <>
                <div className="p-4">
                  <p className={`text-xs font-semibold ${getStatusTextClass("active")}`}>
                    Pending
                  </p>
                  <p className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass("active")}`}>
                    {pendingReturns.length}
                  </p>
                  <p className="mt-0.5 text-xs text-[#52525B] tabular-nums">
                    {pluralize(metrics.active_units_out, "unit")} out
                  </p>
                </div>

                <div className="p-4">
                  <p className={`text-xs font-semibold ${getStatusTextClass(overdueTone)}`}>
                    Overdue
                  </p>
                  <p className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass(overdueTone)}`}>
                    {metrics.overdue_returns}
                  </p>
                  <p className="mt-0.5 text-xs text-[#52525B]">
                    Past scheduled return
                  </p>
                </div>

                <div className="p-4">
                  <p className={`text-xs font-semibold ${getStatusTextClass(damagedTone)}`}>
                    Damaged
                  </p>
                  <p className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass(damagedTone)}`}>
                    {damagedHoldRows.length}
                  </p>
                  <p className="mt-0.5 text-xs text-[#52525B]">
                    Unsettled item issues
                  </p>
                </div>

                <div className="p-4">
                  <p className={`text-xs font-semibold ${getStatusTextClass(frozenTone)}`}>
                    Frozen
                  </p>
                  <p className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass(frozenTone)}`}>
                    {holds.length}
                  </p>
                  <p className="mt-0.5 text-xs text-[#52525B]">
                    Blocked accounts
                  </p>
                </div>
              </>
            );
          })()}
        </div>
      </Card>

      {/* Tabs + Search */}
      <Card className="border-[#CBD5E1] bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as ReturnTab)}
          >
            <TabsList className="flex h-auto flex-wrap gap-1 bg-[#F4F4F5] p-1">
              <TabsTrigger
                value="pending"
                className={`px-3 py-1.5 text-xs tabular-nums ${getStatusTabTriggerClass("active")}`}
              >
                Pending ({pendingReturns.length})
              </TabsTrigger>
              <TabsTrigger
                value="holds"
                className={`px-3 py-1.5 text-xs tabular-nums ${getStatusTabTriggerClass("danger")}`}
              >
                Damaged ({damagedHoldRows.length})
              </TabsTrigger>
              <TabsTrigger
                value="completed"
                className={`px-3 py-1.5 text-xs tabular-nums ${getStatusTabTriggerClass("approved")}`}
              >
                Returned ({completedRows.length})
              </TabsTrigger>
              <TabsTrigger
                value="clearance"
                className={`px-3 py-1.5 text-xs tabular-nums ${getStatusTabTriggerClass("danger")}`}
              >
                Frozen ({holds.length})
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <search className="w-full lg:w-80">
            <label htmlFor="returns-search" className="sr-only">
              Search returns and clearance holds
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#52525B]"
                aria-hidden="true"
              />
              <Input
                id="returns-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search #BR-, borrower ID/name, or item..."
                className="h-9 border-[#CBD5E1] bg-white pl-9 text-xs text-[#18181B]"
              />
            </div>
          </search>
        </div>
      </Card>

      {/* Main Tab Body */}
      {activeTab === "clearance" ? (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleHolds.length === 0 ? (
            <Card className="border-[#CBD5E1] bg-white p-10 text-center shadow-sm md:col-span-2">
              <CheckCircle2 className="mx-auto h-7 w-7 text-[#166534]" />
              <p className="mt-2 text-sm font-semibold text-[#18181B]">
                No Active Clearance Freezes
              </p>
              <p className="mt-1 text-xs text-[#52525B]">
                Accounts flagged for overdue, damaged, or lost apparatus will
                appear here for clearance resolution.
              </p>
            </Card>
          ) : (
            visibleHolds.map((hold) => {
              const hasOpenOverdue = hold.flagged_transactions.some(
                (t) => t.status === "Overdue"
              );
              return (
                <Card
                  key={hold.key}
                  className="border-red-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#18181B]">
                        {hold.full_name}
                      </p>
                      <p className="text-xs text-[#52525B] tabular-nums">
                        {hold.id_number} &bull; {hold.role_label}
                      </p>
                      <p className="text-[11px] text-[#52525B]">
                        {hold.contact_info}
                      </p>
                    </div>
                    <Badge className="bg-[#FEE2E2] text-[#B91C1C] hover:bg-[#FEE2E2]">
                      Frozen
                    </Badge>
                  </div>

                  {hold.flagged_transactions.length > 0 ? (
                    <div className="mt-3 space-y-2 rounded-lg border border-red-200 bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                      {hold.flagged_transactions.map((ft) => (
                        <div key={ft.id} className="space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold tabular-nums">
                              {ft.code} &bull; {ft.status}
                            </span>
                            {ft.status === "Overdue" ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const found = borrowings.find(
                                    (b) => b.id === ft.id
                                  );
                                  if (found) openInspection(found);
                                }}
                                className="font-semibold underline"
                              >
                                Inspect
                              </button>
                            ) : null}
                          </div>
                          <p>{ft.summary}</p>
                          {ft.issue_notes.length > 0 ? (
                            <p className="text-[11px]">
                              {ft.issue_notes.join("; ")}
                            </p>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-3 rounded-lg bg-[#F8FAFC] p-2.5 text-xs text-[#52525B]">
                      Manually placed Clearance Freeze (no open damaged or
                      overdue transaction linked).
                    </p>
                  )}

                  <div className="mt-3 flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      disabled={hasOpenOverdue}
                      onClick={() => {
                        setSelectedHold(hold);
                        setSettleHolds(true);
                        setLiftRemarks("");
                        setLiftError(null);
                      }}
                      className="h-9 bg-[#0070A8] text-xs font-semibold text-white hover:bg-[#005C8A]"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {hasOpenOverdue
                          ? "Return First"
                          : "Unfreeze"}
                      </span>
                    </Button>
                  </div>
                </Card>
              );
            })
          )}
        </div>
      ) : (
        <Card className="overflow-hidden border-[#CBD5E1] bg-white shadow-sm">
          <div
            tabIndex={0}
            role="region"
            aria-label="Return and Condition Inspection Table"
            className="max-h-[580px] overflow-auto"
          >
            <Table>
              <TableCaption className="sr-only">
                Return and Condition Inspection Queue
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
                    className="text-xs font-semibold text-[#3F4756]"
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
                    Action
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleTransactions.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-12 text-center">
                      <ClipboardCheck
                        className="mx-auto h-7 w-7 text-[#52525B]"
                        aria-hidden="true"
                      />
                      <p className="mt-2 text-sm font-semibold text-[#18181B]">
                        No borrowings in this view
                      </p>
                      <p className="mt-1 text-xs text-[#52525B]">
                        Borrowed kits awaiting return inspection will appear
                        here.
                      </p>
                    </TableCell>
                  </TableRow>
                ) : (
                  visibleTransactions.map((tx) => {
                    const isPending =
                      tx.status === "Borrowed" || tx.status === "Overdue";
                    return (
                      <TableRow
                        key={tx.id}
                        className="border-b border-[#E2E8F0] hover:bg-[#F8FAFC]"
                      >
                        <TableCell className="align-top font-mono text-xs font-bold text-[#005C8A] tabular-nums">
                          {tx.code}
                        </TableCell>

                        <TableCell className="align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-semibold text-[#18181B]">
                              {tx.borrower_name}
                            </span>
                            <BorrowerStandingBadge status={tx.borrower_status} />
                          </div>
                          <p className="mt-0.5 text-xs text-[#52525B] tabular-nums">
                            {tx.borrower_id_number} &bull; {tx.borrower_type}
                          </p>
                        </TableCell>

                        <TableCell className="align-top">
                          <p className="text-sm font-medium text-[#18181B]">
                            {tx.procedure_name ?? "Counter Apparatus Kit"}
                          </p>
                          <p className="mt-0.5 text-xs text-[#52525B] tabular-nums">
                            {pluralize(tx.items.length, "item type")}, {pluralize(tx.total_quantity, "unit")}
                            {tx.total_damaged_quantity > 0 ? (
                              <span className="ml-1.5 font-semibold text-[#991B1B]">
                                &bull; {tx.total_damaged_quantity} damaged/lost
                              </span>
                            ) : null}
                          </p>
                        </TableCell>

                        <TableCell className="align-top text-xs tabular-nums">
                          <p
                            className={
                              tx.is_overdue && isPending
                                ? "font-semibold text-[#991B1B]"
                                : "text-[#18181B]"
                            }
                          >
                            Due: {formatDateTimeLabel(tx.due_at)}
                          </p>
                          {tx.returned_at ? (
                            <p className="mt-0.5 text-[#52525B]">
                              Returned: {formatDateTimeLabel(tx.returned_at)}
                            </p>
                          ) : null}
                        </TableCell>

                        <TableCell className="align-top">
                          <BorrowingStatusBadge status={tx.status} />
                        </TableCell>

                        <TableCell className="align-top text-right whitespace-nowrap">
                          <Button
                            type="button"
                            size="sm"
                            variant={isPending ? "default" : "outline"}
                            onClick={() => openInspection(tx)}
                            className={
                              isPending
                                ? "h-8 bg-[#0070A8] text-xs font-semibold text-white hover:bg-[#005C8A]"
                                : "h-8 border-[#CBD5E1] bg-white text-xs font-semibold text-[#3F4756]"
                            }
                          >
                            {isPending ? "Inspect" : "View"}
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      {/* Return & Condition Inspection Slide-Over Sheet */}
      <Sheet
        open={Boolean(inspectingTx)}
        onOpenChange={(open) => {
          if (!open) {
            setInspectingTx(null);
            setLoadedReturnQrToken(null);
          }
        }}
      >
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 border-l border-[#CBD5E1] bg-[#F8FAFC] p-0 sm:max-w-xl"
        >
          {inspectingTx ? (
            <>
              <SheetHeader className="border-b border-[#CBD5E1] bg-white px-5 py-4">
                <div className="flex items-center justify-between gap-2 pr-8">
                  <div>
                    <SheetTitle className="text-lg font-bold text-[#18181B] tabular-nums">
                      Inspect Return {inspectingTx.code}
                    </SheetTitle>
                    <SheetDescription className="text-xs text-[#52525B]">
                      {inspectingTx.borrower_name} ({inspectingTx.borrower_id_number})
                    </SheetDescription>
                  </div>
                  <BorrowingStatusBadge status={inspectingTx.status} />
                </div>
              </SheetHeader>

              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                {inspectError ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-[#FEE2E2] p-3 text-xs font-medium text-[#991B1B]"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{inspectError}</span>
                  </div>
                ) : null}

                {inspectingTx.is_overdue && canSubmitInspection ? (
                  <div className="rounded-xl border border-amber-200 bg-[#FEF3C7] p-3.5 text-xs text-[#92400E]">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <div className="space-y-1.5">
                        <p className="font-bold">
                          This borrowing is past its scheduled return time (
                          {formatDateTimeLabel(inspectingTx.due_at)}).
                        </p>
                        <label className="flex cursor-pointer items-center gap-2 font-medium">
                          <input
                            type="checkbox"
                            checked={flagOverdueFreeze}
                            onChange={(e) =>
                              setFlagOverdueFreeze(e.target.checked)
                            }
                            className="h-4 w-4 accent-[#006CA7]"
                          />
                          <span>
                            Maintain / flag Clearance Freeze for overdue return
                          </span>
                        </label>
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* Item-by-Item Inspection */}
                <div className="space-y-3">
                  {inspectingTx.items.map((item) => {
                    const alreadyConsumed =
                      item.is_disposable &&
                      item.return_condition === "Consumed";
                    if (alreadyConsumed) {
                      return (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4"
                        >
                          <div>
                            <p className="text-sm font-bold text-[#18181B]">
                              {item.item_name}
                            </p>
                            <p className="text-xs text-[#52525B] tabular-nums">
                              {item.sku_code} &bull; Released: &times;
                              {item.quantity} &bull; Disposable
                            </p>
                          </div>
                          <Badge className="bg-[#DCFCE7] text-[#166534]">
                            Consumed at Checkout
                          </Badge>
                        </div>
                      );
                    }
                    const draft = drafts[item.id];
                    if (!draft) return null;
                    const gradeOptions: InspectionGrade[] = item.is_disposable
                      ? ["Consumed", "Good", "Damaged", "Lost"]
                      : [
                          "Good",
                          "Minor Wear",
                          "Available",
                          "Under Calibration",
                          "Damaged",
                          "Lost",
                        ];
                    const isIssue =
                      draft.return_condition === "Damaged" ||
                      draft.return_condition === "Lost";
                    const restockUnits = calculateRestockUnits(
                      item.is_disposable,
                      item.quantity,
                      draft.return_condition,
                      draft.damaged_quantity
                    );

                    return (
                      <div
                        key={item.id}
                        className={`space-y-3 rounded-xl border bg-white p-4 ${
                          isIssue ? "border-red-300" : "border-[#CBD5E1]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#18181B]">
                              {item.item_name}
                            </p>
                            <p className="mt-0.5 text-xs text-[#52525B] tabular-nums">
                              Qty {item.quantity}
                              {item.is_disposable ? " · Disposable" : ""}
                            </p>
                          </div>
                          <Badge
                            className={
                              restockUnits > 0
                                ? "shrink-0 bg-[#DCFCE7] text-[#166534] tabular-nums"
                                : "shrink-0 bg-[#F4F4F5] text-[#52525B] tabular-nums"
                            }
                          >
                            +{restockUnits} restock
                          </Badge>
                        </div>

                        <fieldset
                          disabled={!canSubmitInspection}
                          className="space-y-1.5"
                        >
                          <legend className="text-[11px] font-semibold text-[#3F4756]">
                            Return Condition Grade
                          </legend>
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                            {gradeOptions.map((grade) => {
                              const checked = draft.return_condition === grade;
                              return (
                                <label
                                  key={grade}
                                  className={`flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                                    checked
                                      ? grade === "Damaged" || grade === "Lost"
                                        ? "border-red-400 bg-[#FEE2E2] text-[#991B1B]"
                                        : "border-[#006CA7] bg-[#E7F2F8] text-[#005C8A]"
                                      : "border-[#CBD5E1] bg-[#F8FAFC] text-[#3F4756]"
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name={`grade-${item.id}`}
                                    value={grade}
                                    checked={checked}
                                    onChange={() =>
                                      updateItemGrade(
                                        item.id,
                                        item.quantity,
                                        grade
                                      )
                                    }
                                    className="accent-[#006CA7]"
                                  />
                                  <span>{grade}</span>
                                </label>
                              );
                            })}
                          </div>
                        </fieldset>

                        {isIssue ? (
                          <div className="grid gap-3 rounded-lg border border-red-200 bg-[#FEF2F2] p-3 sm:grid-cols-3">
                            <div className="space-y-1">
                              <label
                                htmlFor={`damaged-qty-${item.id}`}
                                className="block text-[11px] font-semibold text-[#991B1B]"
                              >
                                {draft.return_condition} Qty
                              </label>
                              <Input
                                id={`damaged-qty-${item.id}`}
                                type="number"
                                inputMode="numeric"
                                min={1}
                                max={item.quantity}
                                aria-describedby={`damaged-qty-hint-${item.id}`}
                                disabled={!canSubmitInspection}
                                value={draft.damaged_quantity}
                                onChange={(e) =>
                                  updateItemDamagedQty(
                                    item.id,
                                    item.quantity,
                                    e.target.value
                                  )
                                }
                                className="h-9 border-red-300 bg-white text-sm font-bold text-[#991B1B] tabular-nums"
                              />
                              <p
                                id={`damaged-qty-hint-${item.id}`}
                                className="text-[10px] text-[#991B1B] tabular-nums"
                              >
                                Max {pluralize(item.quantity, "unit")}
                              </p>
                            </div>
                            <div className="space-y-1 sm:col-span-2">
                              <label
                                htmlFor={`notes-${item.id}`}
                                className="block text-[11px] font-semibold text-[#991B1B]"
                              >
                                Condition Notes
                              </label>
                              <textarea
                                id={`notes-${item.id}`}
                                rows={2}
                                maxLength={1000}
                                disabled={!canSubmitInspection}
                                value={draft.condition_notes}
                                onChange={(e) =>
                                  updateItemNotes(item.id, e.target.value)
                                }
                                placeholder="Describe damage, missing components, or incident details..."
                                className="w-full rounded-lg border border-red-300 bg-white p-2 text-xs text-[#18181B]"
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <label
                              htmlFor={`notes-${item.id}`}
                              className="block text-[11px] font-semibold text-[#52525B]"
                            >
                              Inspection Notes (optional)
                            </label>
                            <Input
                              id={`notes-${item.id}`}
                              type="text"
                              maxLength={1000}
                              disabled={!canSubmitInspection}
                              value={draft.condition_notes}
                              onChange={(e) =>
                                updateItemNotes(item.id, e.target.value)
                              }
                              placeholder="Optional wear or sterilization note..."
                              className="h-9 border-[#CBD5E1] bg-white text-xs text-[#18181B]"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {canSubmitInspection && inspectionSummary.hasDamageOrLoss ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-red-300 bg-[#FEE2E2] p-3.5 text-xs text-[#991B1B]"
                  >
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-bold">
                        Automatic Clearance Freeze Will Be Applied
                      </p>
                      <p className="mt-0.5">
                        This transaction will be marked{" "}
                        <strong>Damaged Hold</strong> and{" "}
                        {inspectingTx.borrower_name} will be blocked from new
                        borrowings until settled.
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>

              <SheetFooter className="border-t border-[#CBD5E1] bg-white px-5 py-4">
                {canSubmitInspection ? (
                  <div className="flex w-full flex-col gap-2">
                    <div className="flex items-center justify-between text-xs text-[#3F4756] tabular-nums">
                      <span>
                        Usable units to restock:{" "}
                        <strong className="text-[#166534]">
                          +{inspectionSummary.restockedUnits}
                        </strong>
                      </span>
                      <span>
                        Outcome:{" "}
                        <strong
                          className={
                            inspectionSummary.willFreeze
                              ? "text-[#991B1B]"
                              : "text-[#166534]"
                          }
                        >
                          {inspectionSummary.hasDamageOrLoss
                            ? "Damaged Hold + Freeze"
                            : inspectionSummary.willFreeze
                              ? "Returned + Overdue Freeze"
                              : "Returned & Cleared"}
                        </strong>
                      </span>
                    </div>
                    <Button
                      type="button"
                      disabled={submittingInspection}
                      onClick={() => void handleSubmitInspection()}
                      className="min-h-11 w-full bg-[#0070A8] text-sm font-semibold text-white hover:bg-[#005C8A]"
                    >
                      {submittingInspection ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Saving Inspection &amp; Restocking...</span>
                        </>
                      ) : (
                        "Confirm"
                      )}
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setInspectingTx(null)}
                    className="w-full border-[#CBD5E1] bg-white text-xs font-semibold text-[#3F4756]"
                  >
                    Close Inspection View
                  </Button>
                )}
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Lift Clearance Freeze Sheet */}
      <Sheet
        open={Boolean(selectedHold)}
        onOpenChange={(open) => {
          if (!open) setSelectedHold(null);
        }}
      >
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 border-l border-[#CBD5E1] bg-[#F8FAFC] p-0 sm:max-w-md"
        >
          {selectedHold ? (
            <>
              <SheetHeader className="border-b border-[#CBD5E1] bg-white px-5 py-4">
                <SheetTitle className="text-lg font-bold text-[#18181B]">
                  Lift Clearance Freeze
                </SheetTitle>
                <SheetDescription className="text-xs text-[#52525B]">
                  Restore borrowing privileges for {selectedHold.full_name} (
                  {selectedHold.id_number}).
                </SheetDescription>
              </SheetHeader>

              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                {liftError ? (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-[#FEE2E2] p-3 text-xs text-[#991B1B]"
                  >
                    {liftError}
                  </div>
                ) : null}

                <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 text-xs">
                  <p className="font-bold text-[#18181B]">
                    {selectedHold.full_name}
                  </p>
                  <p className="mt-0.5 text-[#52525B] tabular-nums">
                    {selectedHold.id_number} &bull; {selectedHold.role_label}
                  </p>
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#CBD5E1] bg-white p-3.5 text-xs text-[#18181B]">
                  <input
                    type="checkbox"
                    checked={settleHolds}
                    onChange={(e) => setSettleHolds(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#006CA7]"
                  />
                  <span>
                    <strong>Settle Damaged Hold borrowings:</strong> Mark linked
                    &ldquo;Damaged Hold&rdquo; borrowings as Returned while
                    keeping damage history for Stock Analytics.
                  </span>
                </label>

                <div className="space-y-1.5 rounded-xl border border-[#CBD5E1] bg-white p-4">
                  <label
                    htmlFor="clearance-lift-remarks"
                    className="block text-xs font-semibold text-[#3F4756]"
                  >
                    Settlement Remarks (optional)
                  </label>
                  <textarea
                    id="clearance-lift-remarks"
                    rows={3}
                    maxLength={500}
                    value={liftRemarks}
                    onChange={(e) => setLiftRemarks(e.target.value)}
                    placeholder="e.g., Replacement aneroid gauge verified and settled at CSR desk."
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white p-2.5 text-xs text-[#18181B]"
                  />
                </div>
              </div>

              <SheetFooter className="border-t border-[#CBD5E1] bg-white px-5 py-4">
                <div className="grid w-full grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setSelectedHold(null)}
                    className="border-[#CBD5E1] bg-white text-xs text-[#3F4756]"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    disabled={liftingHold}
                    onClick={() => void handleLiftFreeze()}
                    className="bg-[#0070A8] text-xs font-semibold text-white hover:bg-[#005C8A]"
                  >
                    {liftingHold ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      "Confirm Lift Freeze"
                    )}
                  </Button>
                </div>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
