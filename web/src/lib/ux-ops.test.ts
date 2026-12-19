import assert from "node:assert/strict";
import test from "node:test";
import {
  filterReservationsByDateRange,
  formatTime12Hour,
  isSameDayReturnTimeValid,
} from "./reservations-shared";
import { isApprovedReservationExpired } from "./reservation-expiration-utils";
import {
  appealReservationSchema,
  submitReservationRequestSchema,
} from "./validations";

test("filterReservationsByDateRange filters accurately by created_at", () => {
  const nowMs = Date.parse("2026-12-20T12:00:00Z");
  const rows = [
    { id: 1, created_at: "2026-12-20T06:00:00Z" }, // 6h ago
    { id: 2, created_at: "2026-12-16T12:00:00Z" }, // 4d ago
    { id: 3, created_at: "2026-12-01T12:00:00Z" }, // 19d ago
    { id: 4, created_at: "2026-09-01T12:00:00Z" }, // ~110d ago
    { id: 5, created_at: "2026-02-01T12:00:00Z" }, // ~322d ago
    { id: 6, created_at: "2025-01-01T12:00:00Z" }, // > 1y ago
  ];

  assert.deepEqual(
    filterReservationsByDateRange(rows, "24h", nowMs).map((r) => r.id),
    [1]
  );
  assert.deepEqual(
    filterReservationsByDateRange(rows, "7d", nowMs).map((r) => r.id),
    [1, 2]
  );
  assert.deepEqual(
    filterReservationsByDateRange(rows, "30d", nowMs).map((r) => r.id),
    [1, 2, 3]
  );
  assert.deepEqual(
    filterReservationsByDateRange(rows, "180d", nowMs).map((r) => r.id),
    [1, 2, 3, 4]
  );
  assert.deepEqual(
    filterReservationsByDateRange(rows, "365d", nowMs).map((r) => r.id),
    [1, 2, 3, 4, 5]
  );
  assert.deepEqual(
    filterReservationsByDateRange(rows, "all", nowMs).map((r) => r.id),
    [1, 2, 3, 4, 5, 6]
  );
});

test("isApprovedReservationExpired enforces exact 24-hour window from csr_reviewed_at", () => {
  const nowMs = Date.parse("2026-12-20T12:00:00Z");
  const under24 = new Date(nowMs - (23 * 60 + 59) * 60 * 1000);
  const over24 = new Date(nowMs - (24 * 60 + 1) * 60 * 1000);

  assert.equal(
    isApprovedReservationExpired({ status: "Approved", csr_reviewed_at: under24 }, nowMs),
    false
  );
  assert.equal(
    isApprovedReservationExpired({ status: "Approved", csr_reviewed_at: over24 }, nowMs),
    true
  );
  assert.equal(
    isApprovedReservationExpired({ status: "Fulfilled", csr_reviewed_at: over24 }, nowMs),
    false
  );
});

test("same-day return time validation and 12-hour formatter work cleanly", () => {
  assert.equal(
    isSameDayReturnTimeValid("2026-12-21", "2026-12-21", "08:00 - 10:00", "17:00"),
    true
  );
  assert.equal(
    isSameDayReturnTimeValid("2026-12-21", "2026-12-21", "13:00 - 15:00", "11:00"),
    false
  );
  assert.equal(
    isSameDayReturnTimeValid("2026-12-21", "2026-12-22", "15:00 - 17:00", "08:00"),
    true
  );
  assert.equal(formatTime12Hour("17:00"), "5:00 PM");
  assert.equal(formatTime12Hour("08:30"), "8:30 AM");
});

test("reservation schemas accept request_notes and return_time", () => {
  const res = submitReservationRequestSchema.safeParse({
    class_section: "BSN III - Block B",
    request_notes: "Room 304 and Room 305 split demonstration",
    reserved_date: "2026-12-22",
    return_date: "2026-12-22",
    return_time: "17:00",
    time_slot: "08:00 - 10:00",
    items: [{ item_id: 1, quantity: 3 }],
  });
  assert.equal(res.success, true);

  const appeal = appealReservationSchema.safeParse({
    appeal_message: "Adjusted pickup and return time.",
    reserved_date: "2026-12-22",
    return_date: "2026-12-23",
    return_time: "16:30",
    time_slot: "10:00 - 12:00",
    items: [{ item_id: 1, quantity: 2 }],
  });
  assert.equal(appeal.success, true);
});
