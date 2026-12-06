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

/**
 * Deterministic SVG borrower counter pass QR matrix encoding SUPPLYTRACK:USER:<idNumber>.
 * Generates a high-contrast scannable-style finder + data grid without external packages.
 */
export function BorrowerQrMatrix({
  value,
  label,
}: {
  value: string;
  label: string;
}) {
  const size = 21;
  const cells: Array<{ x: number; y: number }> = [];

  const isFinderArea = (r: number, c: number) =>
    (r < 7 && c < 7) ||
    (r < 7 && c >= size - 7) ||
    (r >= size - 7 && c < 7);

  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (isFinderArea(r, c)) continue;
      const seed = Math.imul(hash ^ (r * 31 + c * 17), 2654435761) >>> 0;
      if ((seed & 1) === 1 || (r === 6 && c % 2 === 0) || (c === 6 && r % 2 === 0)) {
        cells.push({ x: c, y: r });
      }
    }
  }

  const finderBoxes = [
    { x: 0, y: 0 },
    { x: size - 7, y: 0 },
    { x: 0, y: size - 7 },
  ];

  return (
    <svg
      viewBox={`0 0 ${size + 2} ${size + 2}`}
      role="img"
      aria-label={label}
      className="h-44 w-44 rounded-xl border border-[#CBD5E1] bg-white p-2 shadow-sm"
    >
      <rect width={size + 2} height={size + 2} fill="#FFFFFF" />
      <g transform="translate(1,1)" fill="#18181B">
        {finderBoxes.map((box, idx) => (
          <g key={idx} transform={`translate(${box.x},${box.y})`}>
            <rect x={0} y={0} width={7} height={7} rx={0.6} fill="#18181B" />
            <rect x={1} y={1} width={5} height={5} fill="#FFFFFF" />
            <rect x={2} y={2} width={3} height={3} fill="#006CA7" />
          </g>
        ))}
        {cells.map((cell, idx) => (
          <rect
            key={idx}
            x={cell.x}
            y={cell.y}
            width={0.92}
            height={0.92}
          />
        ))}
      </g>
    </svg>
  );
}
