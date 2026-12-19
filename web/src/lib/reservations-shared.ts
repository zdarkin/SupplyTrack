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

export function formatDeclineReasonText(
  reason: string | null | undefined,
  context: string | null | undefined
): string | null {
  const cleanReason = reason?.trim() || "";
  const cleanContext = context?.trim() || "";
  if (cleanReason && cleanContext) return `${cleanReason} - ${cleanContext}`;
  return cleanReason || cleanContext || null;
}
