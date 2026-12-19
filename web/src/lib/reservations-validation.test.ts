import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DECLINE_REASONS,
  formatDeclineReasonText,
} from "./reservations-shared";
import {
  appealReservationSchema,
  reviewReservationSchema,
} from "./validations";

describe("Decline Reason Validation & Formatting", () => {
  it("exposes exactly the 5 required predefined decline reasons", () => {
    assert.deepEqual([...DECLINE_REASONS], [
      "Out of stock",
      "Unreturned item",
      "Under calibration",
      "Schedule conflict",
      "Others",
    ]);
  });

  it("blocks declining without selecting a reason", () => {
    const res = reviewReservationSchema.safeParse({
      decision: "decline",
      decline_reason: null,
      decline_context: "Some note",
    });
    assert.equal(res.success, false);
  });

  it("accepts each of the first 4 predefined reasons with or without context", () => {
    for (const reason of DECLINE_REASONS.slice(0, 4)) {
      const noCtx = reviewReservationSchema.safeParse({
        decision: "decline",
        decline_reason: reason,
        decline_context: null,
      });
      assert.equal(noCtx.success, true, `without context: ${reason}`);

      const withCtx = reviewReservationSchema.safeParse({
        decision: "decline",
        decline_reason: reason,
        decline_context: "Additional context for student",
      });
      assert.equal(withCtx.success, true, `with context: ${reason}`);
    }
  });

  it("requires context text when 'Others' is selected", () => {
    const emptyCtx = reviewReservationSchema.safeParse({
      decision: "decline",
      decline_reason: "Others",
      decline_context: "   ",
    });
    assert.equal(emptyCtx.success, false);

    const validCtx = reviewReservationSchema.safeParse({
      decision: "decline",
      decline_reason: "Others",
      decline_context: "Room unavailable due to accreditation visit.",
    });
    assert.equal(validCtx.success, true);
  });

  it("allows approving without a decline reason", () => {
    const res = reviewReservationSchema.safeParse({
      decision: "approve",
      remarks: "Ready for pickup.",
    });
    assert.equal(res.success, true);
  });

  it("formats decline reason and context cleanly", () => {
    assert.equal(
      formatDeclineReasonText("Out of stock", "Only 1 unit left"),
      "Out of stock - Only 1 unit left"
    );
    assert.equal(
      formatDeclineReasonText("Schedule conflict", "  "),
      "Schedule conflict"
    );
    assert.equal(formatDeclineReasonText(null, null), null);
  });
});

describe("Student Appeal Validation", () => {
  it("requires an appeal message of at least 5 characters and at least 1 item", () => {
    const shortMsg = appealReservationSchema.safeParse({
      appeal_message: "pls",
      reserved_date: "2026-12-20",
      time_slot: "08:00 - 10:00",
      items: [{ item_id: 1, quantity: 1 }],
    });
    assert.equal(shortMsg.success, false);

    const noItems = appealReservationSchema.safeParse({
      appeal_message: "Adjusted pickup date to avoid conflict.",
      reserved_date: "2026-12-20",
      time_slot: "08:00 - 10:00",
      items: [],
    });
    assert.equal(noItems.success, false);
  });

  it("accepts a valid appeal payload with edited details", () => {
    const valid = appealReservationSchema.safeParse({
      appeal_message: "Moved reservation to the afternoon slot and reduced qty.",
      reserved_date: "2026-12-22",
      time_slot: "13:00 - 15:00",
      items: [
        { item_id: 1, quantity: 2 },
        { item_id: 3, quantity: 1 },
      ],
    });
    assert.equal(valid.success, true);
  });
});
