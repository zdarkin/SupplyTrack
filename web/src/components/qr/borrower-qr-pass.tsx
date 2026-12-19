"use client";

import React, { useEffect, useMemo, useState } from "react";
import { pluralize } from "@/lib/format";
import QRCode from "qrcode";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  PackageCheck,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import type { BorrowingTransactionRecord } from "@/lib/borrowings";
import type { QrCyclePhase } from "@/lib/qr-protocol";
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
  identityQrToken: string;
  qrPhase: QrCyclePhase;
  approvedReservations: ReservationRecord[];
  borrowings: BorrowingTransactionRecord[];
  onRefreshQr?: () => void;
  refreshingQr?: boolean;
}

export function BorrowerQrPass({
  user,
  identityQrToken,
  qrPhase,
  approvedReservations,
  borrowings,
  onRefreshQr,
  refreshingQr = false,
}: BorrowerQrPassProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(identityQrToken, {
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
  }, [identityQrToken]);

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(user.id_number);
      setCopied(true);
      toast.success("ID number copied.");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Unable to copy ID number.");
    }
  }

  const activeOrHoldBorrowings = useMemo(
    () => borrowings.filter((b) => b.status !== "Returned"),
    [borrowings]
  );

  const unreturnedBorrowings = useMemo(
    () =>
      borrowings.filter(
        (b) => b.status === "Borrowed" || b.status === "Overdue"
      ),
    [borrowings]
  );

  const isReturnMode = qrPhase === "return" || unreturnedBorrowings.length > 0;
  const isFrozen = user.status === "Clearance Freeze";

  return (
    <div className="space-y-4">
      <Card className="border-[#CBD5E1] bg-white shadow-sm">
        <CardHeader className="pb-3 text-center">
          <div className="flex items-center justify-center gap-2">
            <QrCode className="h-4 w-4 text-[#006CA7]" aria-hidden="true" />
            <CardTitle className="font-serif text-lg font-bold text-[#18181B]">
              {user.role === "Clinical Instructor"
                ? "CI Personal Identity QR"
                : "Student Personal Identity QR"}
            </CardTitle>
          </div>
          <CardDescription className="text-xs text-[#52525B]">
            Present this Personal Identity QR at the CSR counter. It resets
            automatically once equipment receipt is confirmed and resets again
            upon return.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col items-center space-y-4 pb-5">
          {/* Dynamic Cycle Status Banner */}
          {isReturnMode ? (
            <div className="w-full rounded-xl border border-[#BBF7D0] bg-[#DCFCE7] p-3 text-left text-xs text-[#166534]">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-bold">
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Return QR Active</span>
                </span>
                <Badge className="bg-white text-[#166534] tabular-nums hover:bg-white">
                  {unreturnedBorrowings.map((b) => b.code).join(", ") || "Active"}
                </Badge>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed">
                Equipment release confirmed. Present this refreshed Personal
                Identity QR when returning your borrowed items so the CSR
                Custodian can confirm return and reset your QR for the next
                cycle.
              </p>
            </div>
          ) : approvedReservations.length > 0 ? (
            <div className="w-full rounded-xl border border-[#BAE6FD] bg-[#E7F2F8] p-3 text-left text-xs text-[#005C8A]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold">Ready for Counter Pickup</span>
                <Badge className="bg-white text-[#005C8A] tabular-nums hover:bg-white">
                  {approvedReservations.map((r) => r.code).join(", ")}
                </Badge>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed">
                Present this Personal Identity QR at the CSR desk to pull your
                approved reservation. Your Return QR will generate only after
                equipment receipt is confirmed.
              </p>
            </div>
          ) : (
            <div className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-left text-xs text-[#3F4756]">
              <p className="font-semibold text-[#18181B]">
                Personal Identity QR Ready
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#52525B]">
                No Return QR is generated until the CSR Custodian confirms you
                have received borrowed equipment at the counter.
              </p>
            </div>
          )}

          <div
            data-keep-white="true"
            className="flex flex-col items-center rounded-2xl border border-[#CBD5E1] bg-white p-3 shadow-sm"
          >
            {qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrDataUrl}
                alt={`Personal Identity QR pass for ${user.full_name}`}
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
              {user.id_number} &bull;{" "}
              {isReturnMode ? "Return Cycle" : "Identity Cycle"}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleCopyCode()}
              className="min-h-9 border-[#CBD5E1] bg-white text-xs font-semibold text-[#3F4756]"
            >
              {copied ? (
                <Check
                  className="h-3.5 w-3.5 text-[#166534]"
                  aria-hidden="true"
                />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{copied ? "Copied" : "Copy"}</span>
            </Button>

            {onRefreshQr ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={refreshingQr}
                onClick={onRefreshQr}
                className="min-h-9 border-[#CBD5E1] bg-white text-xs font-semibold text-[#005C8A]"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshingQr ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </Button>
            ) : null}
          </div>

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
              ID: {user.id_number},{" "}
              {user.role === "Nursing Student"
                ? `Level ${user.year_level ?? 1}`
                : "Verified Faculty"}
            </p>
            <p className="text-[11px] text-[#52525B]">
              Single rotating Personal Identity QR. Medical equipment does not
              use physical QR tags.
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
                      {tx.reservation_code ? `, ${tx.reservation_code}` : ""}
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
                      Due: {formatDateTimeLabel(tx.due_at)},{" "}
                      {pluralize(tx.total_quantity, "unit")}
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
