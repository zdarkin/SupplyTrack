"use client";

import React, { useCallback, useMemo, useState } from "react";
import { pluralize } from "@/lib/format";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Minus,
  Plus,
  QrCode,
  Search,
  ShieldAlert,
  Stethoscope,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import type { InventoryItem } from "@/db";
import { UserFacingError, getSafeErrorMessage } from "@/lib/format";
import {
  enqueueOfflineMutation,
  lookupOfflineBorrower,
} from "@/lib/offline-db";
import { parseBorrowerQrPayload } from "@/lib/qr-protocol";
import type {
  BorrowingTransactionRecord,
  CounterBorrowerSummary,
  CounterLookupResult,
  WalkInBorrowerOption,
} from "@/lib/borrowings";
import type { ReservationRecord } from "@/lib/reservations";
import {
  BorrowerStandingBadge,
  BorrowingStatusBadge,
} from "@/components/admin/borrowing-status-badge";
import { QrScannerPanel } from "@/components/admin/qr-scanner-panel";
import {
  formatDateTimeLabel,
  formatShortDate,
} from "@/components/reservations/reservation-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SearchableCombobox } from "@/components/ui/searchable-combobox";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export interface CheckoutProcedureOption {
  id: number;
  procedure_name: string;
  target_year_level: number;
  target_trimester: number;
  equipment: Array<{
    item_id: number;
    standard_quantity: number;
  }>;
}

interface ChecklistRow {
  item_id: number;
  sku_code: string;
  item_name: string;
  category: string;
  is_disposable: boolean;
  quantity: number;
  available_quantity: number;
  condition_status: InventoryItem["condition_status"];
}

interface CounterCheckoutProps {
  initialInventory: InventoryItem[];
  procedures: CheckoutProcedureOption[];
  initialWalkIns: WalkInBorrowerOption[];
  defaultDueLocal: string;
}

type BorrowerTab = "registered" | "walk_in";

function getLocalDatetimeOffset(hoursFromNow: number): string {
  const dt = new Date(Date.now() + hoursFromNow * 60 * 60 * 1000);
  const offsetMs = dt.getTimezoneOffset() * 60_000;
  return new Date(dt.getTime() - offsetMs).toISOString().slice(0, 16);
}

function getManilaClockPreset(daysAhead: number, hour24: number): string {
  const target = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const datePart = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
  }).format(target);
  const hh = String(hour24).padStart(2, "0");
  return `${datePart}T${hh}:00`;
}

export function CounterCheckout({
  initialInventory,
  procedures,
  initialWalkIns,
  defaultDueLocal,
}: CounterCheckoutProps) {
  const router = useRouter();
  const [inventory, setInventory] = useState<InventoryItem[]>(initialInventory);
  const [borrowerTab, setBorrowerTab] = useState<BorrowerTab>("registered");

  // Registered borrower lookup state
  const [searchingBorrower, setSearchingBorrower] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<CounterLookupResult | null>(
    null
  );
  const [loadedQrToken, setLoadedQrToken] = useState<string | null>(null);
  const [selectedReservationId, setSelectedReservationId] = useState<
    number | null
  >(null);

  // Walk-in borrower state
  const [walkIns, setWalkIns] = useState<WalkInBorrowerOption[]>(initialWalkIns);
  const [walkInSearch, setWalkInSearch] = useState("");
  const [selectedWalkIn, setSelectedWalkIn] =
    useState<WalkInBorrowerOption | null>(null);
  const [showNewWalkInForm, setShowNewWalkInForm] = useState(false);
  const [walkInIdNumber, setWalkInIdNumber] = useState("");
  const [walkInFullName, setWalkInFullName] = useState("");
  const [walkInType, setWalkInType] = useState<
    "Faculty" | "Non-Nursing Student" | "External Staff"
  >("Faculty");
  const [walkInDept, setWalkInDept] = useState("");
  const [walkInContact, setWalkInContact] = useState("");
  const [savingWalkIn, setSavingWalkIn] = useState(false);
  const [walkInError, setWalkInError] = useState<string | null>(null);

  // Equipment checklist state
  const [selectedProcedureId, setSelectedProcedureId] = useState<string>("");
  const [checklist, setChecklist] = useState<ChecklistRow[]>([]);
  const [extraItemId, setExtraItemId] = useState("");
  const [dueLocal, setDueLocal] = useState(defaultDueLocal);

  // Submission & Receipt state
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [releasedTx, setReleasedTx] =
    useState<BorrowingTransactionRecord | null>(null);

  const inventoryMap = useMemo(
    () => new Map(inventory.map((item) => [item.id, item])),
    [inventory]
  );

  const applyReservationChecklist = useCallback(
    (res: ReservationRecord) => {
      setSelectedReservationId(res.id);
      setSelectedProcedureId(res.procedure ? String(res.procedure.id) : "");
      setChecklist(
        res.items.map((item) => {
          const live = inventoryMap.get(item.item_id);
          return {
            item_id: item.item_id,
            sku_code: item.sku_code,
            item_name: item.item_name,
            category: item.category,
            is_disposable: item.is_disposable,
            quantity: item.quantity,
            available_quantity:
              live?.available_quantity ?? item.available_quantity,
            condition_status: live?.condition_status ?? item.condition_status,
          };
        })
      );
      setCheckoutError(null);
    },
    [inventoryMap]
  );

  const performLookup = useCallback(
    async (rawQuery: string, options?: { preserveReceipt?: boolean }) => {
      const cleaned = rawQuery.trim();
      const parsedQr = parseBorrowerQrPayload(cleaned);
      if (
        parsedQr.kind === "user" &&
        loadedQrToken &&
        cleaned === loadedQrToken
      ) {
        const dupMsg =
          "This Personal Identity QR has already been scanned and loaded for checkout. Complete or clear the current release before scanning again.";
        setLookupError(dupMsg);
        toast.warning("Personal Identity QR already scanned and loaded.");
        return;
      }

      setSearchingBorrower(true);
      setLookupError(null);
      if (!options?.preserveReceipt) {
        setReleasedTx(null);
      }

      try {
        let data: (CounterLookupResult & { error?: string }) | null = null;
        let usedOffline = false;

        if (typeof navigator !== "undefined" && !navigator.onLine) {
          data = await lookupOfflineBorrower(cleaned);
          usedOffline = true;
        } else {
          try {
            const response = await fetch(
              `/api/admin/borrowers/lookup?q=${encodeURIComponent(cleaned)}`,
              { cache: "no-store" }
            );
            const json = (await response.json()) as CounterLookupResult & {
              error?: string;
            };
            if (!response.ok) {
              throw new UserFacingError(
                json.error ?? "Unable to search borrowers right now."
              );
            }
            data = json;
          } catch (networkErr) {
            if (networkErr instanceof UserFacingError) {
              throw networkErr;
            }
            data = await lookupOfflineBorrower(cleaned);
            usedOffline = true;
          }
        }

        if (usedOffline) {
          toast.info(
            "Offline mode active. Showing saved borrower and reservation details."
          );
        }

        setLookupResult(data);

        if (data.matchedBorrower) {
          setLoadedQrToken(data.scannedQrToken ?? null);
          if (data.approvedReservations.length > 0) {
            const preferred =
              (data.suggestedReservationId
                ? data.approvedReservations.find(
                    (r) => r.id === data.suggestedReservationId
                  )
                : null) ?? data.approvedReservations[0];
            applyReservationChecklist(preferred);
          } else {
            setSelectedReservationId(null);
          }
        } else if (data.qrError) {
          setLoadedQrToken(null);
          setLookupError(data.qrError);
          setSelectedReservationId(null);
        } else if (data.matches.length === 0) {
          setLoadedQrToken(null);
          setLookupError(
            `No Nursing Student or Clinical Instructor matched "${cleaned}".`
          );
          setSelectedReservationId(null);
        }
      } catch (err) {
        setLookupError(
          getSafeErrorMessage(
            err,
            "Unable to search borrowers right now. Please try again."
          )
        );
      } finally {
        setSearchingBorrower(false);
      }
    },
    [applyReservationChecklist, loadedQrToken]
  );

  function handleSelectCandidate(candidate: CounterBorrowerSummary) {
    void performLookup(candidate.id_number);
  }

  function handleSwitchToAdHoc() {
    setSelectedReservationId(null);
    setCheckoutError(null);
  }

  function handleApplyProcedureBundle(procIdStr: string) {
    setSelectedProcedureId(procIdStr);
    if (!procIdStr) return;
    const proc = procedures.find((p) => p.id === Number(procIdStr));
    if (!proc) return;

    setSelectedReservationId(null);
    const nextRows: ChecklistRow[] = [];
    for (const eqItem of proc.equipment) {
      const live = inventoryMap.get(eqItem.item_id);
      if (!live) continue;
      const cappedQty =
        live.available_quantity > 0
          ? Math.min(eqItem.standard_quantity, live.available_quantity)
          : eqItem.standard_quantity;
      nextRows.push({
        item_id: live.id,
        sku_code: live.sku_code,
        item_name: live.item_name,
        category: live.category,
        is_disposable: live.is_disposable,
        quantity: cappedQty,
        available_quantity: live.available_quantity,
        condition_status: live.condition_status,
      });
    }
    setChecklist(nextRows);
    setCheckoutError(null);
  }

  function handleAddInventoryItem() {
    const idNum = Number(extraItemId);
    if (!idNum) return;
    const live = inventoryMap.get(idNum);
    if (
      !live ||
      live.condition_status !== "Available" ||
      live.available_quantity <= 0
    ) {
      return;
    }

    setChecklist((prev) => {
      if (prev.some((row) => row.item_id === live.id)) {
        return prev.map((row) =>
          row.item_id === live.id
            ? {
                ...row,
                quantity: Math.min(live.available_quantity, row.quantity + 1),
              }
            : row
        );
      }
      return [
        ...prev,
        {
          item_id: live.id,
          sku_code: live.sku_code,
          item_name: live.item_name,
          category: live.category,
          is_disposable: live.is_disposable,
          quantity: 1,
          available_quantity: live.available_quantity,
          condition_status: live.condition_status,
        },
      ];
    });
    setExtraItemId("");
    setCheckoutError(null);
  }

  function adjustChecklistQty(itemId: number, delta: number) {
    setChecklist((prev) =>
      prev.map((row) => {
        if (row.item_id !== itemId) return row;
        const live = inventoryMap.get(row.item_id);
        const avail = live?.available_quantity ?? row.available_quantity;
        if (delta > 0) {
          if (row.quantity >= avail) return row;
          return { ...row, quantity: Math.min(avail, row.quantity + delta) };
        }
        return { ...row, quantity: Math.max(1, row.quantity + delta) };
      })
    );
  }

  function removeChecklistItem(itemId: number) {
    setChecklist((prev) => prev.filter((row) => row.item_id !== itemId));
  }

  async function handleCreateWalkIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWalkInError(null);
    setSavingWalkIn(true);

    try {
      const response = await fetch("/api/admin/walk-ins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id_number: walkInIdNumber.trim().toUpperCase(),
          full_name: walkInFullName.trim(),
          borrower_type: walkInType,
          department: walkInDept.trim(),
          contact_number: walkInContact.trim(),
          status: "Active",
        }),
      });
      const data = (await response.json()) as {
        walkIn?: WalkInBorrowerOption;
        error?: string;
      };
      if (!response.ok || !data.walkIn) {
        setWalkInError(data.error ?? "Unable to register walk-in borrower.");
        return;
      }

      setWalkIns((prev) =>
        [...prev, data.walkIn!].sort((a, b) =>
          a.full_name.localeCompare(b.full_name)
        )
      );
      setSelectedWalkIn(data.walkIn);
      setShowNewWalkInForm(false);
      setWalkInIdNumber("");
      setWalkInFullName("");
      setWalkInDept("");
      setWalkInContact("");
      toast.success(`Walk-in borrower ${data.walkIn.full_name} registered.`);
    } catch {
      setWalkInError("Network error while registering walk-in borrower.");
    } finally {
      setSavingWalkIn(false);
    }
  }

  const filteredWalkIns = useMemo(() => {
    const q = walkInSearch.trim().toLowerCase();
    if (!q) return walkIns;
    return walkIns.filter(
      (w) =>
        w.full_name.toLowerCase().includes(q) ||
        w.id_number.toLowerCase().includes(q) ||
        w.department.toLowerCase().includes(q)
    );
  }, [walkIns, walkInSearch]);

  const activeRegisteredBorrower =
    borrowerTab === "registered" ? lookupResult?.matchedBorrower ?? null : null;
  const activeWalkInBorrower =
    borrowerTab === "walk_in" ? selectedWalkIn : null;

  const isBorrowerFrozen =
    (activeRegisteredBorrower &&
      activeRegisteredBorrower.status === "Clearance Freeze") ||
    (activeWalkInBorrower &&
      activeWalkInBorrower.status === "Clearance Freeze");

  const hasBorrowerSelected = Boolean(
    activeRegisteredBorrower || activeWalkInBorrower
  );

  const stockIssues = useMemo(() => {
    return checklist.filter((row) => {
      const live = inventoryMap.get(row.item_id);
      const avail = live?.available_quantity ?? row.available_quantity;
      const cond = live?.condition_status ?? row.condition_status;
      return cond !== "Available" || row.quantity > avail;
    });
  }, [checklist, inventoryMap]);

  const sortedProcedures = useMemo(
    () =>
      [...procedures].sort((a, b) =>
        a.procedure_name.localeCompare(b.procedure_name, undefined, {
          numeric: true,
          sensitivity: "base",
        })
      ),
    [procedures]
  );

  const availableAddItems = useMemo(() => {
    const inList = new Set(checklist.map((c) => c.item_id));
    return inventory
      .filter((item) => !inList.has(item.id))
      .sort((a, b) =>
        a.item_name.localeCompare(b.item_name, undefined, {
          numeric: true,
          sensitivity: "base",
        })
      );
  }, [inventory, checklist]);

  async function handleConfirmRelease() {
    setCheckoutError(null);

    if (!hasBorrowerSelected) {
      setCheckoutError(
        "Scan or select a borrower (or a Walk-In borrower) before releasing equipment."
      );
      return;
    }

    if (isBorrowerFrozen) {
      setCheckoutError(
        "Checkout blocked: borrower has an active Clearance Freeze. Clear their hold in Return Inspection before releasing equipment."
      );
      return;
    }

    if (checklist.length === 0) {
      setCheckoutError(
        "Add at least one apparatus or supply item to release."
      );
      return;
    }

    if (stockIssues.length > 0) {
      setCheckoutError(
        `Insufficient or unavailable stock for: ${stockIssues
          .map((s) => s.item_name)
          .join(", ")}.`
      );
      return;
    }

    const dueIsoDate = new Date(dueLocal);
    if (Number.isNaN(dueIsoDate.getTime())) {
      setCheckoutError("Enter a valid due date and time.");
      return;
    }

    setSubmitting(true);
    const checkoutPayload = {
      reservation_id:
        borrowerTab === "registered" ? selectedReservationId : null,
      borrower_id: activeRegisteredBorrower
        ? activeRegisteredBorrower.id
        : null,
      walk_in_borrower_id: activeWalkInBorrower
        ? activeWalkInBorrower.id
        : null,
      procedure_id: selectedProcedureId ? Number(selectedProcedureId) : null,
      due_at: dueIsoDate.toISOString(),
      items: checklist.map((row) => ({
        item_id: row.item_id,
        quantity: row.quantity,
      })),
    };

    const queueCheckoutOffline = async () => {
      const borrowerLabel =
        activeRegisteredBorrower?.full_name ??
        activeWalkInBorrower?.full_name ??
        "Borrower";
      const totalUnits = checklist.reduce((sum, row) => sum + row.quantity, 0);
      await enqueueOfflineMutation({
        action_type: "CHECKOUT",
        summary: `Release ${pluralize(totalUnits, "unit")} to ${borrowerLabel}`,
        data: checkoutPayload,
      });

      const decrements = new Map(
        checklist.map((row) => [row.item_id, row.quantity])
      );
      setInventory((prev) =>
        prev.map((item) => {
          const dec = decrements.get(item.id) ?? 0;
          if (dec === 0) return item;
          return {
            ...item,
            available_quantity: Math.max(0, item.available_quantity - dec),
          };
        })
      );

      toast.success(
        "Saved offline. This checkout will sync automatically when you reconnect."
      );
      setChecklist([]);
      setSelectedReservationId(null);
      setSelectedProcedureId("");
      setLoadedQrToken(null);
      setLookupResult(null);
    };

    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await queueCheckoutOffline();
        return;
      }

      const response = await fetch("/api/admin/borrowings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(checkoutPayload),
      });

      const data = (await response.json()) as {
        borrowing?: BorrowingTransactionRecord;
        error?: string;
      };

      if (!response.ok || !data.borrowing) {
        setCheckoutError(data.error ?? "Unable to complete counter checkout.");
        return;
      }

      // Immediately update local available_quantity counts
      const decrements = new Map(
        checklist.map((row) => [row.item_id, row.quantity])
      );
      setInventory((prev) =>
        prev.map((item) => {
          const dec = decrements.get(item.id) ?? 0;
          if (dec === 0) return item;
          return {
            ...item,
            available_quantity: Math.max(0, item.available_quantity - dec),
          };
        })
      );

      setReleasedTx(data.borrowing);
      toast.success(
        `${data.borrowing.code} released to ${data.borrowing.borrower_name}. Personal Identity QR has reset for return.`
      );
      setChecklist([]);
      setSelectedReservationId(null);
      setSelectedProcedureId("");
      setLoadedQrToken(null);
      setLookupResult(null);
      router.refresh();
    } catch {
      try {
        await queueCheckoutOffline();
      } catch {
        setCheckoutError("Unable to save counter checkout right now.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#18181B]">
            Webcam QR Scanner &amp; Counter Checkout
          </h1>
          <p className="mt-0.5 text-sm text-[#52525B]">
            Scan a Nursing Student or Clinical Instructor QR pass, or release
            equipment to a Walk-in Borrower and update available stock
            immediately.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin"
            className="inline-flex h-9 items-center rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-xs font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
          >
            Counter Logbook
          </Link>
          <Link
            href="/admin/returns"
            className="inline-flex h-9 items-center rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-xs font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
          >
            Return Inspection
          </Link>
        </div>
      </div>

      {/* Release Receipt Banner */}
      {releasedTx ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BBF7D0] bg-[#DCFCE7] p-4 text-[#166534]"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="text-sm font-bold tabular-nums">
                Checkout Released: {releasedTx.code} -{" "}
                {releasedTx.borrower_name}
              </p>
              <p className="mt-0.5 text-xs tabular-nums">
                {pluralize(releasedTx.items.length, "item type")}, {pluralize(releasedTx.total_quantity, "unit")}. Due back{" "}
                {formatDateTimeLabel(releasedTx.due_at)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin"
              className="inline-flex h-8 items-center rounded-md bg-white px-3 text-xs font-semibold text-[#166534] shadow-sm hover:bg-[#F8FAFC]"
            >
              View in Logbook
            </Link>
            <Link
              href={`/admin/returns?id=${releasedTx.id}`}
              className="inline-flex h-8 items-center rounded-md bg-[#166534] px-3 text-xs font-semibold text-white hover:bg-[#14532D]"
            >
              Inspect / Return
            </Link>
          </div>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Column: Borrower Verification (QR / Manual or Walk-In) */}
        <div className="space-y-4 lg:col-span-6">
          <Card className="border-[#CBD5E1] bg-white shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base font-semibold text-[#18181B]">
                <QrCode className="h-4 w-4 text-[#006CA7]" aria-hidden="true" />
                <span>1. Identify Borrower</span>
              </CardTitle>
              <CardDescription className="text-xs text-[#52525B]">
                Choose Registered Borrower (QR / ID) or Walk-in Borrower.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Tabs
                value={borrowerTab}
                onValueChange={(val) => {
                  const nextTab = val as BorrowerTab;
                  setBorrowerTab(nextTab);
                  setCheckoutError(null);
                  if (nextTab === "walk_in") {
                    setSelectedReservationId(null);
                  }
                }}
              >
                <TabsList className="grid h-10 w-full grid-cols-2 rounded-lg bg-[#F4F4F5] p-1">
                  <TabsTrigger
                    value="registered"
                    className="rounded-md text-xs font-semibold data-active:bg-[#006CA7] data-active:text-white"
                  >
                    Registered Borrower (QR / ID)
                  </TabsTrigger>
                  <TabsTrigger
                    value="walk_in"
                    className="rounded-md text-xs font-semibold data-active:bg-[#006CA7] data-active:text-white"
                  >
                    Walk-in Borrower
                  </TabsTrigger>
                </TabsList>
              </Tabs>

              {borrowerTab === "registered" ? (
                <div className="space-y-4">
                  <QrScannerPanel
                    onLookup={(val) => void performLookup(val)}
                    searching={searchingBorrower}
                  />

                  {lookupError ? (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-red-200 bg-[#FEE2E2] p-3 text-xs text-[#991B1B]"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{lookupError}</span>
                    </div>
                  ) : null}

                  {/* Multiple Candidate Disambiguation */}
                  {lookupResult &&
                  !lookupResult.matchedBorrower &&
                  lookupResult.matches.length > 0 ? (
                    <div className="space-y-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3">
                      <p className="text-xs font-semibold text-[#3F4756]">
                        Multiple matches found ({lookupResult.matches.length}
                        ). Select borrower:
                      </p>
                      <div className="space-y-1.5">
                        {lookupResult.matches.map((cand) => (
                          <button
                            key={cand.id}
                            type="button"
                            onClick={() => handleSelectCandidate(cand)}
                            className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-left text-xs hover:bg-[#E7F2F8]"
                          >
                            <div>
                              <p className="font-semibold text-[#18181B]">
                                {cand.full_name}
                              </p>
                              <p className="text-[#52525B] tabular-nums">
                                {cand.id_number} &bull; {cand.role}
                              </p>
                            </div>
                            <BorrowerStandingBadge status={cand.status} />
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {/* Matched Registered Borrower Card */}
                  {activeRegisteredBorrower ? (
                    <div className="space-y-3">
                      <div
                        className={`rounded-xl border p-4 ${
                          activeRegisteredBorrower.status === "Clearance Freeze"
                            ? "border-red-300 bg-[#FEF2F2]"
                            : "border-[#BAE6FD] bg-[#E7F2F8]/60"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-[#18181B]">
                              {activeRegisteredBorrower.full_name}
                            </p>
                            <p className="text-xs text-[#3F4756] tabular-nums">
                              {activeRegisteredBorrower.id_number} &bull;{" "}
                              {activeRegisteredBorrower.role}
                              {activeRegisteredBorrower.year_level
                                ? ` · Level ${activeRegisteredBorrower.year_level}`
                                : ""}
                            </p>
                            <p className="text-[11px] text-[#52525B]">
                              {activeRegisteredBorrower.email}
                            </p>
                          </div>
                          <BorrowerStandingBadge
                            status={activeRegisteredBorrower.status}
                          />
                        </div>

                        {activeRegisteredBorrower.status ===
                        "Clearance Freeze" ? (
                          <div
                            role="alert"
                            className="mt-3 rounded-lg border border-red-300 bg-[#FEE2E2] p-3 text-xs text-[#991B1B]"
                          >
                            <div className="flex items-start gap-2">
                              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                              <div>
                                <p className="font-bold">
                                  Checkout Blocked: Active Clearance Freeze
                                </p>
                                <p className="mt-0.5">
                                  This borrower cannot check out new equipment
                                  until overdue returns or damaged holds are
                                  cleared.
                                </p>
                                <Link
                                  href="/admin/returns?tab=clearance"
                                  className="mt-1.5 inline-block font-bold underline"
                                >
                                  Resolve in Return Inspection &amp; Clearance
                                  Holds &rarr;
                                </Link>
                              </div>
                            </div>
                          </div>
                        ) : null}

                        {lookupResult?.qrPhase === "return" &&
                        lookupResult.approvedReservations.length === 0 &&
                        lookupResult.activeBorrowings.length > 0 ? (
                          <div className="mt-3 rounded-lg border border-[#FDE68A] bg-[#FEF3C7] p-3 text-xs text-[#92400E]">
                            <p className="font-bold">
                              Return-Mode Personal Identity QR Detected
                            </p>
                            <p className="mt-0.5">
                              This borrower currently holds released equipment
                              and has no pending approved reservations. If they
                              are returning borrowed apparatus, inspect their
                              return directly.
                            </p>
                            <Link
                              href={`/admin/returns?id=${lookupResult.activeBorrowings[0].id}`}
                              className="mt-1.5 inline-block font-bold underline"
                            >
                              Open Return Inspection for{" "}
                              {lookupResult.activeBorrowings[0].code} &rarr;
                            </Link>
                          </div>
                        ) : null}

                        {/* Existing unreturned borrowings */}
                        {lookupResult &&
                        lookupResult.activeBorrowings.length > 0 ? (
                          <div className="mt-3 space-y-1.5 rounded-lg border border-[#E2E8F0] bg-white p-2.5 text-xs">
                            <p className="font-semibold text-[#3F4756]">
                              Existing Unreturned Borrowings &amp; Holds:
                            </p>
                            {lookupResult.activeBorrowings.map((tx) => (
                              <div
                                key={tx.id}
                                className="flex items-center justify-between gap-2"
                              >
                                <span className="font-mono font-semibold text-[#005C8A] tabular-nums">
                                  {tx.code}
                                </span>
                                <BorrowingStatusBadge status={tx.status} />
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>

                      {/* Approved Reservations Auto-Load List */}
                      <div className="space-y-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="flex items-center gap-1.5 text-xs font-bold text-[#3F4756]">
                            <ClipboardList className="h-3.5 w-3.5 text-[#006CA7]" />
                            <span>
                              CSR-Approved Reservations (
                              {lookupResult?.approvedReservations.length ?? 0})
                            </span>
                          </p>
                          {selectedReservationId ? (
                            <button
                              type="button"
                              onClick={handleSwitchToAdHoc}
                              className="text-xs font-semibold text-[#005C8A] hover:underline"
                            >
                              Switch to Ad-Hoc
                            </button>
                          ) : null}
                        </div>

                        {lookupResult &&
                        lookupResult.approvedReservations.length > 0 ? (
                          <div className="space-y-2">
                            {lookupResult.approvedReservations.map((res) => {
                              const isSelected =
                                selectedReservationId === res.id;
                              return (
                                <button
                                  key={res.id}
                                  type="button"
                                  onClick={() => applyReservationChecklist(res)}
                                  className={`w-full rounded-lg border p-3 text-left transition-colors ${
                                    isSelected
                                      ? "border-[#006CA7] bg-[#E7F2F8]"
                                      : "border-[#CBD5E1] bg-white hover:bg-[#F8FAFC]"
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-bold text-[#005C8A] tabular-nums">
                                      {res.code}
                                    </span>
                                    <Badge className="bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]">
                                      {isSelected ? "Loaded" : "Approved"}
                                    </Badge>
                                  </div>
                                  <p className="mt-1 text-xs font-semibold text-[#18181B]">
                                    {res.procedure?.procedure_name ??
                                      `Ad-Hoc Kit (${res.items.length} items)`}
                                  </p>
                                  <p className="mt-0.5 text-[11px] text-[#52525B] tabular-nums">
                                    {formatShortDate(res.reserved_date)} &bull;{" "}
                                    {res.time_slot} &bull; {pluralize(res.total_quantity, "unit")}
                                  </p>
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="text-xs text-[#52525B]">
                            No approved online reservations awaiting pickup.
                            Select a clinical procedure bundle or individual
                            items on the right for ad-hoc checkout.
                          </p>
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                /* Walk-In Borrower Tab backed by walk_in_borrowers */
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="relative flex-1">
                      <label htmlFor="walkin-search" className="sr-only">
                        Search walk-in borrowers
                      </label>
                      <Search
                        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#52525B]"
                        aria-hidden="true"
                      />
                      <Input
                        id="walkin-search"
                        type="search"
                        value={walkInSearch}
                        onChange={(e) => setWalkInSearch(e.target.value)}
                        placeholder="Search walk-in registry by name, ID, or department..."
                        className="h-9 border-[#CBD5E1] bg-white pl-9 text-xs text-[#18181B]"
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setShowNewWalkInForm((v) => !v);
                        setWalkInError(null);
                      }}
                      className="h-9 border-[#CBD5E1] bg-white text-xs font-semibold text-[#005C8A]"
                    >
                      <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {showNewWalkInForm ? "Hide Form" : "New Walk-In"}
                      </span>
                    </Button>
                  </div>

                  {showNewWalkInForm ? (
                    <form
                      onSubmit={handleCreateWalkIn}
                      aria-labelledby="walkin-register-heading"
                      className="space-y-3 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3.5"
                    >
                      <p
                        id="walkin-register-heading"
                        className="text-xs font-bold text-[#3F4756]"
                      >
                        Register Walk-In Borrower
                      </p>
                      {walkInError ? (
                        <div
                          role="alert"
                          className="rounded-lg border border-red-200 bg-[#FEE2E2] p-2.5 text-xs text-[#991B1B]"
                        >
                          {walkInError}
                        </div>
                      ) : null}

                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <div className="st-field space-y-1">
                          <label
                            htmlFor="walkin-id-number"
                            className="block text-[11px] font-semibold text-[#3F4756]"
                          >
                            ID Number
                          </label>
                          <Input
                            id="walkin-id-number"
                            name="id_number"
                            required
                            minLength={3}
                            maxLength={32}
                            autoCorrect="off"
                            autoCapitalize="characters"
                            spellCheck={false}
                            value={walkInIdNumber}
                            onChange={(e) => setWalkInIdNumber(e.target.value)}
                            placeholder="e.g., FAC-CAS-025"
                            className="h-9 border-[#CBD5E1] bg-white text-xs"
                          />
                        </div>

                        <div className="st-field space-y-1">
                          <label
                            htmlFor="walkin-full-name"
                            className="block text-[11px] font-semibold text-[#3F4756]"
                          >
                            Full Name
                          </label>
                          <Input
                            id="walkin-full-name"
                            name="full_name"
                            required
                            minLength={2}
                            maxLength={120}
                            autoComplete="name"
                            value={walkInFullName}
                            onChange={(e) => setWalkInFullName(e.target.value)}
                            placeholder="Full name"
                            className="h-9 border-[#CBD5E1] bg-white text-xs"
                          />
                        </div>
                      </div>

                      <fieldset className="space-y-1">
                        <legend className="text-[11px] font-semibold text-[#3F4756]">
                          Borrower Type
                        </legend>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              "Faculty",
                              "Non-Nursing Student",
                              "External Staff",
                            ] as const
                          ).map((typeOpt) => (
                            <label
                              key={typeOpt}
                              className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2 text-[11px] font-semibold text-[#18181B]"
                            >
                              <input
                                type="radio"
                                name="borrower_type"
                                value={typeOpt}
                                checked={walkInType === typeOpt}
                                onChange={() => setWalkInType(typeOpt)}
                                className="accent-[#006CA7]"
                              />
                              <span className="truncate">{typeOpt}</span>
                            </label>
                          ))}
                        </div>
                      </fieldset>

                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <div className="st-field space-y-1">
                          <label
                            htmlFor="walkin-department"
                            className="block text-[11px] font-semibold text-[#3F4756]"
                          >
                            Department / Unit
                          </label>
                          <Input
                            id="walkin-department"
                            name="department"
                            required
                            minLength={2}
                            maxLength={100}
                            autoComplete="organization"
                            value={walkInDept}
                            onChange={(e) => setWalkInDept(e.target.value)}
                            placeholder="e.g., College of Arts & Sciences"
                            className="h-9 border-[#CBD5E1] bg-white text-xs"
                          />
                        </div>

                        <div className="st-field space-y-1">
                          <label
                            htmlFor="walkin-contact"
                            className="block text-[11px] font-semibold text-[#3F4756]"
                          >
                            Contact Number
                          </label>
                          <Input
                            id="walkin-contact"
                            name="contact_number"
                            type="tel"
                            inputMode="tel"
                            autoComplete="tel"
                            required
                            minLength={7}
                            maxLength={32}
                            value={walkInContact}
                            onChange={(e) => setWalkInContact(e.target.value)}
                            placeholder="09XXXXXXXXX"
                            className="h-9 border-[#CBD5E1] bg-white text-xs"
                          />
                        </div>
                      </div>

                      <Button
                        type="submit"
                        disabled={savingWalkIn}
                        className="h-9 w-full bg-[#0070A8] text-xs font-semibold text-white hover:bg-[#005C8A]"
                      >
                        {savingWalkIn ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          "Save & Select Walk-In Borrower"
                        )}
                      </Button>
                    </form>
                  ) : null}

                  {/* Existing Walk-In List */}
                  <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                    {filteredWalkIns.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-5 text-center">
                        <Users className="mx-auto h-6 w-6 text-[#52525B]" />
                        <p className="mt-1.5 text-xs font-semibold text-[#18181B]">
                          No walk-in borrowers registered yet
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#52525B]">
                          Click &ldquo;New Walk-In&rdquo; to register faculty or
                          non-nursing borrowers.
                        </p>
                      </div>
                    ) : (
                      filteredWalkIns.map((w) => {
                        const isSelected = selectedWalkIn?.id === w.id;
                        return (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => {
                              setSelectedWalkIn(w);
                              setCheckoutError(null);
                            }}
                            className={`w-full rounded-xl border p-3 text-left transition-colors ${
                              isSelected
                                ? "border-[#006CA7] bg-[#E7F2F8]"
                                : "border-[#CBD5E1] bg-white hover:bg-[#F8FAFC]"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-sm font-bold text-[#18181B]">
                                  {w.full_name}
                                </p>
                                <p className="text-xs text-[#52525B] tabular-nums">
                                  {w.id_number} &bull; {w.borrower_type} &bull;{" "}
                                  {w.department}
                                </p>
                                <p className="text-[11px] text-[#52525B] tabular-nums">
                                  Contact: {w.contact_number}
                                </p>
                              </div>
                              <BorrowerStandingBadge status={w.status} />
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>

                  {activeWalkInBorrower &&
                  activeWalkInBorrower.status === "Clearance Freeze" ? (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-300 bg-[#FEE2E2] p-3 text-xs text-[#991B1B]"
                    >
                      <p className="font-bold">
                        Checkout Blocked: Walk-In Clearance Freeze
                      </p>
                      <p className="mt-0.5">
                        Clear {activeWalkInBorrower.full_name}&rsquo;s pending
                        hold in Return Inspection before releasing equipment.
                      </p>
                    </div>
                  ) : null}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Equipment Checklist & Release */}
        <div className="space-y-4 lg:col-span-6">
          <Card className="border-[#CBD5E1] bg-white shadow-sm">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base font-semibold text-[#18181B]">
                  <Stethoscope
                    className="h-4 w-4 text-[#006CA7]"
                    aria-hidden="true"
                  />
                  <span>2. Equipment Checklist &amp; Release</span>
                </CardTitle>
                {selectedReservationId && borrowerTab === "registered" ? (
                  <Badge className="bg-[#DCFCE7] text-[#166534] tabular-nums">
                    Linked #RES-{String(selectedReservationId).padStart(4, "0")}
                  </Badge>
                ) : (
                  <Badge className="bg-[#E7F2F8] text-[#005C8A]">
                    Ad-Hoc / Walk-In Kit
                  </Badge>
                )}
              </div>
              <CardDescription className="text-xs text-[#52525B]">
                Verify item quantities against live available stock and set the
                return due time.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {checkoutError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-red-200 bg-[#FEE2E2] p-3 text-xs font-medium text-[#991B1B]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{checkoutError}</span>
                </div>
              ) : null}

              {/* Procedure Bundle Quick-Fill */}
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="checkout-procedure-fill"
                    className="block text-[11px] font-semibold text-[#3F4756]"
                  >
                    Load Procedure Bundle
                  </label>
                  <SearchableCombobox
                    id="checkout-procedure-fill"
                    name="checkout_procedure_fill"
                    value={selectedProcedureId}
                    onChange={(val) => handleApplyProcedureBundle(val)}
                    placeholder="Select procedure kit..."
                    searchPlaceholder="Search procedure..."
                    emptyMessage="No matching bundles."
                    allowClear
                    options={sortedProcedures.map((proc) => ({
                      value: String(proc.id),
                      label: proc.procedure_name,
                      meta: `Level ${proc.target_year_level}`,
                      keywords: `Level ${proc.target_year_level} Tri ${proc.target_trimester}`,
                    }))}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="checkout-add-item"
                    className="block text-[11px] font-semibold text-[#3F4756]"
                  >
                    Add Individual Apparatus
                  </label>
                  <div className="flex gap-1.5">
                    <SearchableCombobox
                      id="checkout-add-item"
                      name="checkout_add_item"
                      value={extraItemId}
                      onChange={setExtraItemId}
                      placeholder="Search apparatus..."
                      searchPlaceholder="Search by name or SKU..."
                      emptyMessage="No matching apparatus."
                      options={availableAddItems.map((item) => {
                        const isAvail =
                          item.condition_status === "Available" &&
                          item.available_quantity > 0;
                        return {
                          value: String(item.id),
                          label: item.item_name,
                          meta: isAvail
                            ? `${item.available_quantity} avail`
                            : "Out of stock",
                          keywords: `${item.sku_code} ${item.category}`,
                          disabled: !isAvail,
                        };
                      })}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleAddInventoryItem}
                      disabled={!extraItemId}
                      className="min-h-11 shrink-0 border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#005C8A]"
                    >
                      Add
                    </Button>
                  </div>
                </div>
              </div>

              {/* Checklist Rows */}
              <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-bold text-[#3F4756]">
                    Items to Release ({checklist.length})
                  </p>
                  {checklist.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setChecklist([]);
                        setSelectedReservationId(null);
                      }}
                      className="text-[11px] font-semibold text-[#991B1B] hover:underline"
                    >
                      Clear list
                    </button>
                  ) : null}
                </div>

                {checklist.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[#CBD5E1] bg-white p-4 text-center text-xs text-[#52525B]">
                    Scan an approved borrower reservation or add a procedure
                    bundle / individual apparatus above.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0] bg-white px-3">
                    {checklist.map((row) => {
                      const live = inventoryMap.get(row.item_id);
                      const avail =
                        live?.available_quantity ?? row.available_quantity;
                      const cond =
                        live?.condition_status ?? row.condition_status;
                      const ok = cond === "Available" && row.quantity <= avail;

                      return (
                        <li
                          key={row.item_id}
                          className="flex items-center justify-between gap-2 py-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#18181B]">
                              <Check
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  ok ? "text-[#166534]" : "text-[#991B1B]"
                                }`}
                              />
                              <span className="truncate">{row.item_name}</span>
                            </p>
                            <p
                              className={`mt-0.5 pl-5 text-[11px] tabular-nums ${
                                ok ? "text-[#52525B]" : "font-semibold text-[#991B1B]"
                              }`}
                            >
                              {avail} available
                              {cond !== "Available" ? ` (${cond})` : ""}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Decrease ${row.item_name}`}
                              onClick={() =>
                                adjustChecklistQty(row.item_id, -1)
                              }
                              className="flex h-8 w-8 items-center justify-center rounded-md border border-[#CBD5E1] bg-white"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="min-w-7 text-center text-xs font-bold tabular-nums">
                              {row.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase ${row.item_name}`}
                              disabled={cond !== "Available" || row.quantity >= avail}
                              onClick={() => adjustChecklistQty(row.item_id, 1)}
                              className="flex h-8 w-8 items-center justify-center rounded-md border border-[#CBD5E1] bg-white disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${row.item_name}`}
                              onClick={() => removeChecklistItem(row.item_id)}
                              className="ml-1 flex h-8 w-8 items-center justify-center rounded-md text-[#991B1B] hover:bg-[#FEE2E2]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Due Date & Time */}
              <div className="space-y-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="checkout-due-at"
                    className="text-xs font-semibold text-[#3F4756]"
                  >
                    Return Due Date &amp; Time
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDueLocal(getLocalDatetimeOffset(2))}
                      className="rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#005C8A] hover:bg-[#E7F2F8]"
                    >
                      +2 Hours
                    </button>
                    <button
                      type="button"
                      onClick={() => setDueLocal(getManilaClockPreset(0, 17))}
                      className="rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#005C8A] hover:bg-[#E7F2F8]"
                    >
                      Today 5:00 PM
                    </button>
                    <button
                      type="button"
                      onClick={() => setDueLocal(getManilaClockPreset(1, 17))}
                      className="rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#005C8A] hover:bg-[#E7F2F8]"
                    >
                      Tomorrow 5:00 PM
                    </button>
                  </div>
                </div>
                <Input
                  id="checkout-due-at"
                  type="datetime-local"
                  value={dueLocal}
                  onChange={(e) => setDueLocal(e.target.value)}
                  className="h-10 border-[#CBD5E1] bg-white text-sm text-[#18181B] tabular-nums"
                />
              </div>

              <Button
                type="button"
                disabled={
                  submitting ||
                  !hasBorrowerSelected ||
                  Boolean(isBorrowerFrozen) ||
                  checklist.length === 0 ||
                  stockIssues.length > 0
                }
                onClick={() => void handleConfirmRelease()}
                className="min-h-11 w-full rounded-xl bg-[#0070A8] text-sm font-semibold text-white hover:bg-[#005C8A]"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Recording Checkout &amp; Updating Stock...</span>
                  </>
                ) : isBorrowerFrozen ? (
                  "Checkout Blocked (Clearance Freeze)"
                ) : (
                  "Confirm & Release Equipment"
                )}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
