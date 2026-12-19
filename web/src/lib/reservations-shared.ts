export const RESERVATION_TIME_SLOTS = [
  "08:00 - 10:00",
  "10:00 - 12:00",
  "13:00 - 15:00",
  "15:00 - 17:00",
] as const;

export type ReservationTimeSlot = (typeof RESERVATION_TIME_SLOTS)[number];

export const DECLINE_REASONS = [
  "Out of stock",
  "Unreturned item",
  "Under calibration",
  "Schedule conflict",
  "Others",
] as const;

export type DeclineReason = (typeof DECLINE_REASONS)[number];

export const RESERVATION_DATE_RANGES = [
  { key: "all", label: "All Time" },
  { key: "24h", label: "Last 24 Hours" },
  { key: "7d", label: "Last 7 Days" },
  { key: "30d", label: "Last Month" },
  { key: "180d", label: "Last 6 Months" },
  { key: "365d", label: "Last Year" },
] as const;

export type ReservationDateRangeKey =
  (typeof RESERVATION_DATE_RANGES)[number]["key"];

export function getDateRangeCutoffMs(
  range: ReservationDateRangeKey,
  nowMs: number = Date.now()
): number | null {
  switch (range) {
    case "24h":
      return nowMs - 24 * 60 * 60 * 1000;
    case "7d":
      return nowMs - 7 * 24 * 60 * 60 * 1000;
    case "30d":
      return nowMs - 30 * 24 * 60 * 60 * 1000;
    case "180d":
      return nowMs - 180 * 24 * 60 * 60 * 1000;
    case "365d":
      return nowMs - 365 * 24 * 60 * 60 * 1000;
    case "all":
    default:
      return null;
  }
}

export function filterReservationsByDateRange<T extends { created_at: string }>(
  rows: T[],
  range: ReservationDateRangeKey,
  nowMs: number = Date.now()
): T[] {
  const cutoff = getDateRangeCutoffMs(range, nowMs);
  if (cutoff === null) return rows;
  return rows.filter((row) => {
    const ts = new Date(row.created_at).getTime();
    if (Number.isNaN(ts)) return false;
    return ts >= cutoff;
  });
}

export function formatTime12Hour(hhmm: string | null | undefined): string {
  if (!hhmm) return "";
  const match = /^(\d{1,2}):(\d{2})/.exec(hhmm.trim());
  if (!match) return hhmm;
  const h = Number(match[1]);
  const m = match[2];
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m} ${period}`;
}

export function isSameDayReturnTimeValid(
  reservedDate: string,
  returnDate: string,
  pickupTimeSlot: string,
  returnTime: string
): boolean {
  if (returnDate > reservedDate) return true;
  if (returnDate < reservedDate) return false;
  const slotStart = pickupTimeSlot.split(" - ")[0]?.trim() ?? "";
  if (!slotStart) return true;
  return returnTime > slotStart;
}

export function formatDeclineReasonText(
  reason: string | null | undefined,
  context: string | null | undefined
): string | null {
  const cleanReason = reason?.trim() || "";
  const cleanContext = context?.trim() || "";
  if (cleanReason && cleanContext) return `${cleanReason} - ${cleanContext}`;
  return cleanReason || cleanContext || null;
}
