import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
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
import { formatShortDate } from "@/lib/format";
import {
  createNotification,
  getActiveCsrCustodians,
  notifyUsers,
} from "@/lib/notifications";
import {
  computeCsrReservationCounts,
  formatReservationCode,
  getActiveAcademicTerm,
  getLocalTodayIso,
  listHydratedReservations,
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
        counts: { pending_ci, endorsed, declined, class_requests },
      });
    }

    const pending_ci = rows.filter((r) => r.status === "Pending CI Review").length;
    const pending_csr = rows.filter(
      (r) => r.status === "Pending CSR Review"
    ).length;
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
      .select({ id: inventoryItems.id, item_name: inventoryItems.item_name })
      .from(inventoryItems)
      .where(inArray(inventoryItems.id, itemIds));

    if (foundItems.length !== itemIds.length) {
      return NextResponse.json(
        { error: "One or more selected inventory items could not be found." },
        { status: 400 }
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
          time_slot: input.time_slot,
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

    // Clinical Instructor direct class-section request -> skips CI review, enters Pending CSR Review directly
    const classSection = input.class_section?.trim();
    if (!classSection) {
      return NextResponse.json(
        { error: "Enter a class section (e.g., BSN III - Section B)." },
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
        time_slot: input.time_slot,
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
