export const PICKUP_EXPIRATION_HOURS = 24;
export const PICKUP_EXPIRATION_MS = PICKUP_EXPIRATION_HOURS * 60 * 60 * 1000;

export function isApprovedReservationExpired(
  row: {
    status: string;
    csr_reviewed_at: Date | string | null;
    created_at?: Date | string | null;
  },
  nowMs: number = Date.now()
): boolean {
  if (row.status !== "Approved") return false;
  const reference = row.csr_reviewed_at ?? row.created_at ?? null;
  if (!reference) return false;
  const refMs =
    reference instanceof Date ? reference.getTime() : new Date(reference).getTime();
  if (Number.isNaN(refMs)) return false;
  return nowMs - refMs >= PICKUP_EXPIRATION_MS;
}
