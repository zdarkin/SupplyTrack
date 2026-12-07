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
