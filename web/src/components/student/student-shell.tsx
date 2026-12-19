"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { pluralize } from "@/lib/format";
import {
  AlertCircle,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Home,
  Loader2,
  Package,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  Stethoscope,
  Trash2,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import type { AuthenticatedUser } from "@/lib/auth/server";
import type { BorrowingTransactionRecord } from "@/lib/borrowings";
import type { QrCyclePhase } from "@/lib/qr-protocol";
import {
  UserFacingError,
  formatOperatingHours,
  getSafeErrorMessage,
} from "@/lib/format";
import {
  getStatusPillButtonClass,
  getStatusTextClass,
  type SemanticTone,
} from "@/lib/status-colors";
import type {
  BorrowerCatalogResponse,
  CatalogProcedureBundle,
  ReservationRecord,
} from "@/lib/reservations";
import {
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

type StudentTab = "home" | "browse" | "qr" | "requests" | "profile";
type BrowseMode = "procedures" | "items";
type ItemSupplyFilter = "all" | "reusable" | "disposable";
type RequestFilter =
  | "all"
  | "Pending CI Review"
  | "Pending CSR Review"
  | "Appealed"
  | "Approved"
  | "Declined";

interface BookingDraftItem {
  item_id: number;
  sku_code: string;
  item_name: string;
  category: string;
  is_disposable: boolean;
  quantity: number;
  available_quantity: number;
}

interface StudentShellProps {
  user: AuthenticatedUser;
  identityQrToken: string;
  initialQrPhase: QrCyclePhase;
  initialCatalog: BorrowerCatalogResponse;
  initialReservations: ReservationRecord[];
  initialBorrowings: BorrowingTransactionRecord[];
  defaultTodayIso: string;
  defaultTomorrowIso: string;
}

export function StudentShell({
  user,
  identityQrToken,
  initialQrPhase,
  initialCatalog,
  initialReservations,
  initialBorrowings,
  defaultTodayIso,
  defaultTomorrowIso,
}: StudentShellProps) {
  const [activeTab, setActiveTab] = useState<StudentTab>("home");
  const [browseMode, setBrowseMode] = useState<BrowseMode>("procedures");
  const [catalog, setCatalog] =
    useState<BorrowerCatalogResponse>(initialCatalog);
  const [showAllLevels, setShowAllLevels] = useState(false);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [selectedItemType, setSelectedItemType] =
    useState<ItemSupplyFilter>("all");
  const [liveQrToken, setLiveQrToken] = useState(identityQrToken);
  const [liveQrPhase, setLiveQrPhase] = useState<QrCyclePhase>(initialQrPhase);

  // Ad-hoc cart map: item_id -> quantity
  const [adHocCart, setAdHocCart] = useState<Record<number, number>>({});

  // Booking sheet state
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingProcedure, setBookingProcedure] =
    useState<CatalogProcedureBundle | null>(null);
  const [draftItems, setDraftItems] = useState<BookingDraftItem[]>([]);
  const [extraItemId, setExtraItemId] = useState("");
  const [reservedDate, setReservedDate] = useState(defaultTomorrowIso);
  const [returnDate, setReturnDate] = useState(defaultTomorrowIso);
  const [returnTime, setReturnTime] = useState("17:00");
  const [timeSlot, setTimeSlot] = useState<string>(RESERVATION_TIME_SLOTS[0]);
  const [instructorId, setInstructorId] = useState<string>(
    initialCatalog.instructors[0] ? String(initialCatalog.instructors[0].id) : ""
  );
  const [submitting, setSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);

  // Reservations & Borrowings list state
  const [reservations, setReservations] =
    useState<ReservationRecord[]>(initialReservations);
  const [borrowings, setBorrowings] =
    useState<BorrowingTransactionRecord[]>(initialBorrowings);
  const [userStatus, setUserStatus] = useState<AuthenticatedUser["status"]>(
    user.status
  );
  const [loadingReservations, setLoadingReservations] = useState(false);
  const [requestFilter, setRequestFilter] = useState<RequestFilter>("all");
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});
  const [cancellingId, setCancellingId] = useState<number | null>(null);

  // Appeal sheet state
  const [appealTarget, setAppealTarget] = useState<ReservationRecord | null>(
    null
  );
  const [appealMessage, setAppealMessage] = useState("");
  const [appealDate, setAppealDate] = useState(defaultTomorrowIso);
  const [appealReturnDate, setAppealReturnDate] = useState(defaultTomorrowIso);
  const [appealReturnTime, setAppealReturnTime] = useState("17:00");
  const [appealTimeSlot, setAppealTimeSlot] = useState<string>(
    RESERVATION_TIME_SLOTS[0]
  );
  const [appealDraftItems, setAppealDraftItems] = useState<BookingDraftItem[]>(
    []
  );
  const [appealExtraItemId, setAppealExtraItemId] = useState("");
  const [appealError, setAppealError] = useState<string | null>(null);
  const [submittingAppeal, setSubmittingAppeal] = useState(false);

  const studentLevel = user.year_level ?? 1;
  const activeTerm = catalog.activeTerm;
  const intakeOpen = Boolean(activeTerm?.reservation_intake_open);
  const isFrozen = userStatus === "Clearance Freeze";
  const isTermWindowClosed = Boolean(
    activeTerm && defaultTodayIso > activeTerm.end_date
  );
  const minPickupDate = activeTerm
    ? defaultTodayIso > activeTerm.start_date
      ? defaultTodayIso
      : activeTerm.start_date
    : defaultTodayIso;
  const maxPickupDate = activeTerm?.end_date;
  const clampedDefaultPickupDate = (() => {
    let candidate = defaultTomorrowIso;
    if (candidate < minPickupDate) candidate = minPickupDate;
    if (maxPickupDate && candidate > maxPickupDate) candidate = maxPickupDate;
    return candidate;
  })();

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [activeTab]);

  const refreshReservations = useCallback(async () => {
    setLoadingReservations(true);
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
      setLoadingReservations(false);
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

  async function handleToggleAllLevels() {
    const nextShowAll = !showAllLevels;
    setShowAllLevels(nextShowAll);
    setLoadingCatalog(true);
    try {
      const scope = nextShowAll ? "all" : "default";
      const response = await fetch(`/api/catalog?scope=${scope}`, {
        cache: "no-store",
      });
      const data = (await response.json()) as BorrowerCatalogResponse & {
        error?: string;
      };
      if (!response.ok || !data.procedures) {
        throw new UserFacingError(
          data.error ?? "Unable to update curriculum filter."
        );
      }
      setCatalog(data);
    } catch (error) {
      toast.error(
        getSafeErrorMessage(
          error,
          "Unable to load Clinical Procedures. Please try again."
        )
      );
      setShowAllLevels(!nextShowAll);
    } finally {
      setLoadingCatalog(false);
    }
  }

  const filteredProcedures = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    const list = catalog.procedures.filter((proc) => {
      if (!q) return true;
      const hitName = proc.procedure_name.toLowerCase().includes(q);
      const hitDesc = proc.description.toLowerCase().includes(q);
      const hitItem = proc.equipment.some(
        (eqItem) =>
          eqItem.item_name.toLowerCase().includes(q) ||
          eqItem.sku_code.toLowerCase().includes(q)
      );
      return hitName || hitDesc || hitItem;
    });

    return [...list].sort((a, b) => {
      if (a.target_year_level !== b.target_year_level) {
        return a.target_year_level - b.target_year_level;
      }
      return a.procedure_name.localeCompare(b.procedure_name);
    });
  }, [catalog.procedures, catalogSearch]);

  const filteredInventory = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return catalog.inventory.filter((item) => {
      if (selectedItemType === "disposable" && !item.is_disposable) {
        return false;
      }
      if (selectedItemType === "reusable" && item.is_disposable) {
        return false;
      }
      if (selectedCategory !== "all" && item.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.item_name.toLowerCase().includes(q) ||
        item.sku_code.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [catalog.inventory, catalogSearch, selectedCategory, selectedItemType]);

  const adHocEntries = useMemo(() => {
    const byId = new Map(catalog.inventory.map((i) => [i.id, i]));
    return Object.entries(adHocCart)
      .filter(([, qty]) => qty > 0)
      .map(([idStr, qty]) => {
        const item = byId.get(Number(idStr));
        return item ? { item, quantity: qty } : null;
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [adHocCart, catalog.inventory]);

  const reservationCounts = useMemo(() => {
    let pendingCi = 0;
    let pendingCsr = 0;
    let appealed = 0;
    let approved = 0;
    for (const res of reservations) {
      if (res.status === "Pending CI Review") pendingCi += 1;
      else if (res.status === "Pending CSR Review") pendingCsr += 1;
      else if (res.status === "Appealed") appealed += 1;
      else if (res.status === "Approved" || res.status === "Fulfilled") {
        approved += 1;
      }
    }
    return { pendingCi, pendingCsr, appealed, approved };
  }, [reservations]);

  const approvedPickups = useMemo(
    () => reservations.filter((r) => r.status === "Approved"),
    [reservations]
  );

  const activeBorrowings = useMemo(
    () => borrowings.filter((b) => b.status !== "Returned"),
    [borrowings]
  );

  const filteredReservations = useMemo(() => {
    if (requestFilter === "all") return reservations;
    if (requestFilter === "Declined") {
      return reservations.filter(
        (r) =>
          r.status === "CI Declined" ||
          r.status === "CSR Declined" ||
          r.status === "Cancelled"
      );
    }
    if (requestFilter === "Approved") {
      return reservations.filter(
        (r) => r.status === "Approved" || r.status === "Fulfilled"
      );
    }
    return reservations.filter((r) => r.status === requestFilter);
  }, [reservations, requestFilter]);

  function openProcedureBooking(proc: CatalogProcedureBundle) {
    setBookingProcedure(proc);
    setDraftItems(
      proc.equipment.map((eqItem) => ({
        item_id: eqItem.item_id,
        sku_code: eqItem.sku_code,
        item_name: eqItem.item_name,
        category: eqItem.category,
        is_disposable: eqItem.is_disposable,
        quantity:
          eqItem.available_quantity > 0
            ? Math.min(eqItem.standard_quantity, eqItem.available_quantity)
            : eqItem.standard_quantity,
        available_quantity: eqItem.available_quantity,
      }))
    );
    setExtraItemId("");
    setBookingError(null);
    setReservedDate(clampedDefaultPickupDate);
    setReturnDate(clampedDefaultPickupDate);
    setReturnTime("17:00");
    if (!instructorId && catalog.instructors[0]) {
      setInstructorId(String(catalog.instructors[0].id));
    }
    setBookingOpen(true);
  }

  function openAdHocBooking() {
    if (adHocEntries.length === 0) return;
    setBookingProcedure(null);
    setDraftItems(
      adHocEntries.map(({ item, quantity }) => ({
        item_id: item.id,
        sku_code: item.sku_code,
        item_name: item.item_name,
        category: item.category,
        is_disposable: item.is_disposable,
        quantity:
          item.available_quantity > 0
            ? Math.min(quantity, item.available_quantity)
            : quantity,
        available_quantity: item.available_quantity,
      }))
    );
    setExtraItemId("");
    setBookingError(null);
    setReservedDate(clampedDefaultPickupDate);
    setReturnDate(clampedDefaultPickupDate);
    setReturnTime("17:00");
    if (!instructorId && catalog.instructors[0]) {
      setInstructorId(String(catalog.instructors[0].id));
    }
    setBookingOpen(true);
  }

  function setDraftItemQty(itemId: number, nextQty: number) {
    setDraftItems((prev) =>
      prev.map((item) => {
        if (item.item_id !== itemId) return item;
        if (item.available_quantity <= 0) return item;
        return {
          ...item,
          quantity: Math.min(item.available_quantity, Math.max(1, nextQty)),
        };
      })
    );
  }

  function removeDraftItem(itemId: number) {
    setDraftItems((prev) => prev.filter((item) => item.item_id !== itemId));
  }

  function handleAddExtraItem() {
    const idNum = Number(extraItemId);
    if (!idNum) return;
    const found = catalog.inventory.find((i) => i.id === idNum);
    if (
      !found ||
      found.condition_status !== "Available" ||
      found.available_quantity <= 0
    ) {
      return;
    }

    setDraftItems((prev) => {
      if (prev.some((i) => i.item_id === found.id)) {
        return prev.map((i) =>
          i.item_id === found.id
            ? {
                ...i,
                quantity: Math.min(found.available_quantity, i.quantity + 1),
              }
            : i
        );
      }
      return [
        ...prev,
        {
          item_id: found.id,
          sku_code: found.sku_code,
          item_name: found.item_name,
          category: found.category,
          is_disposable: found.is_disposable,
          quantity: 1,
          available_quantity: found.available_quantity,
        },
      ];
    });
    setExtraItemId("");
  }

  function setAdHocCartQty(itemId: number, nextQty: number) {
    const item = catalog.inventory.find((i) => i.id === itemId);
    const maxAvail =
      item && item.condition_status === "Available"
        ? item.available_quantity
        : 0;

    setAdHocCart((prev) => {
      const clamped = Math.min(maxAvail, Math.max(0, nextQty));
      if (clamped === 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return { ...prev, [itemId]: clamped };
    });
  }

  async function handleSubmitReservation(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setBookingError(null);

    if (draftItems.length === 0) {
      setBookingError("Keep at least one apparatus or supply item in the kit.");
      return;
    }

    if (!instructorId) {
      setBookingError("Select a verified Clinical Instructor to endorse this request.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instructor_id: Number(instructorId),
          procedure_id: bookingProcedure ? bookingProcedure.id : null,
          reserved_date: reservedDate,
          return_date: returnDate < reservedDate ? reservedDate : returnDate,
          return_time: returnTime,
          time_slot: timeSlot,
          items: draftItems.map((i) => ({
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
        setBookingError(data.error ?? "Unable to submit reservation request.");
        return;
      }

      toast.success(
        `${data.reservation.code} submitted for Clinical Instructor review.`
      );
      setBookingOpen(false);
      if (!bookingProcedure) {
        setAdHocCart({});
      }
      await refreshReservations();
      dispatchNotificationRefresh();
      setActiveTab("requests");
    } catch {
      setBookingError("Network error while submitting reservation.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelReservation(reservationId: number, code: string) {
    setCancellingId(reservationId);
    try {
      const response = await fetch(`/api/reservations/${reservationId}/cancel`, {
        method: "POST",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "Unable to cancel reservation.");
        return;
      }
      toast.success(`${code} cancelled.`);
      await refreshReservations();
    } finally {
      setCancellingId(null);
    }
  }

  function openAppealSheet(res: ReservationRecord) {
    setAppealTarget(res);
    setAppealMessage("");
    setAppealDate(
      res.reserved_date >= minPickupDate
        ? res.reserved_date
        : clampedDefaultPickupDate
    );
    const nextAppealDate =
      res.reserved_date >= minPickupDate
        ? res.reserved_date
        : clampedDefaultPickupDate;
    setAppealReturnDate(
      res.return_date && res.return_date >= nextAppealDate
        ? res.return_date
        : nextAppealDate
    );
    setAppealReturnTime(res.return_time ?? "17:00");
    setAppealTimeSlot(res.time_slot);
    setAppealDraftItems(
      res.items.map((item) => {
        const live = catalog.inventory.find((i) => i.id === item.item_id);
        const avail = live?.available_quantity ?? item.available_quantity;
        return {
          item_id: item.item_id,
          sku_code: item.sku_code,
          item_name: item.item_name,
          category: item.category,
          is_disposable: item.is_disposable,
          quantity: avail > 0 ? Math.min(item.quantity, avail) : item.quantity,
          available_quantity: avail,
        };
      })
    );
    setAppealExtraItemId("");
    setAppealError(null);
  }

  function setAppealDraftItemQty(itemId: number, nextQty: number) {
    setAppealDraftItems((prev) =>
      prev.map((item) => {
        if (item.item_id !== itemId) return item;
        if (item.available_quantity <= 0) return item;
        return {
          ...item,
          quantity: Math.min(item.available_quantity, Math.max(1, nextQty)),
        };
      })
    );
  }

  function removeAppealDraftItem(itemId: number) {
    setAppealDraftItems((prev) => prev.filter((i) => i.item_id !== itemId));
  }

  function handleAddAppealExtraItem() {
    const idNum = Number(appealExtraItemId);
    if (!idNum) return;
    const found = catalog.inventory.find((i) => i.id === idNum);
    if (
      !found ||
      found.condition_status !== "Available" ||
      found.available_quantity <= 0
    ) {
      return;
    }

    setAppealDraftItems((prev) => {
      if (prev.some((i) => i.item_id === found.id)) {
        return prev.map((i) =>
          i.item_id === found.id
            ? {
                ...i,
                quantity: Math.min(found.available_quantity, i.quantity + 1),
              }
            : i
        );
      }
      return [
        ...prev,
        {
          item_id: found.id,
          sku_code: found.sku_code,
          item_name: found.item_name,
          category: found.category,
          is_disposable: found.is_disposable,
          quantity: 1,
          available_quantity: found.available_quantity,
        },
      ];
    });
    setAppealExtraItemId("");
  }

  async function handleSubmitAppeal(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!appealTarget) return;
    setAppealError(null);

    if (appealMessage.trim().length < 5) {
      setAppealError(
        "Explain your reason for appealing (at least 5 characters)."
      );
      return;
    }

    if (appealDraftItems.length === 0) {
      setAppealError("Keep at least one item in your request.");
      return;
    }

    setSubmittingAppeal(true);
    try {
      const response = await fetch(
        `/api/reservations/${appealTarget.id}/appeal`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            appeal_message: appealMessage.trim(),
            reserved_date: appealDate,
            return_date:
              appealReturnDate < appealDate ? appealDate : appealReturnDate,
            return_time: appealReturnTime,
            time_slot: appealTimeSlot,
            items: appealDraftItems.map((i) => ({
              item_id: i.item_id,
              quantity: i.quantity,
            })),
          }),
        }
      );

      const data = (await response.json()) as {
        reservation?: ReservationRecord;
        error?: string;
      };

      if (!response.ok || !data.reservation) {
        setAppealError(data.error ?? "Unable to submit appeal.");
        return;
      }

      toast.success(
        `Appeal submitted for ${data.reservation.code} and sent to the original reviewer.`
      );
      setAppealTarget(null);
      await refreshReservations();
      dispatchNotificationRefresh();
    } catch {
      setAppealError("Network error while submitting appeal.");
    } finally {
      setSubmittingAppeal(false);
    }
  }

  const availableAppealExtraItems = useMemo(() => {
    const selectedIds = new Set(appealDraftItems.map((d) => d.item_id));
    return catalog.inventory
      .filter((item) => !selectedIds.has(item.id))
      .sort((a, b) =>
        a.item_name.localeCompare(b.item_name, undefined, {
          numeric: true,
          sensitivity: "base",
        })
      );
  }, [catalog.inventory, appealDraftItems]);

  const availableExtraItems = useMemo(() => {
    const selectedIds = new Set(draftItems.map((d) => d.item_id));
    return catalog.inventory
      .filter((item) => !selectedIds.has(item.id))
      .sort((a, b) =>
        a.item_name.localeCompare(b.item_name, undefined, {
          numeric: true,
          sensitivity: "base",
        })
      );
  }, [catalog.inventory, draftItems]);

  return (
    <main className="min-h-screen bg-surface-canvas sm:py-6">
      <div className="bg-st-brand mx-auto flex min-h-screen w-full max-w-md flex-col overflow-clip sm:min-h-[820px] sm:rounded-3xl sm:border sm:border-border/30 sm:shadow-lg">
        {/* Student Mobile Header */}
        <header className="px-5 pt-6 pb-5 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[#D6EEFA]">
                HTU CNHS Nursing Student
              </p>
              <h1 className="mt-1 font-serif text-2xl font-bold leading-snug text-white">
                Hello, {user.full_name.split(" ")[0]}
              </h1>
              <p className="mt-0.5 text-xs text-[#E0F2FE] tabular-nums">
                {user.id_number}, Level {studentLevel} (
                {user.department ?? "BS Nursing"})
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
              {isFrozen ? (
                <>
                  <ShieldAlert className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  <span>Clearance Freeze</span>
                </>
              ) : (
                <>
                  <CheckCircle2
                    className="mr-1 h-3.5 w-3.5"
                    aria-hidden="true"
                  />
                  <span>Clearance Good</span>
                </>
              )}
            </Badge>

            {activeTerm ? (
              <span className="text-[11px] font-medium text-[#E0F2FE] tabular-nums">
                AY {activeTerm.school_year}, Tri {activeTerm.trimester}
              </span>
            ) : null}
          </div>
        </header>

        {/* Rounded Cool-Gray Content Sheet */}
        <section className="flex-1 space-y-4 overflow-y-auto scroll-pb-24 rounded-t-[28px] bg-surface-canvas px-4 pt-5 pb-24">
          <PushPermissionPrompt />
          {isFrozen ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-[#FEE2E2] p-3.5 text-xs text-[#991B1B]"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">Account Clearance Freeze Active</p>
                <p className="mt-0.5">
                  You may browse procedures and view your QR pass, but new
                  equipment reservations are paused until the CSR Custodian
                  clears your account.
                </p>
              </div>
            </div>
          ) : null}

          {activeTab === "home" ? (
            <div className="space-y-4">
              {/* Active Term Card */}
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
                <CardContent className="pt-0">
                  <div className="grid grid-cols-3 divide-x divide-[#E2E8F0] rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-center">
                    <div className="px-2 py-2.5">
                      <p className={`text-[10px] font-semibold ${getStatusTextClass("waiting")}`}>
                        Waiting
                      </p>
                      <p className={`mt-0.5 text-lg font-bold tabular-nums ${getStatusTextClass("waiting")}`}>
                        {reservationCounts.pendingCi}
                      </p>
                    </div>
                    <div className="px-2 py-2.5">
                      <p className={`text-[10px] font-semibold ${getStatusTextClass("pending")}`}>
                        Pending
                      </p>
                      <p className={`mt-0.5 text-lg font-bold tabular-nums ${getStatusTextClass("pending")}`}>
                        {reservationCounts.pendingCsr}
                      </p>
                    </div>
                    <div className="px-2 py-2.5">
                      <p className={`text-[10px] font-semibold ${getStatusTextClass("approved")}`}>
                        Approved
                      </p>
                      <p className={`mt-0.5 text-lg font-bold tabular-nums ${getStatusTextClass("approved")}`}>
                        {reservationCounts.approved}
                      </p>
                    </div>
                  </div>

                  <Button
                    type="button"
                    onClick={() => setActiveTab("browse")}
                    className="mt-3 min-h-11 w-full rounded-xl bg-[#0070A8] text-sm font-semibold text-white hover:bg-[#005C8A]"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Reserve</span>
                  </Button>
                </CardContent>
              </Card>

              {/* Default Curriculum Kits Quick Preview */}
              <Card className="border-[#CBD5E1] bg-white shadow-sm">
                <CardHeader className="pb-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-2 text-sm font-semibold text-[#18181B]">
                      <Stethoscope
                        className="h-4 w-4 text-[#006CA7]"
                        aria-hidden="true"
                      />
                      <span>Level {studentLevel} Recommended Kits</span>
                    </CardTitle>
                    <button
                      type="button"
                      onClick={() => setActiveTab("browse")}
                      className="inline-flex min-h-10 items-center px-1 text-xs font-semibold text-[#005C8A] hover:underline"
                    >
                      Browse all
                    </button>
                  </div>
                  <CardDescription className="text-xs text-[#52525B]">
                    Mapped to Level {studentLevel}, Trimester{" "}
                    {activeTerm?.trimester ?? 1}. Irregular students can view
                    all levels in Browse.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 pt-0">
                  {catalog.procedures.slice(0, 3).map((proc) => (
                    <div
                      key={proc.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#18181B]">
                          {proc.procedure_name}
                        </p>
                        <p className="mt-0.5 text-xs text-[#52525B] tabular-nums">
                          {pluralize(proc.equipment.length, "item")}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        disabled={!intakeOpen || isFrozen}
                        onClick={() => openProcedureBooking(proc)}
                        className="min-h-11 shrink-0 bg-[#0070A8] px-3.5 text-xs font-semibold text-white hover:bg-[#005C8A]"
                      >
                        Reserve
                      </Button>
                    </div>
                  ))}
                  {catalog.procedures.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-3 text-xs text-[#52525B]">
                      No procedure bundles mapped for Level {studentLevel},
                      Trimester {activeTerm?.trimester ?? 1}. Open Browse and
                      toggle &ldquo;Show all year levels&rdquo; to view other
                      kits.
                    </p>
                  ) : null}
                </CardContent>
              </Card>

              {/* Active Borrowed Equipment Summary */}
              {activeBorrowings.length > 0 ? (
                <Card className="border-[#CBD5E1] bg-white shadow-sm">
                  <CardHeader className="pb-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="flex items-center gap-2 text-sm font-semibold text-[#18181B]">
                        <Package
                          className="h-4 w-4 text-[#006CA7]"
                          aria-hidden="true"
                        />
                        <span>Active Borrowed Equipment</span>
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
                            `Counter Kit (${tx.items.length} apparatus)`}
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

              {/* Recent Reservations */}
              <Card className="border-[#CBD5E1] bg-white shadow-sm">
                <CardHeader className="pb-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-2 text-sm font-semibold text-[#18181B]">
                      <ClipboardList
                        className="h-4 w-4 text-[#006CA7]"
                        aria-hidden="true"
                      />
                      <span>Recent Reservations</span>
                    </CardTitle>
                    <button
                      type="button"
                      onClick={() => setActiveTab("requests")}
                      className="text-xs font-semibold text-[#005C8A] hover:underline"
                    >
                      View all ({reservations.length})
                    </button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2.5 pt-0">
                  {reservations.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-3 text-xs text-[#52525B]">
                      No reservations submitted yet. Select a Clinical Procedure
                      or individual apparatus to place your first request.
                    </p>
                  ) : (
                    reservations.slice(0, 3).map((res) => (
                      <button
                        key={res.id}
                        type="button"
                        onClick={() => setActiveTab("requests")}
                        className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-left transition-colors hover:bg-[#EDF4F8]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#005C8A] tabular-nums">
                            {res.code}
                          </span>
                          <ReservationStatusBadge status={res.status} />
                        </div>
                        <p className="mt-1 truncate text-sm font-semibold text-[#18181B]">
                          {res.procedure?.procedure_name ??
                            `Ad-Hoc Kit (${res.items.length} items)`}
                        </p>
                        <p className="mt-0.5 text-xs text-[#52525B] tabular-nums">
                          {formatShortDate(res.reserved_date)},{" "}
                          {res.time_slot}
                        </p>
                      </button>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          ) : null}

          {activeTab === "browse" ? (
            <div className="space-y-3.5">
              {/* Sub-mode tabs */}
              <Tabs
                value={browseMode}
                onValueChange={(v) => setBrowseMode(v as BrowseMode)}
                className="w-full"
              >
                <TabsList className="grid h-11 w-full grid-cols-2 rounded-xl bg-[#F4F4F5] p-1 shadow-sm">
                  <TabsTrigger
                    value="procedures"
                    className="rounded-lg text-xs font-semibold text-[#005C8A] data-active:bg-white data-active:text-[#005C8A] data-active:shadow-sm data-active:font-bold"
                  >
                    Procedures
                  </TabsTrigger>
                  <TabsTrigger
                    value="items"
                    className="rounded-lg text-xs font-semibold text-[#005C8A] data-active:bg-white data-active:text-[#005C8A] data-active:shadow-sm data-active:font-bold"
                  >
                    Items
                  </TabsTrigger>
                </TabsList>
              </Tabs>

              {/* Search Landmark */}
              <search className="block">
                <label htmlFor="student-catalog-search" className="sr-only">
                  Search procedures or apparatus
                </label>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#52525B]"
                    aria-hidden="true"
                  />
                  <Input
                    id="student-catalog-search"
                    name="q"
                    type="search"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder={
                      browseMode === "procedures"
                        ? "Search procedures or apparatus..."
                        : "Search apparatus by name or SKU..."
                    }
                    className="min-h-11 rounded-xl border-[#CBD5E1] bg-white pl-10 text-base text-[#18181B]"
                  />
                </div>
              </search>

              {browseMode === "procedures" ? (
                <div className="space-y-3">
                  {/* Curriculum Filter Toggle (Irregular Student Override) */}
                  <Card className="border-[#CBD5E1] bg-white shadow-sm">
                    <CardContent className="p-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#18181B]">
                            {showAllLevels
                              ? "All Year Levels & Trimesters"
                              : `Default: Level ${studentLevel}, Trimester ${activeTerm?.trimester ?? 1}`}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#52525B] tabular-nums">
                            {showAllLevels
                              ? `Showing ${filteredProcedures.length} of ${catalog.totalProcedureCount} curriculum kits (sorted by year level)`
                              : `Showing ${filteredProcedures.length} kits for your level (${catalog.totalProcedureCount} total across Levels I to IV)`}
                          </p>
                        </div>
                        {loadingCatalog ? (
                          <Loader2
                            className="h-4 w-4 shrink-0 animate-spin text-[#006CA7]"
                            aria-hidden="true"
                          />
                        ) : null}
                      </div>

                      <label
                        htmlFor="toggle-all-levels"
                        className="mt-2.5 flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs font-medium text-[#18181B]"
                      >
                        <input
                          id="toggle-all-levels"
                          type="checkbox"
                          checked={showAllLevels}
                          onChange={() => void handleToggleAllLevels()}
                          disabled={loadingCatalog}
                          className="h-4 w-4 accent-[#006CA7]"
                        />
                        <span>
                          Show all year levels (Irregular / cross-level)
                        </span>
                      </label>
                    </CardContent>
                  </Card>

                  {filteredProcedures.length === 0 ? (
                    <Card className="border-[#CBD5E1] bg-white shadow-sm">
                      <CardContent className="p-5 text-center">
                        <p className="text-sm font-semibold text-[#18181B]">
                          No matching procedure bundles
                        </p>
                        <p className="mt-1 text-xs text-[#52525B]">
                          {showAllLevels
                            ? "Try clearing your search filter."
                            : "Try toggling \"Show all year levels\" above to browse kits from other levels."}
                        </p>
                      </CardContent>
                    </Card>
                  ) : (
                    filteredProcedures.map((proc) => (
                      <Card
                        key={proc.id}
                        className="border-[#CBD5E1] bg-white shadow-sm"
                      >
                        <CardContent className="space-y-3 p-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h2 className="text-base font-bold leading-snug text-[#18181B]">
                                {proc.procedure_name}
                              </h2>
                              <p className="mt-1 text-xs text-[#52525B] tabular-nums">
                                {pluralize(proc.equipment.length, "item")}
                                {showAllLevels
                                  ? ` · Level ${proc.target_year_level}`
                                  : ""}
                                {showAllLevels &&
                                proc.target_year_level !== studentLevel
                                  ? " (Cross-Level)"
                                  : ""}
                              </p>
                            </div>
                            <Badge
                              className={
                                proc.all_items_in_stock
                                  ? "shrink-0 bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]"
                                  : "shrink-0 bg-[#FEF3C7] text-[#92400E] hover:bg-[#FEF3C7]"
                              }
                            >
                              {proc.all_items_in_stock
                                ? "In stock"
                                : "Low stock"}
                            </Badge>
                          </div>

                          <Button
                            type="button"
                            disabled={!intakeOpen || isFrozen}
                            onClick={() => openProcedureBooking(proc)}
                            className="min-h-11 w-full rounded-xl bg-[#0070A8] text-sm font-semibold text-white hover:bg-[#005C8A]"
                          >
                            Reserve kit
                          </Button>
                        </CardContent>
                      </Card>
                    ))
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Reusable vs Disposable Type Filter */}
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
                        aria-pressed={selectedItemType === opt.value}
                        onClick={() => setSelectedItemType(opt.value)}
                        className={`min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors ${
                          selectedItemType === opt.value
                            ? "border-[#006CA7] bg-[#006CA7] text-white"
                            : "border-[#CBD5E1] bg-white text-[#3F4756]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* Category filter pills */}
                  <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                    <button
                      type="button"
                      onClick={() => setSelectedCategory("all")}
                      className={`min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors ${
                        selectedCategory === "all"
                          ? "border-[#006CA7] bg-[#006CA7] text-white"
                          : "border-[#CBD5E1] bg-white text-[#3F4756]"
                      }`}
                    >
                      All Categories
                    </button>
                    {catalog.categories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors ${
                          selectedCategory === cat
                            ? "border-[#006CA7] bg-[#006CA7] text-white"
                            : "border-[#CBD5E1] bg-white text-[#3F4756]"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  {adHocEntries.length > 0 ? (
                    <Card className="border-[#006CA7]/40 bg-[#E7F2F8] shadow-sm">
                      <CardContent className="flex items-center justify-between gap-3 p-3.5">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#005C8A] tabular-nums">
                            Ad-Hoc Kit Ready ({adHocEntries.length} item
                            {adHocEntries.length === 1 ? "" : "s"})
                          </p>
                          <p className="truncate text-[11px] text-[#3F4756]">
                            {adHocEntries
                              .map((e) => `${e.item.item_name} x${e.quantity}`)
                              .join(", ")}
                          </p>
                        </div>
                        <Button
                          type="button"
                          disabled={!intakeOpen || isFrozen}
                          onClick={openAdHocBooking}
                          className="min-h-10 shrink-0 rounded-lg bg-[#0070A8] px-3 text-xs font-semibold text-white hover:bg-[#005C8A]"
                        >
                          Reserve Kit
                        </Button>
                      </CardContent>
                    </Card>
                  ) : null}

                  {filteredInventory.length === 0 ? (
                    <Card className="border-[#CBD5E1] bg-white shadow-sm">
                      <CardContent className="p-5 text-center">
                        <p className="text-sm font-semibold text-[#18181B]">
                          No matching equipment items
                        </p>
                        <p className="mt-1 text-xs text-[#52525B]">
                          Try a different search term or reset your category
                          filter.
                        </p>
                        {catalogSearch ||
                        selectedCategory !== "all" ||
                        selectedItemType !== "all" ? (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              setCatalogSearch("");
                              setSelectedCategory("all");
                              setSelectedItemType("all");
                            }}
                            className="mt-3 min-h-11 border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#005C8A]"
                          >
                            Clear filters
                          </Button>
                        ) : null}
                      </CardContent>
                    </Card>
                  ) : (
                    filteredInventory.map((item) => {
                      const qty = adHocCart[item.id] ?? 0;
                      const available =
                        item.condition_status === "Available" &&
                        item.available_quantity > 0;
                      return (
                        <Card
                          key={item.id}
                          className="border-[#CBD5E1] bg-white shadow-sm"
                        >
                          <CardContent className="flex items-center justify-between gap-3 p-3.5">
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold leading-snug text-[#18181B]">
                                {item.item_name}
                              </p>
                              <p
                                className={`mt-1 text-xs font-medium tabular-nums ${
                                  available
                                    ? "text-[#166534]"
                                    : "text-[#991B1B]"
                                }`}
                              >
                                {available
                                  ? `${item.available_quantity} available`
                                  : "Out of stock"}
                              </p>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              {qty > 0 ? (
                                <QuantityStepperInput
                                  size="touch"
                                  plusVariant="primary"
                                  value={qty}
                                  min={0}
                                  max={item.available_quantity}
                                  itemLabel={item.item_name}
                                  incrementDisabled={
                                    !available || qty >= item.available_quantity
                                  }
                                  onChange={(nextQty) =>
                                    setAdHocCartQty(item.id, nextQty)
                                  }
                                />
                              ) : (
                                <Button
                                  type="button"
                                  variant="outline"
                                  disabled={!available || !intakeOpen || isFrozen}
                                  onClick={() => setAdHocCartQty(item.id, 1)}
                                  className="min-h-11 border-[#CBD5E1] bg-white px-3.5 text-xs font-semibold text-[#005C8A] hover:bg-[#E7F2F8]"
                                >
                                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Add</span>
                                </Button>
                              )}
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          ) : null}

          {activeTab === "qr" ? (
            <BorrowerQrPass
              user={{
                id_number: user.id_number,
                full_name: user.full_name,
                role: "Nursing Student",
                year_level: studentLevel,
                department: user.department,
                status: userStatus,
              }}
              identityQrToken={liveQrToken}
              qrPhase={liveQrPhase}
              approvedReservations={approvedPickups}
              borrowings={borrowings}
              onRefreshQr={() => void refreshReservations()}
              refreshingQr={loadingReservations}
            />
          ) : null}

          {activeTab === "requests" ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-serif text-lg font-bold text-[#18181B]">
                  Requests
                </h2>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void refreshReservations()}
                  disabled={loadingReservations}
                  className="min-h-9 border-[#CBD5E1] bg-white text-xs text-[#3F4756]"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loadingReservations ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  <span>Refresh</span>
                </Button>
              </div>

              <div
                role="tablist"
                aria-label="Filter requests by status"
                className="flex gap-1 overflow-x-auto rounded-lg bg-[#F4F4F5] p-1 no-scrollbar"
              >
                {(
                  [
                    {
                      key: "all",
                      label: `All (${reservations.length})`,
                      tone: "active" as SemanticTone,
                    },
                    {
                      key: "Pending CI Review",
                      label: `Waiting (${reservationCounts.pendingCi})`,
                      tone: "waiting" as SemanticTone,
                    },
                    {
                      key: "Pending CSR Review",
                      label: `Pending (${reservationCounts.pendingCsr})`,
                      tone: "pending" as SemanticTone,
                    },
                    {
                      key: "Appealed",
                      label: `Appealed (${reservationCounts.appealed})`,
                      tone: "pending" as SemanticTone,
                    },
                    {
                      key: "Approved",
                      label: `Approved (${reservationCounts.approved})`,
                      tone: "approved" as SemanticTone,
                    },
                    {
                      key: "Declined",
                      label: "Declined",
                      tone: "danger" as SemanticTone,
                    },
                  ] as const
                ).map((pill) => {
                  const isSelected = requestFilter === pill.key;
                  return (
                    <button
                      key={pill.key}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => setRequestFilter(pill.key)}
                      className={`min-h-9 shrink-0 rounded-md px-3 text-xs tabular-nums transition-all ${getStatusPillButtonClass(pill.tone, isSelected)}`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>

              {filteredReservations.length === 0 ? (
                <Card className="border-[#CBD5E1] bg-white shadow-sm">
                  <CardContent className="p-6 text-center">
                    <ClipboardList
                      className="mx-auto h-6 w-6 text-[#52525B]"
                      aria-hidden="true"
                    />
                    <p className="mt-2 text-sm font-semibold text-[#18181B]">
                      No matching reservations
                    </p>
                    <p className="mt-1 text-xs text-[#52525B]">
                      Submit a Clinical Procedure bundle or ad-hoc kit from the
                      Browse tab.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                filteredReservations.map((res) => {
                  const isExpanded = Boolean(expandedIds[res.id]);
                  const canCancel =
                    res.status === "Pending CI Review" ||
                    res.status === "Pending CSR Review";

                  return (
                    <Card
                      key={res.id}
                      className="border-[#CBD5E1] bg-white shadow-sm"
                    >
                      <CardContent className="space-y-3 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold text-[#005C8A] tabular-nums">
                              {res.code}
                            </span>
                            <h3 className="mt-0.5 text-sm font-bold text-[#18181B]">
                              {res.procedure?.procedure_name ??
                                "Ad-Hoc Apparatus Request"}
                            </h3>
                          </div>
                          <ReservationStatusBadge status={res.status} />
                        </div>

                        <p className="text-xs text-[#52525B] tabular-nums">
                          {formatShortDate(res.reserved_date)},{" "}
                          {res.time_slot}
                          {res.return_date
                            ? `, Return ${formatShortDate(res.return_date)}${
                                res.return_time
                                  ? ` ${formatTime12Hour(res.return_time)}`
                                  : ""
                              }`
                            : ""}, {pluralize(res.items.length, "item")} (
                          {res.total_quantity} units)
                        </p>

                        {/* Two-Tier Approval Progress */}
                        <div className="space-y-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-[#3F4756]">
                              1. Clinical Instructor
                            </span>
                            <span className="font-semibold text-[#18181B]">
                              {res.instructor?.full_name ?? "Assigned CI"}
                              {(res.status === "Approved" ||
                                res.status === "Fulfilled" ||
                                res.status === "CSR Declined") &&
                              !res.ci_reviewed_at
                                ? " (CSR Override)"
                                : ""}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-[#3F4756]">
                              2. CSR Custodian
                            </span>
                            <span className="font-semibold text-[#18181B]">
                              {res.approved_by?.full_name ??
                                (res.status === "Pending CSR Review"
                                  ? "In CSR Queue"
                                  : "Waiting for Clinical Instructor")}
                            </span>
                          </div>
                        </div>

                        {formatDeclineReasonText(
                          res.decline_reason,
                          res.decline_context
                        ) ? (
                          <div className="rounded-lg border border-red-200 bg-[#FEE2E2]/80 p-2.5 text-xs text-[#991B1B]">
                            <p className="font-semibold">
                              Decline Reason
                              {res.declined_by?.full_name
                                ? ` (${res.declined_by.full_name})`
                                : ""}
                            </p>
                            <p className="mt-0.5 text-[#18181B]">
                              {res.decline_reason}
                            </p>
                            {res.decline_context ? (
                              <p className="mt-0.5 text-[#3F4756]">
                                {res.decline_context}
                              </p>
                            ) : null}
                          </div>
                        ) : null}

                        {res.appeal_message ? (
                          <div className="rounded-lg border border-[#FDE68A] bg-[#FEF9C3] p-2.5 text-xs text-[#854D0E]">
                            <p className="font-semibold">
                              Your Appeal
                              {res.appealed_at
                                ? `, ${formatDateTimeLabel(res.appealed_at)}`
                                : ""}
                            </p>
                            <p className="mt-0.5 text-[#18181B]">
                              {res.appeal_message}
                            </p>
                          </div>
                        ) : null}

                        {res.ci_remarks ? (
                          <div className="rounded-lg border border-[#FDE68A] bg-[#FEF3C7]/60 p-2.5 text-xs text-[#92400E]">
                            <p className="font-semibold">
                              CI Remarks
                              {res.ci_reviewed_at
                                ? `, ${formatDateTimeLabel(res.ci_reviewed_at)}`
                                : ""}
                            </p>
                            <p className="mt-0.5">{res.ci_remarks}</p>
                          </div>
                        ) : null}

                        {res.csr_remarks ? (
                          <div className="rounded-lg border border-[#BAE6FD] bg-[#E7F2F8] p-2.5 text-xs text-[#005C8A]">
                            <p className="font-semibold">
                              CSR Custodian Remarks
                              {res.csr_reviewed_at
                                ? `, ${formatDateTimeLabel(res.csr_reviewed_at)}`
                                : ""}
                            </p>
                            <p className="mt-0.5">{res.csr_remarks}</p>
                          </div>
                        ) : null}

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedIds((prev) => ({
                                ...prev,
                                [res.id]: !prev[res.id],
                              }))
                            }
                            aria-expanded={isExpanded}
                            className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[#005C8A] hover:underline"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="h-3.5 w-3.5" />
                                <span>Hide items</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown className="h-3.5 w-3.5" />
                                <span>View {pluralize(res.items.length, "item")}</span>
                              </>
                            )}
                          </button>

                          <div className="flex items-center gap-2">
                            {res.status === "CI Declined" ||
                            res.status === "CSR Declined" ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={!intakeOpen || isFrozen}
                                onClick={() => openAppealSheet(res)}
                                className="min-h-9 border-[#FDE68A] bg-[#FEF9C3] text-xs font-semibold text-[#854D0E] hover:bg-[#FEF08A]"
                              >
                                Appeal
                              </Button>
                            ) : null}

                            {canCancel ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={cancellingId === res.id}
                                onClick={() =>
                                  void handleCancelReservation(res.id, res.code)
                                }
                                className="min-h-9 border-red-200 bg-white text-xs text-[#991B1B] hover:bg-[#FEE2E2]"
                              >
                                {cancellingId === res.id
                                  ? "Cancelling..."
                                  : "Cancel"}
                              </Button>
                            ) : null}
                          </div>
                        </div>

                        {isExpanded ? (
                          <ul className="divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3">
                            {res.items.map((item) => (
                              <li
                                key={item.id}
                                className="flex items-center justify-between gap-2 py-2 text-xs"
                              >
                                <span className="min-w-0 truncate text-[#18181B]">
                                  {item.item_name}
                                </span>
                                <span className="shrink-0 font-semibold text-[#3F4756] tabular-nums">
                                  &times;{item.quantity}
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </CardContent>
                    </Card>
                  );
                })
              )}
            </div>
          ) : null}

          {activeTab === "profile" ? (
            <Card className="border-[#CBD5E1] bg-white shadow-sm">
              <CardHeader>
                <CardTitle className="font-serif text-lg font-bold text-[#18181B]">
                  Student Account
                </CardTitle>
                <CardDescription className="text-xs text-[#52525B]">
                  College of Nursing and Health Sciences Borrower Profile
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
                    <span className="text-[#52525B]">Student ID</span>
                    <span className="font-semibold text-[#18181B] tabular-nums">
                      {user.id_number}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#52525B]">Institutional Email</span>
                    <span className="font-semibold text-[#18181B]">
                      {user.email}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#52525B]">Year Level</span>
                    <span className="font-semibold text-[#18181B] tabular-nums">
                      Level {studentLevel}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#52525B]">Clearance Standing</span>
                    <span className="font-semibold text-[#18181B]">
                      {userStatus}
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

        {/* Bottom 5-Tab Navigation Bar */}
        <nav
          aria-label="Student Portal Navigation"
          className="sticky bottom-0 z-20 grid grid-cols-5 border-t border-[#CBD5E1] bg-white px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        >
          {(
            [
              { id: "home", label: "Home", icon: Home },
              { id: "browse", label: "Browse", icon: Package },
              { id: "qr", label: "QR", icon: QrCode },
              { id: "requests", label: "Requests", icon: ClipboardList },
              { id: "profile", label: "Profile", icon: UserRound },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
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
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Reservation Booking Sheet */}
      <Sheet open={bookingOpen} onOpenChange={setBookingOpen}>
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 border-l border-[#CBD5E1] bg-[#F8FAFC] p-0 sm:max-w-md"
        >
          <SheetHeader className="border-b border-[#CBD5E1] bg-white px-5 py-4">
            <SheetTitle className="font-serif text-lg font-bold text-[#18181B]">
              {bookingProcedure
                ? bookingProcedure.procedure_name
                : "Ad-Hoc Equipment Reservation"}
            </SheetTitle>
            <SheetDescription className="text-xs text-[#52525B]">
              {bookingProcedure
                ? `Level ${bookingProcedure.target_year_level}, Trimester ${bookingProcedure.target_trimester} Clinical Procedure Bundle`
                : "Custom individual apparatus and supply booking"}
            </SheetDescription>
          </SheetHeader>

          <form
            id="student-reservation-form"
            onSubmit={handleSubmitReservation}
            className="flex flex-1 flex-col overflow-hidden"
          >
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {bookingError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-red-200 bg-[#FEE2E2] p-3 text-xs font-medium text-[#991B1B]"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{bookingError}</span>
                </div>
              ) : null}

              {/* Checklist */}
              <fieldset className="min-w-0 space-y-2 rounded-xl border border-[#CBD5E1] bg-white p-3.5">
                <legend className="px-1 text-xs font-bold text-[#3F4756]">
                  Equipment Checklist ({draftItems.length} items)
                </legend>
                <div className="divide-y divide-[#E2E8F0]">
                  {draftItems.map((item) => (
                    <div
                      key={item.item_id}
                      className="flex items-center justify-between gap-2 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-[#18181B]">
                          <Check
                            className="h-3.5 w-3.5 shrink-0 text-[#166534]"
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.item_name}</span>
                        </p>
                        <p className="mt-0.5 pl-5 text-[11px] text-[#52525B] tabular-nums">
                          {item.available_quantity} available
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <QuantityStepperInput
                          value={item.quantity}
                          min={1}
                          max={item.available_quantity}
                          itemLabel={item.item_name}
                          onChange={(nextQty) =>
                            setDraftItemQty(item.item_id, nextQty)
                          }
                        />
                        <button
                          type="button"
                          aria-label={`Remove ${item.item_name}`}
                          onClick={() => removeDraftItem(item.item_id)}
                          className="ml-0.5 flex h-10 w-10 items-center justify-center rounded-lg text-[#991B1B] hover:bg-[#FEE2E2]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {availableExtraItems.length > 0 ? (
                  <div className="flex items-center gap-2 pt-2">
                    <label htmlFor="student-add-extra-item" className="sr-only">
                      Add extra equipment item
                    </label>
                    <SearchableCombobox
                      id="student-add-extra-item"
                      value={extraItemId}
                      onChange={setExtraItemId}
                      placeholder="Add another item..."
                      searchPlaceholder="Search equipment..."
                      emptyMessage="No matching items."
                      options={availableExtraItems.map((item) => {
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
                      size="sm"
                      onClick={handleAddExtraItem}
                      disabled={!extraItemId}
                      className="min-h-11 shrink-0 border-[#CBD5E1] bg-white px-3.5 text-xs font-semibold text-[#005C8A]"
                    >
                      Add
                    </Button>
                  </div>
                ) : null}
              </fieldset>

              {/* Schedule & Clinical Instructor */}
              <div className="space-y-3 rounded-xl border border-[#CBD5E1] bg-white p-4">
                <div className="st-field space-y-1.5">
                  <label
                    htmlFor="student-reserved-date"
                    className="block text-xs font-semibold text-[#3F4756]"
                  >
                    Pickup Date
                  </label>
                  <Input
                    id="student-reserved-date"
                    name="reserved_date"
                    type="date"
                    required
                    min={minPickupDate}
                    max={maxPickupDate}
                    disabled={isTermWindowClosed}
                    value={reservedDate}
                    onChange={(e) => {
                      const next = e.target.value;
                      setReservedDate(next);
                      if (returnDate < next) {
                        setReturnDate(next);
                      }
                    }}
                    className="min-h-11 rounded-lg border-[#CBD5E1] bg-white text-base text-[#18181B] tabular-nums"
                  />
                  {isTermWindowClosed ? (
                    <p className="text-xs font-medium text-[#991B1B]">
                      The active academic term has ended. Reservations resume
                      once the CSR Custodian activates the next term.
                    </p>
                  ) : null}
                </div>

                <div className="st-field space-y-1.5">
                  <label
                    htmlFor="student-return-date"
                    className="block text-xs font-semibold text-[#3F4756]"
                  >
                    Target Return Date
                  </label>
                  <Input
                    id="student-return-date"
                    name="return_date"
                    type="date"
                    required
                    min={reservedDate || minPickupDate}
                    max={maxPickupDate}
                    disabled={isTermWindowClosed}
                    value={returnDate}
                    onChange={(e) => setReturnDate(e.target.value)}
                    className="min-h-11 rounded-lg border-[#CBD5E1] bg-white text-base text-[#18181B] tabular-nums"
                  />
                </div>

                <div className="st-field space-y-1.5">
                  <label
                    htmlFor="student-return-time"
                    className="block text-xs font-semibold text-[#3F4756]"
                  >
                    Target Return Time
                  </label>
                  <Input
                    id="student-return-time"
                    name="return_time"
                    type="time"
                    required
                    disabled={isTermWindowClosed}
                    value={returnTime}
                    onChange={(e) => setReturnTime(e.target.value)}
                    className="min-h-11 rounded-lg border-[#CBD5E1] bg-white text-base text-[#18181B] tabular-nums"
                  />
                </div>

                <div className="st-field space-y-1.5">
                  <label
                    htmlFor="student-time-slot"
                    className="block text-xs font-semibold text-[#3F4756]"
                  >
                    Pickup Time Slot
                  </label>
                  <select
                    id="student-time-slot"
                    name="time_slot"
                    required
                    value={timeSlot}
                    onChange={(e) => setTimeSlot(e.target.value)}
                    className="min-h-11 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-base text-[#18181B]"
                  >
                    {RESERVATION_TIME_SLOTS.map((slot) => (
                      <option key={slot} value={slot}>
                        {slot}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="st-field space-y-1.5">
                  <label
                    htmlFor="student-ci-select"
                    className="block text-xs font-semibold text-[#3F4756]"
                  >
                    Endorsing Clinical Instructor
                  </label>
                  <SearchableCombobox
                    id="student-ci-select"
                    name="instructor_id"
                    value={instructorId}
                    onChange={setInstructorId}
                    placeholder="Select Clinical Instructor..."
                    searchPlaceholder="Search instructor by name or ID..."
                    emptyMessage="No matching Clinical Instructor."
                    options={catalog.instructors.map((ci) => ({
                      value: String(ci.id),
                      label: ci.full_name,
                      meta: ci.id_number,
                    }))}
                  />
                </div>

                <div className="rounded-lg bg-[#E7F2F8] p-3 text-xs text-[#005C8A]">
                  <strong>Two-Tier Approval:</strong> Your selected Clinical
                  Instructor reviews and endorses this request first before it
                  forwards to the CSR Custodian for final release approval.
                </div>
              </div>
            </div>

            <SheetFooter className="border-t border-[#CBD5E1] bg-white px-5 py-4">
              <Button
                type="submit"
                disabled={submitting || !intakeOpen || isFrozen || isTermWindowClosed}
                className="min-h-11 w-full rounded-xl bg-[#0070A8] text-sm font-semibold text-white hover:bg-[#005C8A]"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Submitting Request...</span>
                  </>
                ) : (
                  "Submit"
                )}
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      {/* Appeal Declined Reservation Sheet */}
      <Sheet
        open={Boolean(appealTarget)}
        onOpenChange={(open) => {
          if (!open) setAppealTarget(null);
        }}
      >
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 border-l border-[#CBD5E1] bg-[#F8FAFC] p-0 sm:max-w-md"
        >
          {appealTarget ? (
            <>
              <SheetHeader className="border-b border-[#CBD5E1] bg-white px-5 py-4">
                <SheetTitle className="font-serif text-lg font-bold text-[#18181B]">
                  Appeal {appealTarget.code}
                </SheetTitle>
                <SheetDescription className="text-xs text-[#52525B]">
                  Explain your appeal and update your reservation details before
                  resubmitting to{" "}
                  {appealTarget.declined_by?.full_name ??
                    (appealTarget.status === "CI Declined"
                      ? "the Clinical Instructor"
                      : "the CSR Custodian")}
                  .
                </SheetDescription>
              </SheetHeader>

              <form
                id="student-appeal-form"
                onSubmit={handleSubmitAppeal}
                className="flex flex-1 flex-col overflow-hidden"
              >
                <div className="flex-1 space-y-4 overflow-y-auto p-5">
                  {appealError ? (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-red-200 bg-[#FEE2E2] p-3 text-xs font-medium text-[#991B1B]"
                    >
                      <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{appealError}</span>
                    </div>
                  ) : null}

                  {/* Original Decline Reason (preserved read-only) */}
                  <div className="rounded-xl border border-red-200 bg-[#FEE2E2]/80 p-3.5 text-xs text-[#991B1B]">
                    <p className="font-bold">Original Decline Reason</p>
                    <p className="mt-1 font-semibold text-[#18181B]">
                      {appealTarget.decline_reason ?? "Declined"}
                    </p>
                    {appealTarget.decline_context ? (
                      <p className="mt-0.5 text-[#3F4756]">
                        {appealTarget.decline_context}
                      </p>
                    ) : null}
                  </div>

                  {/* Required Appeal Explanation */}
                  <div className="rounded-xl border border-[#CBD5E1] bg-white p-4">
                    <label
                      htmlFor="student-appeal-message"
                      className="block text-xs font-semibold text-[#3F4756]"
                    >
                      Reason for Appeal{" "}
                      <span className="text-[#991B1B]">*</span>
                    </label>
                    <textarea
                      id="student-appeal-message"
                      name="appeal_message"
                      required
                      minLength={5}
                      maxLength={1000}
                      rows={3}
                      value={appealMessage}
                      onChange={(e) => {
                        setAppealMessage(e.target.value);
                        setAppealError(null);
                      }}
                      placeholder="Explain why you are appealing and what you adjusted..."
                      className="mt-2 w-full rounded-lg border border-[#CBD5E1] bg-white p-3 text-sm text-[#18181B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7]"
                    />
                  </div>

                  {/* Editable Schedule */}
                  <div className="space-y-3 rounded-xl border border-[#CBD5E1] bg-white p-4">
                    <div className="st-field space-y-1.5">
                      <label
                        htmlFor="appeal-reserved-date"
                        className="block text-xs font-semibold text-[#3F4756]"
                      >
                        Pickup Date
                      </label>
                      <Input
                        id="appeal-reserved-date"
                        name="reserved_date"
                        type="date"
                        required
                        min={minPickupDate}
                        max={maxPickupDate}
                        value={appealDate}
                        onChange={(e) => {
                          const next = e.target.value;
                          setAppealDate(next);
                          if (appealReturnDate < next) {
                            setAppealReturnDate(next);
                          }
                        }}
                        className="min-h-11 rounded-lg border-[#CBD5E1] bg-white text-base text-[#18181B] tabular-nums"
                      />
                    </div>

                    <div className="st-field space-y-1.5">
                      <label
                        htmlFor="appeal-return-date"
                        className="block text-xs font-semibold text-[#3F4756]"
                      >
                        Target Return Date
                      </label>
                      <Input
                        id="appeal-return-date"
                        name="return_date"
                        type="date"
                        required
                        min={appealDate || minPickupDate}
                        max={maxPickupDate}
                        value={appealReturnDate}
                        onChange={(e) => setAppealReturnDate(e.target.value)}
                        className="min-h-11 rounded-lg border-[#CBD5E1] bg-white text-base text-[#18181B] tabular-nums"
                      />
                    </div>

                    <div className="st-field space-y-1.5">
                      <label
                        htmlFor="appeal-return-time"
                        className="block text-xs font-semibold text-[#3F4756]"
                      >
                        Target Return Time
                      </label>
                      <Input
                        id="appeal-return-time"
                        name="return_time"
                        type="time"
                        required
                        value={appealReturnTime}
                        onChange={(e) => setAppealReturnTime(e.target.value)}
                        className="min-h-11 rounded-lg border-[#CBD5E1] bg-white text-base text-[#18181B] tabular-nums"
                      />
                    </div>

                    <div className="st-field space-y-1.5">
                      <label
                        htmlFor="appeal-time-slot"
                        className="block text-xs font-semibold text-[#3F4756]"
                      >
                        Pickup Time Slot
                      </label>
                      <select
                        id="appeal-time-slot"
                        name="time_slot"
                        required
                        value={appealTimeSlot}
                        onChange={(e) => setAppealTimeSlot(e.target.value)}
                        className="min-h-11 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-base text-[#18181B]"
                      >
                        {RESERVATION_TIME_SLOTS.map((slot) => (
                          <option key={slot} value={slot}>
                            {slot}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Editable Equipment Checklist */}
                  <fieldset className="min-w-0 space-y-2 rounded-xl border border-[#CBD5E1] bg-white p-3.5">
                    <legend className="px-1 text-xs font-bold text-[#3F4756]">
                      Equipment Checklist ({appealDraftItems.length} items)
                    </legend>
                    <div className="divide-y divide-[#E2E8F0]">
                      {appealDraftItems.map((item) => (
                        <div
                          key={item.item_id}
                          className="flex items-center justify-between gap-2 py-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-[#18181B]">
                              {item.item_name}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#52525B] tabular-nums">
                              {item.available_quantity} available
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <QuantityStepperInput
                              value={item.quantity}
                              min={1}
                              max={item.available_quantity}
                              itemLabel={item.item_name}
                              onChange={(nextQty) =>
                                setAppealDraftItemQty(item.item_id, nextQty)
                              }
                            />
                            <button
                              type="button"
                              aria-label={`Remove ${item.item_name}`}
                              onClick={() => removeAppealDraftItem(item.item_id)}
                              className="ml-0.5 flex h-10 w-10 items-center justify-center rounded-lg text-[#991B1B] hover:bg-[#FEE2E2]"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {availableAppealExtraItems.length > 0 ? (
                      <div className="flex items-center gap-2 pt-2">
                        <label
                          htmlFor="appeal-add-extra-item"
                          className="sr-only"
                        >
                          Add extra equipment item
                        </label>
                        <SearchableCombobox
                          id="appeal-add-extra-item"
                          value={appealExtraItemId}
                          onChange={setAppealExtraItemId}
                          placeholder="Add another item..."
                          searchPlaceholder="Search equipment..."
                          emptyMessage="No matching items."
                          options={availableAppealExtraItems.map((item) => {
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
                          size="sm"
                          onClick={handleAddAppealExtraItem}
                          disabled={!appealExtraItemId}
                          className="min-h-11 shrink-0 border-[#CBD5E1] bg-white px-3.5 text-xs font-semibold text-[#005C8A]"
                        >
                          Add
                        </Button>
                      </div>
                    ) : null}
                  </fieldset>
                </div>

                <SheetFooter className="border-t border-[#CBD5E1] bg-white px-5 py-4">
                  <Button
                    type="submit"
                    disabled={submittingAppeal || !intakeOpen || isFrozen}
                    className="min-h-11 w-full rounded-xl bg-[#0070A8] text-sm font-semibold text-white hover:bg-[#005C8A]"
                  >
                    {submittingAppeal ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Submitting Appeal...</span>
                      </>
                    ) : (
                      "Appeal"
                    )}
                  </Button>
                </SheetFooter>
              </form>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </main>
  );
}
