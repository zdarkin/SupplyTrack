import { NextResponse } from "next/server";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  db,
  inventoryItems,
  reservationItems,
  reservations,
} from "@/db";
import { requireRole } from "@/lib/auth/server";
import { formatShortDate } from "@/lib/format";
import { createNotification } from "@/lib/notifications";
import {
  RESERVATION_TIME_SLOTS,
  formatReservationCode,
  getActiveAcademicTerm,
  getLocalTodayIso,
  listHydratedReservations,
} from "@/lib/reservations";
import { isSameDayReturnTimeValid } from "@/lib/reservations-shared";
import {
  appealReservationSchema,
  getFirstValidationMessage,
} from "@/lib/validations";

interface RouteContext {
  params: { id: string };
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireRole(["Nursing Student"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  if (auth.user.status === "Clearance Freeze") {
    return NextResponse.json(
      {
        error:
          "Your account currently has a Clearance Freeze. Settle pending CSR items before appealing reservations.",
      },
      { status: 403 }
    );
  }

  const reservationId = Number(context.params.id);
  if (!Number.isInteger(reservationId) || reservationId <= 0) {
    return NextResponse.json(
      { error: "Invalid reservation ID." },
      { status: 400 }
    );
  }

  try {
    const activeTerm = await getActiveAcademicTerm();
    if (!activeTerm || !activeTerm.reservation_intake_open) {
      return NextResponse.json(
        {
          error:
            "Online reservation intake is currently closed for the active academic term.",
        },
        { status: 409 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = appealReservationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: getFirstValidationMessage(
            parsed.error,
            "Please review your appeal message and updated reservation details."
          ),
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, reservationId))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Reservation request not found." },
        { status: 404 }
      );
    }

    if (existing.requester_id !== auth.user.id) {
      return NextResponse.json(
        { error: "You can only appeal your own declined reservation requests." },
        { status: 403 }
      );
    }

    if (
      existing.status !== "CI Declined" &&
      existing.status !== "CSR Declined"
    ) {
      return NextResponse.json(
        {
          error: `Only declined reservations can be appealed. This request is currently ${existing.status}.`,
        },
        { status: 409 }
      );
    }

    const input = parsed.data;
    const todayIso = getLocalTodayIso();
    if (input.reserved_date < todayIso) {
      return NextResponse.json(
        { error: "Pickup date cannot be in the past." },
        { status: 400 }
      );
    }

    if (
      input.reserved_date < activeTerm.start_date ||
      input.reserved_date > activeTerm.end_date
    ) {
      return NextResponse.json(
        {
          error: `Reservation date must fall within the active academic term (${formatShortDate(activeTerm.start_date)} to ${formatShortDate(activeTerm.end_date)}).`,
        },
        { status: 400 }
      );
    }

    const resolvedReturnDate =
      input.return_date ?? existing.return_date ?? input.reserved_date;
    const resolvedReturnTime =
      input.return_time ?? existing.return_time ?? "17:00";
    if (resolvedReturnDate < input.reserved_date) {
      return NextResponse.json(
        { error: "Target return date cannot be earlier than the pickup date." },
        { status: 400 }
      );
    }
    if (resolvedReturnDate > activeTerm.end_date) {
      return NextResponse.json(
        {
          error: `Target return date must fall within the active academic term (on or before ${formatShortDate(activeTerm.end_date)}).`,
        },
        { status: 400 }
      );
    }
    if (
      !isSameDayReturnTimeValid(
        input.reserved_date,
        resolvedReturnDate,
        input.time_slot,
        resolvedReturnTime
      )
    ) {
      return NextResponse.json(
        {
          error:
            "For same-day returns, the target return time must be after the pickup start time.",
        },
        { status: 400 }
      );
    }

    const allowedSlot = RESERVATION_TIME_SLOTS.find(
      (slot) => slot === input.time_slot
    );
    if (!allowedSlot) {
      return NextResponse.json(
        { error: "Select a valid CSR pickup time slot." },
        { status: 400 }
      );
    }

    const [slotStart, slotEnd] = allowedSlot.split(" - ");
    const opStart = String(activeTerm.operating_hours_start).slice(0, 5);
    const opEnd = String(activeTerm.operating_hours_end).slice(0, 5);
    if (!slotStart || !slotEnd || slotStart < opStart || slotEnd > opEnd) {
      return NextResponse.json(
        {
          error: `Selected time slot (${allowedSlot}) is outside CSR operating hours (${opStart} to ${opEnd}).`,
        },
        { status: 400 }
      );
    }

    // Aggregate quantities by item_id
    const quantityByItem = new Map<number, number>();
    for (const item of input.items) {
      quantityByItem.set(
        item.item_id,
        (quantityByItem.get(item.item_id) ?? 0) + item.quantity
      );
    }
    const itemIds = Array.from(quantityByItem.keys());

    const foundItems = await db
      .select({
        id: inventoryItems.id,
        item_name: inventoryItems.item_name,
        available_quantity: inventoryItems.available_quantity,
        condition_status: inventoryItems.condition_status,
      })
      .from(inventoryItems)
      .where(inArray(inventoryItems.id, itemIds));

    if (foundItems.length !== itemIds.length) {
      return NextResponse.json(
        { error: "One or more selected inventory items could not be found." },
        { status: 400 }
      );
    }

    const committedRows = await db
      .select({
        item_id: reservationItems.item_id,
        committed_qty: sql<number>`COALESCE(SUM(${reservationItems.quantity}), 0)`,
      })
      .from(reservationItems)
      .innerJoin(
        reservations,
        eq(reservationItems.reservation_id, reservations.id)
      )
      .where(
        and(
          eq(reservations.reserved_date, input.reserved_date),
          eq(reservations.status, "Approved"),
          inArray(reservationItems.item_id, itemIds)
        )
      )
      .groupBy(reservationItems.item_id);

    const committedMap = new Map(
      committedRows.map((r) => [r.item_id, Number(r.committed_qty ?? 0)])
    );

    const insufficientItems = foundItems.filter((item) => {
      const requestedQty = quantityByItem.get(item.id) ?? 0;
      const committed = committedMap.get(item.id) ?? 0;
      const projectedAvailable = Math.max(0, item.available_quantity - committed);
      return (
        item.condition_status !== "Available" || projectedAvailable < requestedQty
      );
    });

    if (insufficientItems.length > 0) {
      const details = insufficientItems
        .map((item) => {
          const requestedQty = quantityByItem.get(item.id) ?? 0;
          const committed = committedMap.get(item.id) ?? 0;
          const projectedAvailable = Math.max(
            0,
            item.available_quantity - committed
          );
          return item.condition_status !== "Available"
            ? `${item.item_name} (${item.condition_status})`
            : `${item.item_name} (requested ${requestedQty}, projected available ${projectedAvailable})`;
        })
        .join("; ");
      return NextResponse.json(
        {
          error: `Insufficient projected stock for ${formatShortDate(input.reserved_date)}: ${details}.`,
        },
        { status: 409 }
      );
    }

    // Resolve the specific reviewer who originally declined this request.
    const resolvedDeclinedByRole =
      existing.declined_by_role ??
      (existing.status === "CI Declined"
        ? "Clinical Instructor"
        : "CSR Custodian");
    const resolvedDeclinedById =
      existing.declined_by_id ??
      (resolvedDeclinedByRole === "Clinical Instructor"
        ? existing.instructor_id
        : existing.approved_by_id);

    if (!resolvedDeclinedById) {
      return NextResponse.json(
        {
          error:
            "Unable to identify the original reviewer who declined this request.",
        },
        { status: 409 }
      );
    }

    await db.transaction(async (tx) => {
      // Preserve decline_reason, decline_context, ci_remarks, and csr_remarks intact.
      await tx
        .update(reservations)
        .set({
          status: "Appealed",
          appeal_message: input.appeal_message.trim(),
          appealed_at: new Date(),
          reserved_date: input.reserved_date,
          return_date: resolvedReturnDate,
          return_time: resolvedReturnTime,
          time_slot: allowedSlot,
          declined_by_id: resolvedDeclinedById,
          declined_by_role: resolvedDeclinedByRole,
        })
        .where(eq(reservations.id, reservationId));

      await tx
        .delete(reservationItems)
        .where(eq(reservationItems.reservation_id, reservationId));

      await tx.insert(reservationItems).values(
        itemIds.map((itemId) => ({
          reservation_id: reservationId,
          item_id: itemId,
          quantity: quantityByItem.get(itemId) ?? 1,
        }))
      );
    });

    const code = formatReservationCode(reservationId);
    // Notify ONLY the specific Clinical Instructor or CSR Custodian who originally declined.
    await createNotification({
      user_id: resolvedDeclinedById,
      reservation_id: reservationId,
      notification_type: "RESERVATION_APPEALED",
      channel: "Both",
      emailSubject: `SupplyTrack: Appeal Submitted for ${code}`,
      message: `${auth.user.full_name} (${auth.user.id_number}) appealed declined reservation ${code} for ${formatShortDate(input.reserved_date)} (${allowedSlot}). Appeal: "${input.appeal_message.trim()}"`,
    });

    const [hydrated] = await listHydratedReservations({
      role: auth.user.role,
      userId: auth.user.id,
      reservationId,
    });

    return NextResponse.json({ reservation: hydrated });
  } catch (error) {
    console.error("POST /api/reservations/[id]/appeal error:", error);
    return NextResponse.json(
      { error: "Unable to submit appeal." },
      { status: 500 }
    );
  }
}
