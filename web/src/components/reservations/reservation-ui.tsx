import React from "react";
import type { ReservationRecord } from "@/lib/reservations";
import { Badge } from "@/components/ui/badge";

export function getReservationStatusBadgeClass(
  status: ReservationRecord["status"]
): string {
  switch (status) {
    case "Pending CI Review":
      return "bg-[#FEF3C7] text-[#92400E] hover:bg-[#FEF3C7]";
    case "Pending CSR Review":
      return "bg-[#E7F2F8] text-[#005C8A] hover:bg-[#E7F2F8]";
    case "Approved":
    case "Fulfilled":
      return "bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]";
    case "CI Declined":
    case "CSR Declined":
      return "bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]";
    case "Cancelled":
    default:
      return "bg-[#F4F4F5] text-[#52525B] hover:bg-[#F4F4F5]";
  }
}

export function ReservationStatusBadge({
  status,
}: {
  status: ReservationRecord["status"];
}) {
  return <Badge className={getReservationStatusBadgeClass(status)}>{status}</Badge>;
}

export function formatShortDate(dateIso: string): string {
  if (!dateIso) return "—";
  const parts = dateIso.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateIso;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

export function formatDateTimeLabel(iso: string | null): string {
  if (!iso) return "—";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(dt);
}
