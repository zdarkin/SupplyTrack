"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { pluralize } from "@/lib/format";
import {
  AlertCircle,
  BookOpenCheck,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Home,
  Loader2,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  UserRound,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import type { AuthenticatedUser } from "@/lib/auth/server";
import type { BorrowingTransactionRecord } from "@/lib/borrowings";
import type { QrCyclePhase } from "@/lib/qr-protocol";
import { formatOperatingHours } from "@/lib/format";
import {
  getStatusPillButtonClass,
  type SemanticTone,
} from "@/lib/status-colors";
import type {
  BorrowerCatalogResponse,
  ReservationRecord,
} from "@/lib/reservations";
import {
  DECLINE_REASONS,
  RESERVATION_TIME_SLOTS,
  formatDeclineReasonText,
  formatTime12Hour,
} from "@/lib/reservations-shared";
import { HtuSeal } from "@/components/brand/seals";
import { SignOutButton } from "@/components/auth/sign-out-button";
import {
  NotificationBell,
  dispatchNotificationRefresh,
} from "@/components/notifications/notification-bell";
import { PushPermissionPrompt } from "@/components/pwa/push-permission-prompt";
import { BorrowerQrPass } from "@/components/qr/borrower-qr-pass";
import {
  ReservationStatusBadge,
  formatDateTimeLabel,
  formatShortDate,
} from "@/components/reservations/reservation-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { QuantityStepperInput } from "@/components/ui/quantity-stepper-input";
import { SearchableCombobox } from "@/components/ui/searchable-combobox";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

type CiTab = "home" | "queue" | "qr" | "classes" | "profile";
type QueueFilter = "pending" | "appealed" | "endorsed" | "declined";
type ClassSubTab = "new" | "history";
type ClassRequestMode = "bundle" | "items";
type ItemSupplyFilter = "all" | "reusable" | "disposable";

interface CiShellProps {
  user: AuthenticatedUser;
  identityQrToken: string;
  initialQrPhase: QrCyclePhase;
  initialCatalog: BorrowerCatalogResponse;
  initialReservations: ReservationRecord[];
  initialBorrowings: BorrowingTransactionRecord[];
  defaultTodayIso: string;
  defaultTomorrowIso: string;
}

export function CiShell({
  user,
  identityQrToken,
  initialQrPhase,
  initialCatalog,
  initialReservations,
  initialBorrowings,
  defaultTodayIso,
  defaultTomorrowIso,
}: CiShellProps) {
  const [activeTab, setActiveTab] = useState<CiTab>("home");
  const [reservations, setReservations] =
    useState<ReservationRecord[]>(initialReservations);
  const [borrowings, setBorrowings] =
    useState<BorrowingTransactionRecord[]>(initialBorrowings);
  const [userStatus, setUserStatus] = useState<AuthenticatedUser["status"]>(
    user.status
  );
  const [liveQrToken, setLiveQrToken] = useState(identityQrToken);
  const [liveQrPhase, setLiveQrPhase] = useState<QrCyclePhase>(initialQrPhase);
  const [loadingList, setLoadingList] = useState(false);

  // Queue & Endorsement Sheet
  const [queueFilter, setQueueFilter] = useState<QueueFilter>("pending");
  const [selectedRequest, setSelectedRequest] =
    useState<ReservationRecord | null>(null);
  const [ciRemarks, setCiRemarks] = useState("");
  const [declineMode, setDeclineMode] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [declineContext, setDeclineContext] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [submittingDecision, setSubmittingDecision] = useState<
    "approve" | "decline" | null
  >(null);

  // Class block reservation form
  const [classSubTab, setClassSubTab] = useState<ClassSubTab>("new");
  const [classSection, setClassSection] = useState("BSN II - Block A");
  const [classNotes, setClassNotes] = useState("");
  const [classMode, setClassMode] = useState<ClassRequestMode>("bundle");
  const sortedProcedures = useMemo(
    () =>
      [...initialCatalog.procedures].sort((a, b) =>
        a.procedure_name.localeCompare(b.procedure_name, undefined, {
          numeric: true,
          sensitivity: "base",
        })
      ),
    [initialCatalog.procedures]
  );
  const [selectedProcedureId, setSelectedProcedureId] = useState<string>(
    sortedProcedures[0] ? String(sortedProcedures[0].id) : ""
  );
  const [groupSets, setGroupSets] = useState(1);
  const [adHocCart, setAdHocCart] = useState<Record<number, number>>({});
  const [classItemSearch, setClassItemSearch] = useState("");
  const [classItemTypeFilter, setClassItemTypeFilter] =
    useState<ItemSupplyFilter>("all");
  const [classDate, setClassDate] = useState(defaultTomorrowIso);
  const [classTimeSlot, setClassTimeSlot] = useState<string>(
    RESERVATION_TIME_SLOTS[0]
  );
  const [classFormError, setClassFormError] = useState<string | null>(null);
  const [submittingClass, setSubmittingClass] = useState(false);
  const [cancellingId, setCancellingId] = useState<number | null>(null);

  const activeTerm = initialCatalog.activeTerm;
  const intakeOpen = Boolean(activeTerm?.reservation_intake_open);
  const isFrozen = userStatus === "Clearance Freeze";
  const isTermWindowClosed = Boolean(
    activeTerm && defaultTodayIso > activeTerm.end_date
  );
  const minClassDate = activeTerm
    ? defaultTodayIso > activeTerm.start_date
      ? defaultTodayIso
      : activeTerm.start_date
    : defaultTodayIso;
  const maxClassDate = activeTerm?.end_date;

  const filteredClassInventory = useMemo(() => {
    const q = classItemSearch.trim().toLowerCase();
    return initialCatalog.inventory.filter((item) => {
      if (classItemTypeFilter === "disposable" && !item.is_disposable) {
        return false;
      }
      if (classItemTypeFilter === "reusable" && item.is_disposable) {
        return false;
      }
      if (!q) return true;
      return (
        item.item_name.toLowerCase().includes(q) ||
        item.sku_code.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [initialCatalog.inventory, classItemSearch, classItemTypeFilter]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [activeTab]);

  const refreshReservations = useCallback(async () => {
    setLoadingList(true);
    try {
      const [resResponse, borResponse] = await Promise.all([
        fetch("/api/reservations", { cache: "no-store" }),
        fetch("/api/borrowings/my", { cache: "no-store" }),
      ]);
      const resData = (await resResponse.json()) as {
        reservations?: ReservationRecord[];
      };
      if (resResponse.ok && resData.reservations) {
        setReservations(resData.reservations);
      }
      if (borResponse.ok) {
        const borData = (await borResponse.json()) as {
          borrowings?: BorrowingTransactionRecord[];
          userStatus?: AuthenticatedUser["status"];
          identityQrToken?: string;
          qrPhase?: QrCyclePhase;
        };
        if (borData.borrowings) {
          setBorrowings(borData.borrowings);
        }
        if (borData.userStatus) {
          setUserStatus(borData.userStatus);
        }
        if (borData.identityQrToken) {
          setLiveQrToken(borData.identityQrToken);
        }
        if (borData.qrPhase) {
          setLiveQrPhase(borData.qrPhase);
        }
      }
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "qr") {
      void refreshReservations();
    }
  }, [activeTab, refreshReservations]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshReservations();
      }
    }, 15000);
    return () => window.clearInterval(interval);
  }, [refreshReservations]);

  const studentQueue = useMemo(() => {
    return reservations.filter(
      (r) => r.request_type === "Student" && r.instructor?.id === user.id
    );
  }, [reservations, user.id]);

  const pendingStudentRequests = useMemo(
    () => studentQueue.filter((r) => r.status === "Pending CI Review"),
    [studentQueue]
  );

  const appealedStudentRequests = useMemo(
    () =>
      studentQueue.filter(
        (r) =>
          r.status === "Appealed" &&
          r.declined_by_role === "Clinical Instructor" &&
          (r.declined_by?.id ?? r.instructor?.id) === user.id
      ),
    [studentQueue, user.id]
  );

  const endorsedStudentRequests = useMemo(
    () =>
      studentQueue.filter(
        (r) =>
          r.status === "Pending CSR Review" ||
          r.status === "Approved" ||
          r.status === "Fulfilled"
      ),
    [studentQueue]
  );

  const declinedStudentRequests = useMemo(
    () =>
      studentQueue.filter(
        (r) =>
          r.status === "CI Declined" ||
          r.status === "CSR Declined" ||
          r.status === "Cancelled"
      ),
    [studentQueue]
  );

  const visibleQueueRequests = useMemo(() => {
    if (queueFilter === "pending") return pendingStudentRequests;
    if (queueFilter === "appealed") return appealedStudentRequests;
    if (queueFilter === "endorsed") return endorsedStudentRequests;
    return declinedStudentRequests;
  }, [
    queueFilter,
    pendingStudentRequests,
    appealedStudentRequests,
    endorsedStudentRequests,
    declinedStudentRequests,
  ]);

  const classRequests = useMemo(() => {
    return reservations.filter(
      (r) =>
        r.request_type === "Clinical Instructor" && r.requester.id === user.id
    );
  }, [reservations, user.id]);

  const approvedClassPickups = useMemo(
    () => classRequests.filter((r) => r.status === "Approved"),
    [classRequests]
  );

  const activeBorrowings = useMemo(
    () => borrowings.filter((b) => b.status !== "Returned"),
    [borrowings]
  );

  const selectedProcedure = useMemo(() => {
    const idNum = Number(selectedProcedureId);
    return initialCatalog.procedures.find((p) => p.id === idNum) ?? null;
  }, [initialCatalog.procedures, selectedProcedureId]);

  const maxSupportedGroupSets = useMemo(() => {
    if (!selectedProcedure || selectedProcedure.equipment.length === 0) {
      return 1;
    }
    const maxPerItem = selectedProcedure.equipment.map((eqItem) => {
      if (
        eqItem.condition_status !== "Available" ||
        eqItem.available_quantity <= 0
      ) {
        return 0;
      }
      return Math.floor(eqItem.available_quantity / eqItem.standard_quantity);
    });
    return Math.min(...maxPerItem);
  }, [selectedProcedure]);

  useEffect(() => {
    const cap = Math.max(1, maxSupportedGroupSets);
    setGroupSets((prev) => (prev > cap ? cap : prev));
  }, [maxSupportedGroupSets, selectedProcedureId]);

  const classDraftItems = useMemo(() => {
    if (classMode === "bundle" && selectedProcedure) {
      return selectedProcedure.equipment.map((eqItem) => ({
        item_id: eqItem.item_id,
        sku_code: eqItem.sku_code,
        item_name: eqItem.item_name,
        quantity: eqItem.standard_quantity * groupSets,
        available_quantity: eqItem.available_quantity,
      }));
    }

    const byId = new Map(initialCatalog.inventory.map((i) => [i.id, i]));
    return Object.entries(adHocCart)
      .filter(([, qty]) => qty > 0)
      .map(([idStr, qty]) => {
        const item = byId.get(Number(idStr));
        if (!item) return null;
        return {
          item_id: item.id,
          sku_code: item.sku_code,
          item_name: item.item_name,
          quantity: qty,
          available_quantity: item.available_quantity,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [
    classMode,
    selectedProcedure,
    groupSets,
    adHocCart,
    initialCatalog.inventory,
  ]);

  function openReviewSheet(req: ReservationRecord) {
    setSelectedRequest(req);
    setCiRemarks(req.ci_remarks ?? "");
    setDeclineMode(false);
    setDeclineReason("");
    setDeclineContext("");
    setReviewError(null);
  }

  async function handleCiDecision(decision: "approve" | "decline") {
    if (!selectedRequest) return;
    if (decision === "decline") {
      if (!declineMode) {
        setDeclineMode(true);
        setReviewError(null);
        return;
      }
      if (!declineReason) {
        setReviewError("Select a decline reason before declining.");
        return;
      }
      if (declineReason === "Others" && !declineContext.trim()) {
        setReviewError("Enter a reason when selecting Others.");
        return;
      }
    }

    setReviewError(null);
    setSubmittingDecision(decision);

    try {
      const response = await fetch(
        `/api/reservations/${selectedRequest.id}/ci-review`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision,
            remarks: ciRemarks.trim() || null,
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
        setReviewError(data.error ?? "Unable to record CI review decision.");
        return;
      }

      toast.success(
        decision === "approve"
          ? `${selectedRequest.code} endorsed and forwarded to CSR Custodian.`
          : `${selectedRequest.code} declined.`
      );
      setSelectedRequest(null);
      await refreshReservations();
      dispatchNotificationRefresh();
    } catch {
      setReviewError("Network error while recording CI review decision.");
    } finally {
      setSubmittingDecision(null);
    }
  }

  function setClassAdHocCartQty(itemId: number, nextQty: number) {
    const item = initialCatalog.inventory.find((i) => i.id === itemId);
    const maxAvail =
      item && item.condition_status === "Available"
        ? item.available_quantity
        : 0;

    setAdHocCart((prev) => {
      const next = Math.min(maxAvail, Math.max(0, nextQty));
      if (next === 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return { ...prev, [itemId]: next };
    });
  }

  async function handleSubmitClassRequest(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setClassFormError(null);

    if (!classSection.trim() || classSection.trim().length < 2) {
      setClassFormError(
        "Enter the block (e.g., BSN III - Block B)."
      );
      return;
    }

    if (classDraftItems.length === 0) {
      setClassFormError(
        classMode === "bundle"
          ? "Select a clinical procedure bundle."
          : "Add at least one apparatus item."
      );
      return;
    }

    setSubmittingClass(true);
    try {
      const response = await fetch("/api/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          class_section: classSection.trim(),
          request_notes: classNotes.trim() || null,
          procedure_id:
            classMode === "bundle" && selectedProcedure
              ? selectedProcedure.id
              : null,
          reserved_date: classDate,
          time_slot: classTimeSlot,
          items: classDraftItems.map((i) => ({
            item_id: i.item_id,
            quantity: i.quantity,
          })),
        }),
      });

      const data = (await response.json()) as {
        reservation?: ReservationRecord;
        error?: string;
      };

      if (!response.ok || !data.reservation) {
        setClassFormError(
          data.error ?? "Unable to submit block reservation."
        );
        return;
      }

      toast.success(
        `${data.reservation.code} routed directly to CSR Custodian for final review.`
      );
      setAdHocCart({});
      setClassNotes("");
      await refreshReservations();
      dispatchNotificationRefresh();
      setClassSubTab("history");
    } catch {
      setClassFormError("Network error while submitting class reservation.");
    } finally {
      setSubmittingClass(false);
    }
  }

  async function handleCancelClassRequest(reservationId: number, code: string) {
    setCancellingId(reservationId);
    try {
      const res = await fetch(`/api/reservations/${reservationId}/cancel`, {
        method: "POST",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? "Unable to cancel reservation.");
        return;
      }
      toast.success(`${code} cancelled.`);
      await refreshReservations();
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <main className="min-h-screen bg-surface-canvas sm:py-6">
      <div className="bg-st-brand mx-auto flex min-h-screen w-full max-w-md flex-col overflow-clip sm:min-h-[820px] sm:rounded-3xl sm:border sm:border-border/30 sm:shadow-lg">
        {/* Clinical Instructor Mobile Header */}
        <header className="px-5 pt-6 pb-5 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[#D6EEFA]">
                HTU CNHS Clinical Instructor
              </p>
              <h1 className="mt-1 font-serif text-xl font-bold leading-snug text-white">
                {user.full_name}
              </h1>
              <p className="mt-0.5 text-xs text-[#E0F2FE] tabular-nums">
                {user.id_number},{" "}
                {user.department ?? "College of Nursing and Health Sciences"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/settings"
                aria-label="Settings"
                title="Settings"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
              >
                <Settings className="h-4 w-4" aria-hidden="true" />
              </Link>
              <NotificationBell variant="on-blue" />
              <HtuSeal className="h-12 w-12 shrink-0" />
            </div>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
            <Badge
              className={
                isFrozen
                  ? "bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]"
                  : "bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]"
              }
            >
              <CheckCircle2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              <span>{isFrozen ? "Clearance Freeze" : "Verified Faculty"}</span>
            </Badge>
            {activeTerm ? (
              <span className="text-[11px] font-medium text-[#E0F2FE] tabular-nums">
                AY {activeTerm.school_year}, Tri {activeTerm.trimester}
              </span>
            ) : null}
          </div>
        </header>

        {/* Cool-Gray Content Sheet */}
        <section className="flex-1 space-y-4 overflow-y-auto scroll-pb-24 rounded-t-[28px] bg-surface-canvas px-4 pt-5 pb-24">
          <PushPermissionPrompt />
          {isFrozen ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-[#FEE2E2] p-3.5 text-xs text-[#991B1B]"
            >
              <p className="font-semibold">Account Clearance Freeze Active</p>
              <p className="mt-0.5">
                You may endorse student requests and present your QR pass, but
                new class equipment reservations are paused until cleared by the
                CSR Custodian.
              </p>
            </div>
          ) : null}
          {activeTab === "home" ? (
            <div className="space-y-4">
              {/* Segmented Quick Metrics matching CI 1 */}
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-white p-1 shadow-sm">
                <button
                  type="button"
                  onClick={() => {
                    setQueueFilter("pending");
                    setActiveTab("queue");
                  }}
                  className="min-h-10 rounded-lg bg-[#FFEDD5] px-2 text-xs font-bold text-[#C2410C] tabular-nums"
                >
                  Pending ({pendingStudentRequests.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setClassSubTab("history");
                    setActiveTab("classes");
                  }}
                  className="min-h-10 rounded-lg bg-[#E7F2F8] px-2 text-xs font-bold text-[#005C8A] tabular-nums hover:bg-[#D6EEFA]"
                >
                  Classes ({classRequests.length})
                </button>
              </div>

              {/* Active Term Summary */}
              <Card className="border-[#CBD5E1] bg-white shadow-sm">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-2 text-sm font-semibold text-[#18181B]">
                      <CalendarDays
                        className="h-4 w-4 text-[#006CA7]"
                        aria-hidden="true"
                      />
                      <span>Active Academic Term</span>
                    </CardTitle>
                    {activeTerm ? (
                      <Badge
                        className={
                          intakeOpen
                            ? "bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]"
                            : "bg-[#FEF3C7] text-[#92400E] hover:bg-[#FEF3C7]"
                        }
                      >
                        {intakeOpen ? "Intake Open" : "Intake Closed"}
                      </Badge>
                    ) : null}
                  </div>
                  <CardDescription className="text-xs text-[#52525B] tabular-nums">
                    {activeTerm
                      ? `AY ${activeTerm.school_year}, Trimester ${activeTerm.trimester}, CSR Hours ${formatOperatingHours(activeTerm.operating_hours_start, activeTerm.operating_hours_end)}`
                      : "No active academic term configured yet."}
                  </CardDescription>
                </CardHeader>
              </Card>

              {/* Active Class Borrowings Preview */}
              {activeBorrowings.length > 0 ? (
                <Card className="border-[#CBD5E1] bg-white shadow-sm">
                  <CardHeader className="pb-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="flex items-center gap-2 text-sm font-semibold text-[#18181B]">
                        <BookOpenCheck
                          className="h-4 w-4 text-[#006CA7]"
                          aria-hidden="true"
                        />
                        <span>Active Class Borrowings</span>
                      </CardTitle>
                      <button
                        type="button"
                        onClick={() => setActiveTab("qr")}
                        className="text-xs font-semibold text-[#005C8A] hover:underline"
                      >
                        View QR &amp; Details
                      </button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2 pt-0">
                    {activeBorrowings.slice(0, 2).map((tx) => (
                      <div
                        key={tx.id}
                        className={`rounded-lg border p-3 ${
                          tx.status === "Overdue" ||
                          tx.status === "Damaged Hold"
                            ? "border-red-200 bg-[#FEF2F2]"
                            : "border-[#E2E8F0] bg-[#F8FAFC]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#005C8A] tabular-nums">
                            {tx.code}
                          </span>
                          <Badge
                            className={
                              tx.status === "Overdue" ||
                              tx.status === "Damaged Hold"
                                ? "bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]"
                                : "bg-[#E7F2F8] text-[#005C8A] hover:bg-[#E7F2F8]"
                            }
                          >
                            {tx.status}
                          </Badge>
                        </div>
                        <p className="mt-1 truncate text-xs font-semibold text-[#18181B]">
                          {tx.procedure_name ??
                            `Class Kit (${tx.items.length} apparatus)`}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#52525B] tabular-nums">
                          Due: {formatDateTimeLabel(tx.due_at)},{" "}
                          {pluralize(tx.total_quantity, "unit")}
                        </p>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ) : null}

              {/* Pending Student Endorsements Preview */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-sm font-bold text-[#18181B]">
                    Student Requests
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab("queue")}
                    className="text-xs font-semibold text-[#005C8A] hover:underline"
                  >
                    Open queue
                  </button>
                </div>

                {pendingStudentRequests.length === 0 ? (
                  <Card className="border-[#CBD5E1] bg-white shadow-sm">
                    <CardContent className="p-4 text-xs text-[#52525B]">
                      No student reservation requests are awaiting your
                      endorsement right now.
                    </CardContent>
                  </Card>
                ) : (
                  pendingStudentRequests.slice(0, 3).map((req) => (
                    <Card
                      key={req.id}
                      className="border-[#CBD5E1] bg-white shadow-sm"
                    >
                      <CardContent className="space-y-2 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-[#18181B]">
                              {req.requester.full_name}, Level{" "}
                              {req.requester.year_level ?? "-"}
                            </p>
                            <p className="mt-0.5 text-xs font-medium text-[#3F4756]">
                              {req.procedure?.procedure_name ??
                                "Ad-Hoc Apparatus Request"}
                            </p>
                          </div>
                          <ReservationStatusBadge status={req.status} />
                        </div>
                        <p className="text-xs text-[#52525B] tabular-nums">
                          {req.items.length} items,{" "}
                          {formatShortDate(req.reserved_date)}, {req.time_slot}
                          {req.return_date
                            ? ` • Return ${formatShortDate(req.return_date)}${
                                req.return_time
                                  ? ` ${formatTime12Hour(req.return_time)}`
                                  : ""
                              }`
                            : ""}
                        </p>
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] font-semibold text-[#52525B] tabular-nums">
                            {req.code}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => openReviewSheet(req)}
                            className="min-h-9 bg-[#0070A8] px-3 text-xs font-semibold text-white hover:bg-[#005C8A]"
                          >
                            Review
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))
                )}
              </div>

              <Button
                type="button"
                onClick={() => {
                  setClassSubTab("new");
                  setActiveTab("classes");
                }}
                className="min-h-11 w-full rounded-xl bg-[#0070A8] text-sm font-semibold text-white hover:bg-[#005C8A]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Reserve</span>
              </Button>
            </div>
          ) : null}

          {activeTab === "queue" ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-serif text-lg font-bold text-[#18181B]">
                  Queue
                </h2>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void refreshReservations()}
                  disabled={loadingList}
                  className="min-h-9 border-[#CBD5E1] bg-white text-xs text-[#3F4756]"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loadingList ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  <span>Refresh</span>
                </Button>
              </div>

              <div
                role="tablist"
                aria-label="Filter queue by status"
                className="inline-flex w-full gap-1 overflow-x-auto rounded-lg bg-[#F4F4F5] p-1 no-scrollbar"
              >
                {(
                  [
                    {
                      key: "pending",
                      label: `Pending (${pendingStudentRequests.length})`,
                      tone: "waiting" as SemanticTone,
                    },
                    {
                      key: "appealed",
                      label: `Appealed (${appealedStudentRequests.length})`,
                      tone: "pending" as SemanticTone,
                    },
                    {
                      key: "endorsed",
                      label: `Endorsed (${endorsedStudentRequests.length})`,
                      tone: "approved" as SemanticTone,
                    },
                    {
                      key: "declined",
                      label: `Declined (${declinedStudentRequests.length})`,
                      tone: "danger" as SemanticTone,
                    },
                  ] as const
                ).map((pill) => {
                  const isSelected = queueFilter === pill.key;
                  return (
                    <button
                      key={pill.key}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => setQueueFilter(pill.key)}
                      className={`min-h-9 shrink-0 rounded-md px-3 text-xs tabular-nums transition-all ${getStatusPillButtonClass(pill.tone, isSelected)}`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>

              {visibleQueueRequests.length === 0 ? (
                <Card className="border-[#CBD5E1] bg-white shadow-sm">
                  <CardContent className="p-6 text-center">
                    <ClipboardCheck
                      className="mx-auto h-6 w-6 text-[#52525B]"
                      aria-hidden="true"
                    />
                    <p className="mt-2 text-sm font-semibold text-[#18181B]">
                      No requests in this queue
                    </p>
                    <p className="mt-1 text-xs text-[#52525B]">
                      Student reservations selecting you as Clinical Instructor
                      appear here.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                visibleQueueRequests.map((req) => (
                  <Card
                    key={req.id}
                    className="border-[#CBD5E1] bg-white shadow-sm"
                  >
                    <CardContent className="space-y-2.5 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-[#005C8A] tabular-nums">
                            {req.code}
                          </span>
                          <h3 className="mt-0.5 text-sm font-bold text-[#18181B]">
                            {req.requester.full_name}, Level{" "}
                            {req.requester.year_level ?? "-"}
                          </h3>
                          <p className="text-[11px] text-[#52525B] tabular-nums">
                            {req.requester.id_number}
                          </p>
                        </div>
                        <ReservationStatusBadge status={req.status} />
                      </div>

                      <p className="text-xs font-semibold text-[#18181B]">
                        {req.procedure?.procedure_name ??
                          "Ad-Hoc Apparatus Request"}
                      </p>
                      <p className="text-xs text-[#52525B] tabular-nums">
                        {pluralize(req.items.length, "item")} (
                        {req.total_quantity} units),{" "}
                        {formatShortDate(req.reserved_date)}, {req.time_slot}
                      </p>

                      {formatDeclineReasonText(
                        req.decline_reason,
                        req.decline_context
                      ) ? (
                        <p className="rounded-lg bg-[#FEE2E2]/70 p-2 text-xs text-[#991B1B]">
                          <strong>Decline reason:</strong>{" "}
                          {formatDeclineReasonText(
                            req.decline_reason,
                            req.decline_context
                          )}
                        </p>
                      ) : req.ci_remarks ? (
                        <p className="rounded-lg bg-[#F8FAFC] p-2 text-xs text-[#3F4756]">
                          <strong className="text-[#18181B]">
                            Your remarks:
                          </strong>{" "}
                          {req.ci_remarks}
                        </p>
                      ) : null}

                      {req.appeal_message ? (
                        <p className="rounded-lg bg-[#FEF9C3] p-2 text-xs text-[#854D0E]">
                          <strong>Student appeal:</strong> {req.appeal_message}
                        </p>
                      ) : null}

                      <Button
                        type="button"
                        onClick={() => openReviewSheet(req)}
                        variant={
                          req.status === "Pending CI Review" ||
                          req.status === "Appealed"
                            ? "default"
                            : "outline"
                        }
                        className={
                          req.status === "Pending CI Review" ||
                          req.status === "Appealed"
                            ? "min-h-10 w-full bg-[#0070A8] text-xs font-semibold text-white hover:bg-[#005C8A]"
                            : "min-h-10 w-full border-[#CBD5E1] bg-white text-xs font-semibold text-[#005C8A]"
                        }
                      >
                        {req.status === "Pending CI Review" ||
                        req.status === "Appealed"
                          ? "Review"
                          : "View"}
                      </Button>
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          ) : null}

          {activeTab === "qr" ? (
            <BorrowerQrPass
              user={{
                id_number: user.id_number,
                full_name: user.full_name,
                role: "Clinical Instructor",
                year_level: null,
                department: user.department,
                status: userStatus,
              }}
              identityQrToken={liveQrToken}
              qrPhase={liveQrPhase}
              approvedReservations={approvedClassPickups}
              borrowings={borrowings}
              onRefreshQr={() => void refreshReservations()}
              refreshingQr={loadingList}
            />
          ) : null}

          {activeTab === "classes" ? (
            <div className="space-y-3.5">
              <Tabs
                value={classSubTab}
                onValueChange={(v) => setClassSubTab(v as ClassSubTab)}
              >
                <TabsList className="grid h-11 w-full grid-cols-2 rounded-xl bg-[#F4F4F5] p-1 shadow-sm">
                  <TabsTrigger
                    value="new"
                    className="rounded-lg text-xs font-semibold text-[#005C8A] data-active:bg-white data-active:text-[#005C8A] data-active:shadow-sm data-active:font-bold"
                  >
                    New
                  </TabsTrigger>
                  <TabsTrigger
                    value="history"
                    className="rounded-lg text-xs font-semibold text-[#005C8A] tabular-nums data-active:bg-white data-active:text-[#005C8A] data-active:shadow-sm data-active:font-bold"
                  >
                    History ({classRequests.length})
                  </TabsTrigger>
                </TabsList>
              </Tabs>

              {classSubTab === "new" ? (
                <Card className="border-[#CBD5E1] bg-white shadow-sm">
                  <CardHeader className="pb-3">
                    <CardTitle className="font-serif text-base font-bold text-[#18181B]">
                      Class Block Equipment Request
                    </CardTitle>
                    <CardDescription className="text-xs text-[#52525B]">
                      Reserve clinical demonstration kits or apparatus for your
                      nursing block.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form
                      onSubmit={handleSubmitClassRequest}
                      className="space-y-3.5"
                    >
                      {classFormError ? (
                        <div
                          role="alert"
                          className="flex items-start gap-2 rounded-xl border border-red-200 bg-[#FEE2E2] p-3 text-xs font-medium text-[#991B1B]"
                        >
                          <AlertCircle
                            className="mt-0.5 h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{classFormError}</span>
                        </div>
                      ) : null}

                      <div className="st-field space-y-1.5">
                        <label
                          htmlFor="ci-class-section"
                          className="block text-xs font-semibold text-[#3F4756]"
                        >
                          Block
                        </label>
                        <Input
                          id="ci-class-section"
                          name="class_section"
                          type="text"
                          required
                          minLength={2}
                          maxLength={64}
                          value={classSection}
                          onChange={(e) => setClassSection(e.target.value)}
                          placeholder="e.g., BSN III - Block B (25 students)"
                          className="min-h-11 rounded-lg border-[#CBD5E1] bg-white text-base text-[#18181B]"
                        />
                      </div>

                      <div className="st-field space-y-1.5">
                        <label
                          htmlFor="ci-class-notes"
                          className="block text-xs font-semibold text-[#3F4756]"
                        >
                          Notes (Optional)
                        </label>
                        <textarea
                          id="ci-class-notes"
                          name="request_notes"
                          rows={2}
                          maxLength={1000}
                          value={classNotes}
                          onChange={(e) => setClassNotes(e.target.value)}
                          placeholder="Add multi-class instructions, room assignments, or split-group notes..."
                          className="w-full rounded-lg border border-[#CBD5E1] bg-white p-3 text-sm text-[#18181B]"
                        />
                      </div>

                      <fieldset className="space-y-1.5">
                        <legend className="text-xs font-semibold text-[#3F4756]">
                          Request Type
                        </legend>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 text-xs font-semibold text-[#18181B]">
                            <input
                              type="radio"
                              name="class_mode"
                              value="bundle"
                              checked={classMode === "bundle"}
                              onChange={() => setClassMode("bundle")}
                              className="accent-[#006CA7]"
                            />
                            <span>Procedure Bundle</span>
                          </label>
                          <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 text-xs font-semibold text-[#18181B]">
                            <input
                              type="radio"
                              name="class_mode"
                              value="items"
                              checked={classMode === "items"}
                              onChange={() => setClassMode("items")}
                              className="accent-[#006CA7]"
                            />
                            <span>Individual Items</span>
                          </label>
                        </div>
                      </fieldset>

                      {classMode === "bundle" ? (
                        <div className="space-y-3">
                          <div className="st-field space-y-1.5">
                            <label
                              htmlFor="ci-procedure-select"
                              className="block text-xs font-semibold text-[#3F4756]"
                            >
                              Clinical Procedure Bundle
                            </label>
                            <SearchableCombobox
                              id="ci-procedure-select"
                              name="procedure_id"
                              value={selectedProcedureId}
                              onChange={setSelectedProcedureId}
                              placeholder="Select clinical procedure..."
                              searchPlaceholder="Search procedure or year level..."
                              emptyMessage="No matching clinical procedures."
                              options={sortedProcedures.map((proc) => ({
                                value: String(proc.id),
                                label: proc.procedure_name,
                                meta: `Level ${proc.target_year_level} · ${proc.equipment.length} items`,
                                keywords: `Level ${proc.target_year_level} Trimester ${proc.target_trimester}`,
                              }))}
                            />
                          </div>

                          <div className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                            <div>
                              <p className="text-xs font-semibold text-[#18181B]">
                                Group Sets Multiplier
                              </p>
                              <p className="text-[11px] text-[#52525B] tabular-nums">
                                Multiplies each bundle item quantity (max{" "}
                                {Math.max(0, maxSupportedGroupSets)} available)
                              </p>
                            </div>
                            <QuantityStepperInput
                              value={groupSets}
                              min={1}
                              max={Math.max(1, maxSupportedGroupSets)}
                              itemLabel="group sets"
                              plusVariant="primary"
                              onChange={(nextSets) => setGroupSets(nextSets)}
                            />
                          </div>

                          {selectedProcedure ? (
                            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                              <p className="text-[11px] font-bold text-[#52525B] tabular-nums">
                                Kit Preview (
                                {pluralize(classDraftItems.length, "item")} for{" "}
                                {pluralize(groupSets, "set")})
                              </p>
                              <ul className="mt-2 max-h-40 space-y-1.5 overflow-y-auto text-xs">
                                {classDraftItems.map((item) => {
                                  const isShort =
                                    item.quantity > item.available_quantity;
                                  return (
                                    <li
                                      key={item.item_id}
                                      className="flex items-center justify-between gap-2"
                                    >
                                      <span className="truncate text-[#18181B]">
                                        {item.item_name}
                                      </span>
                                      <span
                                        className={`shrink-0 font-semibold tabular-nums ${
                                          isShort
                                            ? "text-[#991B1B]"
                                            : "text-[#005C8A]"
                                        }`}
                                      >
                                        &times;{item.quantity}
                                        {isShort
                                          ? ` (${item.available_quantity} in stock)`
                                          : ""}
                                      </span>
                                    </li>
                                  );
                                })}
                              </ul>
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div
                            role="group"
                            aria-label="Filter items by supply type"
                            className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar"
                          >
                            {(
                              [
                                { value: "all", label: "All Types" },
                                { value: "reusable", label: "Reusable" },
                                { value: "disposable", label: "Disposable" },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.value}
                                type="button"
                                aria-pressed={classItemTypeFilter === opt.value}
                                onClick={() =>
                                  setClassItemTypeFilter(opt.value)
                                }
                                className={`min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors ${
                                  classItemTypeFilter === opt.value
                                    ? "border-[#006CA7] bg-[#006CA7] text-white"
                                    : "border-[#CBD5E1] bg-white text-[#3F4756]"
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>

                          <div className="relative">
                            <label
                              htmlFor="ci-class-item-search"
                              className="sr-only"
                            >
                              Search equipment items
                            </label>
                            <Search
                              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#52525B]"
                              aria-hidden="true"
                            />
                            <Input
                              id="ci-class-item-search"
                              name="class_item_search"
                              type="search"
                              value={classItemSearch}
                              onChange={(e) =>
                                setClassItemSearch(e.target.value)
                              }
                              placeholder="Search equipment..."
                              className="min-h-11 rounded-lg border-[#CBD5E1] bg-white pl-9 text-sm text-[#18181B]"
                            />
                          </div>

                          <div className="max-h-72 space-y-2 overflow-y-auto rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                            {filteredClassInventory.length === 0 ? (
                              <p className="py-6 text-center text-xs text-[#52525B]">
                                No matching equipment items.
                              </p>
                            ) : (
                              filteredClassInventory.map((item) => {
                                const qty = adHocCart[item.id] ?? 0;
                                return (
                                  <div
                                    key={item.id}
                                    className="flex items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-white p-2.5"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate text-xs font-semibold text-[#18181B]">
                                        {item.item_name}
                                      </p>
                                      <p className="mt-0.5 text-[11px] text-[#52525B] tabular-nums">
                                        {item.available_quantity} available
                                      </p>
                                    </div>
                                      <QuantityStepperInput
                                        value={qty}
                                        min={0}
                                        max={item.available_quantity}
                                        itemLabel={item.item_name}
                                        plusVariant="primary"
                                        incrementDisabled={
                                          item.condition_status !==
                                            "Available" ||
                                          item.available_quantity <= 0 ||
                                          qty >= item.available_quantity
                                        }
                                        onChange={(nextQty) =>
                                          setClassAdHocCartQty(item.id, nextQty)
                                        }
                                      />
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="st-field space-y-1.5">
                          <label
                            htmlFor="ci-class-date"
                            className="block text-xs font-semibold text-[#3F4756]"
                          >
                            Date
                          </label>
                          <Input
                            id="ci-class-date"
                            name="reserved_date"
                            type="date"
                            required
                            min={minClassDate}
                            max={maxClassDate}
                            disabled={isTermWindowClosed}
                            value={classDate}
                            onChange={(e) => setClassDate(e.target.value)}
                            className="min-h-11 rounded-lg border-[#CBD5E1] bg-white text-base text-[#18181B] tabular-nums"
                          />
                        </div>

                        <div className="st-field space-y-1.5">
                          <label
                            htmlFor="ci-class-slot"
                            className="block text-xs font-semibold text-[#3F4756]"
                          >
                            Time Slot
                          </label>
                          <select
                            id="ci-class-slot"
                            name="time_slot"
                            required
                            value={classTimeSlot}
                            onChange={(e) => setClassTimeSlot(e.target.value)}
                            className="min-h-11 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-base text-[#18181B]"
                          >
                            {RESERVATION_TIME_SLOTS.map((slot) => (
                              <option key={slot} value={slot}>
                                {slot}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="rounded-lg border border-[#BAE6FD] bg-[#E7F2F8] p-3 text-xs text-[#005C8A]">
                        <strong>Direct CSR Routing:</strong> Clinical Instructor
                        class requests go directly to{" "}
                        <strong>Pending CSR Review</strong>.
                      </div>

                      <Button
                        type="submit"
                        disabled={
                          submittingClass ||
                          !intakeOpen ||
                          isFrozen ||
                          isTermWindowClosed
                        }
                        className="min-h-11 w-full rounded-xl bg-[#0070A8] text-sm font-semibold text-white hover:bg-[#005C8A]"
                      >
                        {submittingClass ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>Submitting Class Request...</span>
                          </>
                        ) : (
                          "Submit"
                        )}
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-2.5">
                  {classRequests.length === 0 ? (
                    <Card className="border-[#CBD5E1] bg-white shadow-sm">
                      <CardContent className="p-6 text-center text-xs text-[#52525B]">
                        You have not submitted any direct block requests yet.
                      </CardContent>
                    </Card>
                  ) : (
                    classRequests.map((req) => (
                      <Card
                        key={req.id}
                        className="border-[#CBD5E1] bg-white shadow-sm"
                      >
                        <CardContent className="space-y-2 p-4">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="text-xs font-bold text-[#005C8A] tabular-nums">
                                {req.code}
                              </span>
                              <p className="mt-0.5 text-sm font-bold text-[#18181B]">
                                {req.class_section ?? "Block Reservation"}
                              </p>
                            </div>
                            <ReservationStatusBadge status={req.status} />
                          </div>
                          <p className="text-xs font-medium text-[#3F4756]">
                            {req.procedure?.procedure_name ??
                              `Ad-Hoc Class Kit (${req.items.length} items)`}
                          </p>
                          <p className="text-xs text-[#52525B] tabular-nums">
                            {formatShortDate(req.reserved_date)},{" "}
                            {req.time_slot}, {req.total_quantity} total
                            units
                          </p>
                          {req.request_notes ? (
                            <div className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-2.5 text-xs text-[#3F4756]">
                              <strong className="text-[#18181B]">Notes:</strong>{" "}
                              {req.request_notes}
                            </div>
                          ) : null}
                          {req.csr_remarks ? (
                            <div className="rounded-lg bg-[#E7F2F8] p-2.5 text-xs text-[#005C8A]">
                              <strong>CSR Custodian Remarks:</strong>{" "}
                              {req.csr_remarks}
                            </div>
                          ) : null}
                          {req.status === "Pending CSR Review" ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={cancellingId === req.id}
                              onClick={() =>
                                void handleCancelClassRequest(req.id, req.code)
                              }
                              className="min-h-9 border-red-200 bg-white text-xs text-[#991B1B] hover:bg-[#FEE2E2]"
                            >
                              {cancellingId === req.id
                                ? "Cancelling..."
                                : "Cancel Request"}
                            </Button>
                          ) : null}
                        </CardContent>
                      </Card>
                    ))
                  )}
                </div>
              )}
            </div>
          ) : null}

          {activeTab === "profile" ? (
            <Card className="border-[#CBD5E1] bg-white shadow-sm">
              <CardHeader>
                <CardTitle className="font-serif text-lg font-bold text-[#18181B]">
                  Faculty Account
                </CardTitle>
                <CardDescription className="text-xs text-[#52525B]">
                  Verified Clinical Instructor Profile
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="space-y-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#52525B]">Full Name</span>
                    <span className="font-semibold text-[#18181B]">
                      {user.full_name}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#52525B]">Faculty ID</span>
                    <span className="font-semibold text-[#18181B] tabular-nums">
                      {user.id_number}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#52525B]">Email</span>
                    <span className="font-semibold text-[#18181B]">
                      {user.email}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#52525B]">Department</span>
                    <span className="font-semibold text-[#18181B]">
                      {user.department ?? "CNHS"}
                    </span>
                  </div>
                </div>

                <SignOutButton
                  redirectTo="/login"
                  variant="outline"
                  className="min-h-11 w-full border-[#CBD5E1] bg-white text-sm font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
                />
              </CardContent>
            </Card>
          ) : null}
        </section>

        {/* Bottom 5-Tab Navigation Bar matching CI 1–3 */}
        <nav
          aria-label="Clinical Instructor Navigation"
          className="sticky bottom-0 z-20 grid grid-cols-5 border-t border-[#CBD5E1] bg-white px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        >
          {(
            [
              { id: "home", label: "Home", icon: Home },
              {
                id: "queue",
                label: "Queue",
                icon: ClipboardCheck,
                badge:
                  pendingStudentRequests.length +
                  appealedStudentRequests.length,
              },
              { id: "qr", label: "QR", icon: QrCode },
              { id: "classes", label: "Classes", icon: BookOpenCheck },
              { id: "profile", label: "Profile", icon: UserRound },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            const count = "badge" in tab ? tab.badge : 0;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? "bg-[#E7F2F8] text-[#005C8A]"
                    : "text-[#52525B] hover:text-[#18181B]"
                }`}
              >
                <div className="relative">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {count > 0 ? (
                    <span className="absolute -top-1.5 -right-2.5 inline-flex min-w-4 items-center justify-center rounded-full bg-[#DC2626] px-1 text-[9px] font-bold leading-4 text-white tabular-nums">
                      {count}
                    </span>
                  ) : null}
                </div>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* CI Student Request Review & Endorsement Sheet (CI 2) */}
      <Sheet
        open={Boolean(selectedRequest)}
        onOpenChange={(open) => {
          if (!open) setSelectedRequest(null);
        }}
      >
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 border-l border-[#CBD5E1] bg-[#F8FAFC] p-0 sm:max-w-md"
        >
          {selectedRequest ? (
            <>
              <SheetHeader className="border-b border-[#CBD5E1] bg-white px-5 py-4">
                <div className="flex items-center justify-between gap-2 pr-8">
                  <div>
                    <SheetTitle className="font-serif text-lg font-bold text-[#18181B]">
                      Review Request {selectedRequest.code}
                    </SheetTitle>
                    <SheetDescription className="text-xs text-[#52525B]">
                      Clinical Instructor Endorsement
                    </SheetDescription>
                  </div>
                  <ReservationStatusBadge status={selectedRequest.status} />
                </div>
              </SheetHeader>

              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                {reviewError ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-[#FEE2E2] p-3 text-xs font-medium text-[#991B1B]"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{reviewError}</span>
                  </div>
                ) : null}

                {/* Student Card */}
                <div className="rounded-xl border border-[#CBD5E1] bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#18181B]">
                        {selectedRequest.requester.full_name}
                      </p>
                      <p className="text-xs text-[#52525B] tabular-nums">
                        BS Nursing Level{" "}
                        {selectedRequest.requester.year_level ?? "-"}, ID{" "}
                        {selectedRequest.requester.id_number}
                      </p>
                    </div>
                    <Badge
                      className={
                        selectedRequest.requester.status === "Clearance Freeze"
                          ? "bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]"
                          : "bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]"
                      }
                    >
                      {selectedRequest.requester.status === "Clearance Freeze"
                        ? "Clearance Freeze"
                        : "Good Standing"}
                    </Badge>
                  </div>
                  <p className="mt-2.5 text-xs font-medium text-[#3F4756] tabular-nums">
                    Slot: {formatShortDate(selectedRequest.reserved_date)},{" "}
                    {selectedRequest.time_slot}
                    {selectedRequest.return_date
                      ? ` • Return ${formatShortDate(selectedRequest.return_date)}${
                          selectedRequest.return_time
                            ? ` ${formatTime12Hour(selectedRequest.return_time)}`
                            : ""
                        }`
                      : ""}
                  </p>
                </div>

                {/* Checklist */}
                <div className="rounded-xl border border-[#CBD5E1] bg-white p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-[#18181B]">
                      {selectedRequest.procedure?.procedure_name ??
                        "Ad-Hoc Equipment Request"}{" "}
                      ({selectedRequest.items.length} items)
                    </p>
                    <Badge
                      className={
                        selectedRequest.stock_sufficient
                          ? "bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]"
                          : "bg-[#FEF3C7] text-[#92400E] hover:bg-[#FEF3C7]"
                      }
                    >
                      {selectedRequest.stock_sufficient
                        ? "All In Stock"
                        : `${selectedRequest.shortfall_count} Low`}
                    </Badge>
                  </div>

                  <ol className="mt-3 divide-y divide-[#E2E8F0] text-xs">
                    {selectedRequest.items.map((item, index) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-2 py-2"
                      >
                        <span className="min-w-0 truncate text-[#18181B]">
                          {index + 1}. {item.item_name}
                        </span>
                        <span className="shrink-0 font-bold text-[#3F4756] tabular-nums">
                          &times;{item.quantity}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>

                {/* Preserved Decline Reason & Student Appeal Details */}
                {formatDeclineReasonText(
                  selectedRequest.decline_reason,
                  selectedRequest.decline_context
                ) ? (
                  <div className="rounded-xl border border-red-200 bg-[#FEE2E2]/70 p-4 text-xs text-[#991B1B]">
                    <p className="font-bold">Previous Decline Reason</p>
                    <p className="mt-1 font-medium text-[#18181B]">
                      {selectedRequest.decline_reason ?? "Declined"}
                    </p>
                    {selectedRequest.decline_context ? (
                      <p className="mt-0.5 text-[#3F4756]">
                        {selectedRequest.decline_context}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {selectedRequest.appeal_message ? (
                  <div className="rounded-xl border border-[#FDE68A] bg-[#FEF9C3] p-4 text-xs text-[#854D0E]">
                    <p className="font-bold">
                      Student Appeal Message
                      {selectedRequest.appealed_at
                        ? ` (${formatDateTimeLabel(selectedRequest.appealed_at)})`
                        : ""}
                    </p>
                    <p className="mt-1 text-[#18181B]">
                      {selectedRequest.appeal_message}
                    </p>
                  </div>
                ) : null}

                {/* Remarks or Structured Decline */}
                {selectedRequest.status === "Pending CI Review" ||
                selectedRequest.status === "Appealed" ? (
                  declineMode ? (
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
                            setReviewError(null);
                          }}
                          className="text-xs font-semibold text-[#52525B] hover:underline"
                        >
                          Cancel decline
                        </button>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="ci-decline-reason"
                          className="block text-xs font-semibold text-[#3F4756]"
                        >
                          Decline Reason{" "}
                          <span className="text-[#991B1B]">*</span>
                        </label>
                        <SearchableCombobox
                          id="ci-decline-reason"
                          name="decline_reason"
                          value={declineReason}
                          onChange={(val) => {
                            setDeclineReason(val);
                            setReviewError(null);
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
                          htmlFor="ci-decline-context"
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
                          id="ci-decline-context"
                          name="decline_context"
                          rows={3}
                          maxLength={1000}
                          required={declineReason === "Others"}
                          value={declineContext}
                          onChange={(e) => {
                            setDeclineContext(e.target.value);
                            setReviewError(null);
                          }}
                          placeholder={
                            declineReason === "Others"
                              ? "Explain why this request is being declined..."
                              : "Add more details or context for the student..."
                          }
                          className="w-full rounded-lg border border-[#CBD5E1] bg-white p-3 text-sm text-[#18181B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7]"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-[#CBD5E1] bg-white p-4">
                      <label
                        htmlFor="ci-remarks"
                        className="block text-xs font-semibold text-[#3F4756]"
                      >
                        Clinical Instructor Remarks (optional)
                      </label>
                      <textarea
                        id="ci-remarks"
                        name="ci_remarks"
                        rows={3}
                        maxLength={1000}
                        value={ciRemarks}
                        onChange={(e) => setCiRemarks(e.target.value)}
                        placeholder="e.g., Approved for RLE Ward 2 practice. Please inspect IV cannula gauge before pickup."
                        className="mt-2 w-full rounded-lg border border-[#CBD5E1] bg-white p-3 text-sm text-[#18181B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7]"
                      />
                    </div>
                  )
                ) : (
                  <div className="space-y-2 rounded-xl border border-[#CBD5E1] bg-white p-4 text-xs">
                    <p className="font-semibold text-[#18181B]">
                      Review Summary
                    </p>
                    <p className="text-[#52525B]">
                      CI Reviewed:{" "}
                      {formatDateTimeLabel(selectedRequest.ci_reviewed_at)}
                    </p>
                    {selectedRequest.ci_remarks ? (
                      <p className="rounded-lg bg-[#F8FAFC] p-2.5 text-[#18181B]">
                        <strong>CI Remarks:</strong>{" "}
                        {selectedRequest.ci_remarks}
                      </p>
                    ) : null}
                    {selectedRequest.csr_remarks ? (
                      <p className="rounded-lg bg-[#E7F2F8] p-2.5 text-[#005C8A]">
                        <strong>CSR Remarks:</strong>{" "}
                        {selectedRequest.csr_remarks}
                      </p>
                    ) : null}
                  </div>
                )}
              </div>

              {selectedRequest.status === "Pending CI Review" ||
              selectedRequest.status === "Appealed" ? (
                <SheetFooter className="border-t border-[#CBD5E1] bg-white px-5 py-4">
                  <div className="grid w-full grid-cols-2 gap-2.5">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={submittingDecision !== null}
                      onClick={() => void handleCiDecision("decline")}
                      className={
                        declineMode
                          ? "min-h-11 border-[#991B1B] bg-[#991B1B] text-xs font-semibold text-white hover:bg-red-800"
                          : "min-h-11 border-red-200 bg-white text-xs font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
                      }
                    >
                      {submittingDecision === "decline" ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>{declineMode ? "Confirm" : "Decline"}</span>
                    </Button>
                    <Button
                      type="button"
                      disabled={submittingDecision !== null}
                      onClick={() => void handleCiDecision("approve")}
                      className="min-h-11 bg-[#0070A8] text-xs font-semibold text-white hover:bg-[#005C8A]"
                    >
                      {submittingDecision === "approve" ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>Approve</span>
                    </Button>
                  </div>
                </SheetFooter>
              ) : null}
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </main>
  );
}
