import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { academicTerms, db, reservations } from "@/db";
import { requireRole } from "@/lib/auth/server";
import { isDuplicateKeyError } from "@/lib/db-errors";
import { normalizeSqlTime } from "@/lib/terms-procedures";
import {
  getFirstValidationMessage,
  updateAcademicTermSchema,
} from "@/lib/validations";

function parsePositiveId(raw: string): number | null {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const termId = parsePositiveId(context.params.id);
  if (!termId) {
    return NextResponse.json({ error: "Invalid term ID." }, { status: 400 });
  }

  try {
    const [existing] = await db
      .select()
      .from(academicTerms)
      .where(eq(academicTerms.id, termId))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Academic term not found." },
        { status: 404 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = updateAcademicTermSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: getFirstValidationMessage(
            parsed.error,
            "Please review the academic term fields."
          ),
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const nextStartDate = input.start_date ?? existing.start_date;
    const nextEndDate = input.end_date ?? existing.end_date;
    const nextHoursStart = normalizeSqlTime(
      input.operating_hours_start ?? existing.operating_hours_start
    );
    const nextHoursEnd = normalizeSqlTime(
      input.operating_hours_end ?? existing.operating_hours_end
    );

    if (nextEndDate <= nextStartDate) {
      return NextResponse.json(
        { error: "End date must be after start date." },
        { status: 400 }
      );
    }
    if (nextHoursEnd <= nextHoursStart) {
      return NextResponse.json(
        { error: "Closing time must be after opening time." },
        { status: 400 }
      );
    }

    if (existing.is_active && input.is_active === false) {
      return NextResponse.json(
        {
          error:
            "An active academic term is required. Activate another term instead.",
        },
        { status: 409 }
      );
    }

    const updatedTerm = await db.transaction(async (tx) => {
      if (input.is_active === true) {
        await tx.update(academicTerms).set({ is_active: false });
      }

      await tx
        .update(academicTerms)
        .set({
          school_year: input.school_year?.trim() ?? existing.school_year,
          trimester: input.trimester ?? existing.trimester,
          start_date: nextStartDate,
          end_date: nextEndDate,
          is_active: input.is_active ?? existing.is_active,
          reservation_intake_open:
            input.reservation_intake_open ?? existing.reservation_intake_open,
          operating_hours_start: nextHoursStart,
          operating_hours_end: nextHoursEnd,
        })
        .where(eq(academicTerms.id, termId));

      const [row] = await tx
        .select()
        .from(academicTerms)
        .where(eq(academicTerms.id, termId))
        .limit(1);
      return row;
    });

    return NextResponse.json({ term: updatedTerm });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        {
          error:
            "An academic term for that school year and trimester already exists.",
        },
        { status: 409 }
      );
    }
    console.error("PATCH /api/admin/terms/[id] error:", error);
    return NextResponse.json(
      { error: "Unable to update academic term." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: { id: string } }
) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const termId = parsePositiveId(context.params.id);
  if (!termId) {
    return NextResponse.json({ error: "Invalid term ID." }, { status: 400 });
  }

  try {
    const [existing] = await db
      .select()
      .from(academicTerms)
      .where(eq(academicTerms.id, termId))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Academic term not found." },
        { status: 404 }
      );
    }

    if (existing.is_active) {
      return NextResponse.json(
        {
          error:
            "Cannot delete the active academic term. Activate another term first.",
        },
        { status: 409 }
      );
    }

    const [resRef] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(reservations)
      .where(eq(reservations.term_id, termId));

    if (Number(resRef?.count ?? 0) > 0) {
      return NextResponse.json(
        {
          error:
            "Cannot delete this academic term because reservations are linked to it.",
        },
        { status: 409 }
      );
    }

    await db.delete(academicTerms).where(eq(academicTerms.id, termId));
    return NextResponse.json({ deletedId: termId });
  } catch (error) {
    console.error("DELETE /api/admin/terms/[id] error:", error);
    return NextResponse.json(
      { error: "Unable to delete academic term." },
      { status: 500 }
    );
  }
}
