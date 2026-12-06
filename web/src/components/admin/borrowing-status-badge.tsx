import React from "react";
import type { BorrowingStatus } from "@/lib/borrowings";
import { Badge } from "@/components/ui/badge";

export function getBorrowingStatusBadgeClass(status: BorrowingStatus): string {
  switch (status) {
    case "Borrowed":
      return "bg-[#E7F2F8] text-[#005C8A] hover:bg-[#E7F2F8]";
    case "Overdue":
    case "Damaged Hold":
      return "bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]";
    case "Returned":
    default:
      return "bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]";
  }
}

export function BorrowingStatusBadge({ status }: { status: BorrowingStatus }) {
  return <Badge className={getBorrowingStatusBadgeClass(status)}>{status}</Badge>;
}

export function BorrowerStandingBadge({
  status,
}: {
  status: "Active" | "Clearance Freeze" | "Inactive";
}) {
  if (status === "Clearance Freeze") {
    return (
      <Badge className="bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]">
        Clearance Freeze
      </Badge>
    );
  }
  if (status === "Inactive") {
    return (
      <Badge className="bg-[#F4F4F5] text-[#52525B] hover:bg-[#F4F4F5]">
        Inactive
      </Badge>
    );
  }
  return (
    <Badge className="bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]">
      Active
    </Badge>
  );
}
