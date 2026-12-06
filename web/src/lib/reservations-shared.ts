export const RESERVATION_TIME_SLOTS = [
  "08:00 - 10:00",
  "10:00 - 12:00",
  "13:00 - 15:00",
  "15:00 - 17:00",
] as const;

export type ReservationTimeSlot = (typeof RESERVATION_TIME_SLOTS)[number];
