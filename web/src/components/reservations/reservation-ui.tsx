import React from "react";
import type { ReservationRecord } from "@/lib/reservations";
import { formatDateTimeLabel, formatShortDate } from "@/lib/format";
import { Badge } from "@/components/ui/badge";

export { formatDateTimeLabel, formatShortDate };

export function getReservationStatusBadgeClass(
  status: ReservationRecord["status"]
): string {
  switch (status) {
    case "Pending CI Review":
      return "bg-[#FFEDD5] text-[#C2410C] hover:bg-[#FFEDD5]";
    case "Pending CSR Review":
    case "Appealed":
      return "bg-[#FEF9C3] text-[#854D0E] hover:bg-[#FEF9C3]";
    case "Approved":
    case "Fulfilled":
      return "bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]";
    case "CI Declined":
    case "CSR Declined":
    case "Expired":
      return "bg-[#FEE2E2] text-[#B91C1C] hover:bg-[#FEE2E2] dark:bg-[#450A0A] dark:text-[#FCA5A5]";
    case "Cancelled":
    default:
      return "bg-[#F4F4F5] text-[#52525B] hover:bg-[#F4F4F5] dark:bg-[#1E293B] dark:text-[#CBD5E1]";
  }
}

export function ReservationStatusBadge({
  status,
}: {
  status: ReservationRecord["status"];
}) {
  return <Badge className={getReservationStatusBadgeClass(status)}>{status}</Badge>;
}
