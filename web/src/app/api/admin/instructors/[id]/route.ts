import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { and, eq, or, sql } from "drizzle-orm";
import {
  borrowingTransactions,
  db,
  reservations,
  roles,
  users,
} from "@/db";
import { requireRole } from "@/lib/auth/server";
import { isDuplicateKeyError } from "@/lib/db-errors";
import {
  getFirstValidationMessage,
  updateInstructorSchema,
} from "@/lib/validations";

function parsePositiveId(raw: string): number | null {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

async function getTargetInstructor(instructorId: number) {
  const [row] = await db
    .select({
      id: users.id,
      role: roles.role_name,
      id_number: users.id_number,
      full_name: users.full_name,
      email: users.email,
      department: users.department,
      status: users.status,
    })
    .from(users)
    .innerJoin(roles, eq(users.role_id, roles.id))
    .where(and(eq(users.id, instructorId), eq(roles.role_name, "Clinical Instructor")))
    .limit(1);

  return row ?? null;
}

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const instructorId = parsePositiveId(context.params.id);
  if (!instructorId) {
    return NextResponse.json(
      { error: "Invalid Clinical Instructor ID." },
      { status: 400 }
    );
  }

  try {
    const existing = await getTargetInstructor(instructorId);
    if (!existing) {
      return NextResponse.json(
        { error: "Clinical Instructor account not found." },
        { status: 404 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = updateInstructorSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: getFirstValidationMessage(
            parsed.error,
            "Please review the Clinical Instructor fields."
          ),
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const updateValues: Partial<typeof users.$inferInsert> = {
      id_number: input.id_number?.trim() ?? existing.id_number,
      full_name: input.full_name?.trim() ?? existing.full_name,
      email: input.email?.trim().toLowerCase() ?? existing.email,
      department:
        input.department !== undefined
          ? input.department?.trim() || null
          : existing.department,
      status: input.status ?? existing.status,
    };

    if (input.password && input.password.length >= 8) {
      updateValues.password_hash = await bcrypt.hash(input.password, 10);
    }

    await db
      .update(users)
      .set(updateValues)
      .where(eq(users.id, instructorId));

    const updated = await getTargetInstructor(instructorId);
    return NextResponse.json({ instructor: updated });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        {
          error: "An account with this Faculty ID or HTU email already exists.",
        },
        { status: 409 }
      );
    }
    console.error("PATCH /api/admin/instructors/[id] error:", error);
    return NextResponse.json(
      { error: "Unable to update Clinical Instructor account." },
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

  const instructorId = parsePositiveId(context.params.id);
  if (!instructorId) {
    return NextResponse.json(
      { error: "Invalid Clinical Instructor ID." },
      { status: 400 }
    );
  }

  try {
    const existing = await getTargetInstructor(instructorId);
    if (!existing) {
      return NextResponse.json(
        { error: "Clinical Instructor account not found." },
        { status: 404 }
      );
    }

    const [[resRef], [borRef]] = await Promise.all([
      db
        .select({ count: sql<number>`COUNT(*)` })
        .from(reservations)
        .where(
          or(
            eq(reservations.requester_id, instructorId),
            eq(reservations.instructor_id, instructorId),
            eq(reservations.approved_by_id, instructorId)
          )
        ),
      db
        .select({ count: sql<number>`COUNT(*)` })
        .from(borrowingTransactions)
        .where(
          or(
            eq(borrowingTransactions.borrower_id, instructorId),
            eq(borrowingTransactions.processed_by_id, instructorId)
          )
        ),
    ]);

    if (Number(resRef?.count ?? 0) > 0 || Number(borRef?.count ?? 0) > 0) {
      return NextResponse.json(
        {
          error:
            "Cannot delete this Clinical Instructor because they are linked to existing reservations or borrowings. Set their status to Inactive instead.",
        },
        { status: 409 }
      );
    }

    await db.delete(users).where(eq(users.id, instructorId));
    return NextResponse.json({ deletedId: instructorId });
  } catch (error) {
    console.error("DELETE /api/admin/instructors/[id] error:", error);
    return NextResponse.json(
      { error: "Unable to delete Clinical Instructor account." },
      { status: 500 }
    );
  }
}
