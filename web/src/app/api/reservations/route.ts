import { NextResponse } from "next/server";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  clinicalProcedures,
  db,
  inventoryItems,
  reservationItems,
  reservations,
  roles,
  users,
} from "@/db";
import { requireRole } from "@/lib/auth/server";
import { remoteApiFetch } from "@/lib/desktop-bridge";
import { isDesktopMode } from "@/lib/desktop-mode";
import {
  listReservationsFromSqlite,
  saveReservationsToSqlite,
} from "@/lib/desktop-sqlite";
import { formatShortDate } from "@/lib/format";
import {
  createNotification,
  getActiveCsrCustodians,
  notifyUsers,
} from "@/lib/notifications";
import { isSameDayReturnTimeValid } from "@/lib/reservations-shared";
import {
  RESERVATION_TIME_SLOTS,
  computeCsrReservationCounts,
  formatReservationCode,
  getActiveAcademicTerm,
  getLocalTodayIso,
  listHydratedReservations,
  type ReservationRecord,
} from "@/lib/reservations";
import {
  getFirstValidationMessage,
  submitReservationRequestSchema,
} from "@/lib/validations";

export async function GET() {
  const auth = await requireRole([
    "Nursing Student",
    "Clinical Instructor",
    "CSR Custodian",
  ]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    if (isDesktopMode()) {
      const remote = await remoteApiFetch("/api/reservations", {
        timeoutMs: 4500,
      });
      if (remote.ok && remote.response.ok) {
        const data = (await remote.response.json().catch(() => null)) as {
          reservations?: ReservationRecord[];
        } | null;
        if (Array.isArray(data?.reservations)) {
          saveReservationsToSqlite(data.reservations);
          return NextResponse.json({
            reservations: data.reservations,
            counts: computeCsrReservationCounts(data.reservations),
            offline: false,
          });
        }
      }

      const cached = listReservationsFromSqlite();
      return NextResponse.json({
        reservations: cached,
        counts: computeCsrReservationCounts(cached),
        offline: true,
      });
    }

    const rows = await listHydratedReservations({
      role: auth.user.role,
      userId: auth.user.id,
    });

    if (auth.user.role === "CSR Custodian") {
      return NextResponse.json({
        reservations: rows,
        counts: computeCsrReservationCounts(rows),
      });
    }

    if (auth.user.role === "Clinical Instructor") {
      const pending_ci = rows.filter(
        (r) =>
          r.request_type === "Student" &&
          r.instructor?.id === auth.user.id &&
          r.status === "Pending CI Review"
      ).length;
      const endorsed = rows.filter(
        (r) =>
          r.request_type === "Student" &&
          r.instructor?.id === auth.user.id &&
          (r.status === "Pending CSR Review" ||
            r.status === "Approved" ||
            r.status === "Fulfilled")
      ).length;
      const appealed = rows.filter(
        (r) =>
          r.request_type === "Student" &&
          r.status === "Appealed" &&
          r.declined_by_role === "Clinical Instructor" &&
          (r.declined_by?.id ?? r.instructor?.id) === auth.user.id
      ).length;
      const declined = rows.filter(
        (r) =>
          r.request_type === "Student" &&
          r.instructor?.id === auth.user.id &&
          (r.status === "CI Declined" || r.status === "CSR Declined")
      ).length;
      const class_requests = rows.filter(
        (r) =>
          r.request_type === "Clinical Instructor" &&
          r.requester.id === auth.user.id
      ).length;

      return NextResponse.json({
        reservations: rows,
        counts: { pending_ci, appealed, endorsed, declined, class_requests },
      });
    }

    const pending_ci = rows.filter((r) => r.status === "Pending CI Review").length;
    const pending_csr = rows.filter(
      (r) => r.status === "Pending CSR Review"
    ).length;
    const appealed = rows.filter((r) => r.status === "Appealed").length;
    const approved = rows.filter(
      (r) => r.status === "Approved" || r.status === "Fulfilled"
    ).length;
    const declined = rows.filter(
      (r) =>
        r.status === "CI Declined" ||
        r.status === "CSR Declined" ||
        r.status === "Cancelled"
    ).length;

    return NextResponse.json({
      reservations: rows,
      counts: {
        pending_ci,
        pending_csr,
        appealed,
        approved,
        declined,
        total: rows.length,
      },
    });
  } catch (error) {
    console.error("GET /api/reservations error:", error);
    return NextResponse.json(
      { error: "Unable to load reservations." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  if (isDesktopMode()) {
    return NextResponse.json(
      { error: "This desktop application is restricted to CSR Custodian use only." },
      { status: 403 }
    );
  }

  const auth = await requireRole(["Nursing Student", "Clinical Instructor"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  if (auth.user.status === "Clearance Freeze") {
    return NextResponse.json(
      {
        error:
          "Your account currently has a Clearance Freeze. Settle pending CSR items before placing new reservations.",
      },
      { status: 403 }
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
    const parsed = submitReservationRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: getFirstValidationMessage(
            parsed.error,
            "Please review your reservation details and try again."
          ),
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const todayIso = getLocalTodayIso();
    if (input.reserved_date < todayIso) {
      return NextResponse.json(
        { error: "Reservation pickup date cannot be in the past." },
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
      auth.user.role === "Nursing Student"
        ? input.return_date ?? input.reserved_date
        : input.return_date ?? null;

    const resolvedReturnTime =
      auth.user.role === "Nursing Student"
        ? input.return_time ?? "17:00"
        : input.return_time ?? null;

    if (resolvedReturnDate) {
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
        resolvedReturnTime &&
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

    let procedureName: string | null = null;
    if (input.procedure_id) {
      const [proc] = await db
        .select({
          id: clinicalProcedures.id,
          procedure_name: clinicalProcedures.procedure_name,
        })
        .from(clinicalProcedures)
        .where(eq(clinicalProcedures.id, input.procedure_id))
        .limit(1);

      if (!proc) {
        return NextResponse.json(
          { error: "Selected clinical procedure bundle does not exist." },
          { status: 400 }
        );
      }
      procedureName = proc.procedure_name;
    }

    if (auth.user.role === "Nursing Student") {
      if (!input.instructor_id) {
        return NextResponse.json(
          { error: "Select a verified Clinical Instructor for endorsement." },
          { status: 400 }
        );
      }

      const [instructor] = await db
        .select({
          id: users.id,
          full_name: users.full_name,
          status: users.status,
          role_name: roles.role_name,
        })
        .from(users)
        .innerJoin(roles, eq(users.role_id, roles.id))
        .where(
          and(
            eq(users.id, input.instructor_id),
            eq(roles.role_name, "Clinical Instructor")
          )
        )
        .limit(1);

      if (!instructor || instructor.status !== "Active") {
        return NextResponse.json(
          {
            error:
              "Selected Clinical Instructor is not active or cannot endorse requests.",
          },
          { status: 400 }
        );
      }

      const createdId = await db.transaction(async (tx) => {
        const [insertRes] = await tx.insert(reservations).values({
          request_type: "Student",
          requester_id: auth.user.id,
          instructor_id: instructor.id,
          term_id: activeTerm.id,
          procedure_id: input.procedure_id ?? null,
          class_section: null,
          status: "Pending CI Review",
          reserved_date: input.reserved_date,
          return_date: resolvedReturnDate,
          return_time: resolvedReturnTime,
          time_slot: input.time_slot,
          request_notes: input.request_notes?.trim() || null,
        });

        const reservationId = Number(insertRes.insertId);
        await tx.insert(reservationItems).values(
          itemIds.map((itemId) => ({
            reservation_id: reservationId,
            item_id: itemId,
            quantity: quantityByItem.get(itemId) ?? 1,
          }))
        );
        return reservationId;
      });

      const code = formatReservationCode(createdId);
      const subjectLabel = procedureName
        ? `${procedureName} (${itemIds.length} items)`
        : `${itemIds.length} ad-hoc item(s)`;

      await createNotification({
        user_id: instructor.id,
        reservation_id: createdId,
        notification_type: "RESERVATION_SUBMITTED_CI",
        channel: "Both",
        emailSubject: `SupplyTrack: Student Request ${code} Pending Your Review`,
        message: `${auth.user.full_name} (${auth.user.id_number}) submitted ${code} for ${subjectLabel} on ${formatShortDate(input.reserved_date)} (${input.time_slot}). Review and endorse or decline in your CI Queue.`,
      });

      const [hydrated] = await listHydratedReservations({
        role: auth.user.role,
        userId: auth.user.id,
        reservationId: createdId,
      });

      return NextResponse.json({ reservation: hydrated }, { status: 201 });
    }

    // Clinical Instructor direct block request -> skips CI review, enters Pending CSR Review directly
    const classSection = input.class_section?.trim();
    if (!classSection) {
      return NextResponse.json(
        { error: "Enter a block (e.g., BSN III - Block B)." },
        { status: 400 }
      );
    }

    const createdId = await db.transaction(async (tx) => {
      const [insertRes] = await tx.insert(reservations).values({
        request_type: "Clinical Instructor",
        requester_id: auth.user.id,
        instructor_id: null,
        term_id: activeTerm.id,
        procedure_id: input.procedure_id ?? null,
        class_section: classSection,
        status: "Pending CSR Review",
        reserved_date: input.reserved_date,
        return_date: input.return_date ?? null,
        return_time: input.return_time ?? null,
        time_slot: input.time_slot,
        request_notes: input.request_notes?.trim() || null,
      });

      const reservationId = Number(insertRes.insertId);
      await tx.insert(reservationItems).values(
        itemIds.map((itemId) => ({
          reservation_id: reservationId,
          item_id: itemId,
          quantity: quantityByItem.get(itemId) ?? 1,
        }))
      );
      return reservationId;
    });

    const code = formatReservationCode(createdId);
    const subjectLabel = procedureName
      ? `${procedureName}`
      : `${itemIds.length} item(s)`;
    const custodians = await getActiveCsrCustodians();

    if (custodians.length > 0) {
      await notifyUsers(
        custodians.map((csr) => ({
          user_id: csr.id,
          reservation_id: createdId,
          notification_type: "RESERVATION_SUBMITTED_CSR",
          channel: "Both" as const,
          emailSubject: `SupplyTrack: Direct CI Class Request ${code}`,
          message: `${auth.user.full_name} submitted direct class reservation ${code} (${classSection}) for ${subjectLabel} on ${formatShortDate(input.reserved_date)} (${input.time_slot}).`,
        }))
      );
    }

    const [hydrated] = await listHydratedReservations({
      role: auth.user.role,
      userId: auth.user.id,
      reservationId: createdId,
    });

    return NextResponse.json({ reservation: hydrated }, { status: 201 });
  } catch (error) {
    console.error("POST /api/reservations error:", error);
    return NextResponse.json(
      { error: "Unable to submit equipment reservation." },
      { status: 500 }
    );
  }
}
