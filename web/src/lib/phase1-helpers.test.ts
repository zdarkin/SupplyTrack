import assert from "node:assert/strict";
import test from "node:test";
import {
  generateRawResetToken,
  hashResetToken,
  isResetTokenUsable,
} from "./password-reset-utils";
import { computePromotionPlan } from "./year-promotion";
import {
  appealReservationSchema,
  submitReservationRequestSchema,
} from "./validations";

test("password reset token generation and SHA-256 hashing are deterministic and unique", () => {
  const tokenA = generateRawResetToken();
  const tokenB = generateRawResetToken();
  assert.notEqual(tokenA, tokenB);
  assert.equal(hashResetToken(tokenA).length, 64);
  assert.equal(hashResetToken(tokenA), hashResetToken(tokenA));
  assert.notEqual(hashResetToken(tokenA), hashResetToken(tokenB));
});

test("isResetTokenUsable rejects used and expired tokens", () => {
  const now = new Date("2026-12-20T10:00:00Z");
  const future = new Date("2026-12-20T10:30:00Z");
  const past = new Date("2026-12-20T09:59:59Z");

  assert.equal(isResetTokenUsable({ expires_at: future, used_at: null }, now), true);
  assert.equal(isResetTokenUsable({ expires_at: future, used_at: now }, now), false);
  assert.equal(isResetTokenUsable({ expires_at: past, used_at: null }, now), false);
});

test("computePromotionPlan advances active levels 1-3, skips Inactive, and keeps Level 4 by default", () => {
  const plan = computePromotionPlan([
    { id: 1, year_level: 1, status: "Active", activeBorrowingCount: 0 },
    { id: 2, year_level: 2, status: "Clearance Freeze", activeBorrowingCount: 1 },
    { id: 3, year_level: 3, status: "Active", activeBorrowingCount: 0 },
    { id: 4, year_level: 4, status: "Active", activeBorrowingCount: 0 },
    { id: 5, year_level: 2, status: "Inactive", activeBorrowingCount: 0 },
  ]);

  assert.deepEqual(plan.toLevel2, [1]);
  assert.deepEqual(plan.toLevel3, [2]);
  assert.deepEqual(plan.toLevel4, [3]);
  assert.deepEqual(plan.toGraduateInactive, []);
  assert.equal(plan.skippedInactive, 1);
  assert.equal(plan.skippedLevel4Kept, 1);
});

test("computePromotionPlan graduates only clear Level 4 students when enabled", () => {
  const plan = computePromotionPlan(
    [
      { id: 10, year_level: 4, status: "Active", activeBorrowingCount: 0 },
      { id: 11, year_level: 4, status: "Active", activeBorrowingCount: 2 },
      { id: 12, year_level: 4, status: "Clearance Freeze", activeBorrowingCount: 0 },
    ],
    { graduateLevel4: true }
  );

  assert.deepEqual(plan.toGraduateInactive, [10]);
  assert.equal(plan.skippedLevel4WithHoldOrBorrowing, 2);
});

test("reservation and appeal schemas accept optional return_date", () => {
  const submit = submitReservationRequestSchema.safeParse({
    instructor_id: 2,
    reserved_date: "2026-12-21",
    return_date: "2026-12-23",
    time_slot: "08:00 - 10:00",
    items: [{ item_id: 1, quantity: 2 }],
  });
  assert.equal(submit.success, true);

  const appeal = appealReservationSchema.safeParse({
    appeal_message: "Adjusted schedule to avoid conflict.",
    reserved_date: "2026-12-22",
    return_date: "2026-12-24",
    time_slot: "10:00 - 12:00",
    items: [{ item_id: 1, quantity: 1 }],
  });
  assert.equal(appeal.success, true);
});
