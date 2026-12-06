import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, reservations } from "@/db";
import { requireRole } from "@/lib/auth/server";

interface RouteContext {
  params: { id: string };
}

export async function POST(_request: Request, context: RouteContext) {
  const auth = await requireRole(["Nursing Student", "Clinical Instructor"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const reservationId = Number(context.params.id);
  if (!Number.isInteger(reservationId) || reservationId <= 0) {
    return NextResponse.json(
      { error: "Invalid reservation ID." },
      { status: 400 }
    );
  }

  try {
    const [existing] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, reservationId))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Reservation not found." },
        { status: 404 }
      );
    }

    if (existing.requester_id !== auth.user.id) {
      return NextResponse.json(
        { error: "You can only cancel your own reservation requests." },
        { status: 403 }
      );
    }

    if (
      existing.status !== "Pending CI Review" &&
      existing.status !== "Pending CSR Review"
    ) {
      return NextResponse.json(
        {
          error: `Reservation is already ${existing.status} and cannot be cancelled.`,
        },
        { status: 409 }
      );
    }

    await db
      .update(reservations)
      .set({ status: "Cancelled" })
      .where(eq(reservations.id, reservationId));

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("POST /api/reservations/[id]/cancel error:", error);
    return NextResponse.json(
      { error: "Unable to cancel reservation." },
      { status: 500 }
    );
  }
}
