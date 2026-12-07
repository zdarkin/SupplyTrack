"use client";

import React, { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  PackageCheck,
  QrCode,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import type { BorrowingTransactionRecord } from "@/lib/borrowings";
import {
  buildBorrowerIdentityQrValue,
  buildBorrowerReservationQrValue,
} from "@/lib/qr-protocol";
import type { ReservationRecord } from "@/lib/reservations";
import { formatDateTimeLabel } from "@/components/reservations/reservation-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface BorrowerQrPassProps {
  user: {
    id_number: string;
    full_name: string;
    role: "Nursing Student" | "Clinical Instructor";
    year_level: number | null;
    department: string | null;
    status: "Active" | "Clearance Freeze" | "Inactive";
  };
  approvedReservations: ReservationRecord[];
  borrowings: BorrowingTransactionRecord[];
}

export function BorrowerQrPass({
  user,
  approvedReservations,
  borrowings,
}: BorrowerQrPassProps) {
  const [selectedReservationId, setSelectedReservationId] = useState<
    number | "identity"
  >("identity");
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Reset if selected reservation is no longer in Approved list
  useEffect(() => {
    if (
      selectedReservationId !== "identity" &&
      !approvedReservations.some((r) => r.id === selectedReservationId)
    ) {
      setSelectedReservationId("identity");
    }
  }, [approvedReservations, selectedReservationId]);

  const activeReservation = useMemo(() => {
    if (selectedReservationId === "identity") return null;
    return (
      approvedReservations.find((r) => r.id === selectedReservationId) ?? null
    );
  }, [approvedReservations, selectedReservationId]);

  const qrPayload = useMemo(() => {
    if (activeReservation) {
      return buildBorrowerReservationQrValue(
        activeReservation.id,
        user.id_number
      );
    }
    return buildBorrowerIdentityQrValue(user.id_number);
  }, [activeReservation, user.id_number]);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(qrPayload, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: "M",
      color: {
        dark: "#18181B",
        light: "#FFFFFF",
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [qrPayload]);

  async function handleCopyCode() {
    const copyValue = activeReservation
      ? activeReservation.code
      : user.id_number;
    try {
      await navigator.clipboard.writeText(copyValue);
      setCopied(true);
      toast.success("Counter code copied.");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Unable to copy counter code.");
    }
  }

  const activeOrHoldBorrowings = useMemo(
    () => borrowings.filter((b) => b.status !== "Returned"),
    [borrowings]
  );

  const isFrozen = user.status === "Clearance Freeze";

  return (
    <div className="space-y-4">
      <Card className="border-[#CBD5E1] bg-white shadow-sm">
        <CardHeader className="pb-3 text-center">
          <div className="flex items-center justify-center gap-2">
            <QrCode className="h-4 w-4 text-[#006CA7]" aria-hidden="true" />
            <CardTitle className="font-serif text-lg font-bold text-[#18181B]">
              {user.role === "Clinical Instructor"
                ? "CI Counter Identity QR"
                : "Student Counter Identity QR"}
            </CardTitle>
          </div>
          <CardDescription className="text-xs text-[#52525B]">
            Present this on-screen QR pass at the CSR desk webcam to verify your
            account or auto-load an approved reservation.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col items-center space-y-4 pb-5">
          {approvedReservations.length > 0 ? (
            <div className="w-full space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#3F4756]">
                Pass Mode
              </p>
              <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                <button
                  type="button"
                  onClick={() => setSelectedReservationId("identity")}
                  className={`min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors ${
                    selectedReservationId === "identity"
                      ? "border-[#006CA7] bg-[#006CA7] text-white"
                      : "border-[#CBD5E1] bg-[#F8FAFC] text-[#3F4756]"
                  }`}
                >
                  Identity Only
                </button>
                {approvedReservations.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => setSelectedReservationId(res.id)}
                    className={`min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold tabular-nums transition-colors ${
                      selectedReservationId === res.id
                        ? "border-[#006CA7] bg-[#006CA7] text-white"
                        : "border-[#CBD5E1] bg-[#F8FAFC] text-[#3F4756]"
                    }`}
                  >
                    {res.code} &bull;{" "}
                    {res.procedure?.procedure_name ?? "Ad-Hoc Kit"}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="flex flex-col items-center rounded-2xl border border-[#CBD5E1] bg-white p-3 shadow-sm">
            {qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrDataUrl}
                alt={`CSR counter QR pass for ${user.full_name}`}
                width={208}
                height={208}
                className="h-52 w-52 rounded-lg [image-rendering:pixelated]"
              />
            ) : (
              <div className="flex h-52 w-52 items-center justify-center rounded-lg bg-[#F8FAFC] text-xs text-[#52525B]">
                Generating QR code...
              </div>
            )}
            <p className="mt-2 font-mono text-[11px] font-semibold text-[#005C8A] tabular-nums">
              {activeReservation
                ? `${activeReservation.code} • ${user.id_number}`
                : user.id_number}
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleCopyCode()}
            className="min-h-9 border-[#CBD5E1] bg-white text-xs font-semibold text-[#3F4756]"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[#166534]" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copied ? "Copied Code" : "Copy Counter Code"}</span>
          </Button>

          <div className="w-full space-y-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-center">
            <div className="flex items-center justify-center gap-2">
              <p className="text-sm font-bold text-[#18181B]">
                {user.full_name}
              </p>
              <Badge
                className={
                  isFrozen
                    ? "bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]"
                    : "bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]"
                }
              >
                {isFrozen ? (
                  <>
                    <ShieldAlert className="mr-1 h-3 w-3" aria-hidden="true" />
                    <span>Clearance Freeze</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                    <span>Clearance Good</span>
                  </>
                )}
              </Badge>
            </div>
            <p className="text-xs font-semibold text-[#005C8A] tabular-nums">
              ID: {user.id_number} &bull;{" "}
              {user.role === "Nursing Student"
                ? `Level ${user.year_level ?? 1}`
                : "Verified Faculty"}
            </p>
            <p className="text-[11px] text-[#52525B]">
              Borrower-only QR pass. Medical equipment does not use physical QR
              tags.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Active & Hold Borrowings Card */}
      <Card className="border-[#CBD5E1] bg-white shadow-sm">
        <CardHeader className="pb-2.5">
          <CardTitle className="flex items-center justify-between gap-2 text-sm font-semibold text-[#18181B]">
            <span className="flex items-center gap-2">
              <PackageCheck
                className="h-4 w-4 text-[#006CA7]"
                aria-hidden="true"
              />
              <span>Active Borrowed Equipment</span>
            </span>
            <Badge className="bg-[#E7F2F8] text-[#005C8A] tabular-nums hover:bg-[#E7F2F8]">
              {activeOrHoldBorrowings.length}
            </Badge>
          </CardTitle>
          <CardDescription className="text-xs text-[#52525B]">
            Track checked-out kits, return deadlines, and any clearance holds.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5 pt-0">
          {activeOrHoldBorrowings.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-3 text-xs text-[#52525B]">
              No active borrowed kits or unresolved holds on your account.
            </p>
          ) : (
            activeOrHoldBorrowings.map((tx) => {
              const isAlert =
                tx.status === "Overdue" || tx.status === "Damaged Hold";
              return (
                <div
                  key={tx.id}
                  className={`space-y-1.5 rounded-xl border p-3 ${
                    isAlert
                      ? "border-red-200 bg-[#FEF2F2]"
                      : "border-[#E2E8F0] bg-[#F8FAFC]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#005C8A] tabular-nums">
                      {tx.code}
                      {tx.reservation_code ? ` · ${tx.reservation_code}` : ""}
                    </span>
                    <Badge
                      className={
                        isAlert
                          ? "bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]"
                          : "bg-[#E7F2F8] text-[#005C8A] hover:bg-[#E7F2F8]"
                      }
                    >
                      {tx.status}
                    </Badge>
                  </div>
                  <p className="text-xs font-semibold text-[#18181B]">
                    {tx.procedure_name ??
                      `Counter Kit (${tx.items.length} apparatus)`}
                  </p>
                  <p className="flex items-center gap-1.5 text-[11px] text-[#3F4756] tabular-nums">
                    {isAlert ? (
                      <AlertTriangle
                        className="h-3.5 w-3.5 text-[#991B1B]"
                        aria-hidden="true"
                      />
                    ) : (
                      <Clock
                        className="h-3.5 w-3.5 text-[#006CA7]"
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      Due: {formatDateTimeLabel(tx.due_at)} &bull;{" "}
                      {tx.total_quantity} unit(s)
                    </span>
                  </p>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
