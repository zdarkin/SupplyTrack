import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db, roles, users } from "@/db";
import { requireRole } from "@/lib/auth/server";
import { isDuplicateKeyError } from "@/lib/db-errors";
import { listInstructors } from "@/lib/terms-procedures";
import {
  createInstructorSchema,
  getFirstValidationMessage,
} from "@/lib/validations";

export async function GET() {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const instructors = await listInstructors();
    return NextResponse.json({ instructors });
  } catch (error) {
    console.error("GET /api/admin/instructors error:", error);
    return NextResponse.json(
      { error: "Unable to load Clinical Instructor accounts." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = createInstructorSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: getFirstValidationMessage(
            parsed.error,
            "Please review the Clinical Instructor account fields."
          ),
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const [ciRole] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.role_name, "Clinical Instructor"))
      .limit(1);

    if (!ciRole) {
      return NextResponse.json(
        {
          error:
            "Unable to create the Clinical Instructor account right now. Please try again later.",
        },
        { status: 500 }
      );
    }

    const input = parsed.data;
    const password_hash = await bcrypt.hash(input.password, 10);

    const [insertResult] = await db.insert(users).values({
      role_id: ciRole.id,
      id_number: input.id_number.trim(),
      full_name: input.full_name.trim(),
      email: input.email.trim().toLowerCase(),
      year_level: null,
      department: input.department.trim(),
      password_hash,
      status: input.status,
    });

    const [created] = await db
      .select({
        id: users.id,
        id_number: users.id_number,
        full_name: users.full_name,
        email: users.email,
        department: users.department,
        status: users.status,
      })
      .from(users)
      .where(eq(users.id, Number(insertResult.insertId)))
      .limit(1);

    return NextResponse.json({ instructor: created }, { status: 201 });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        {
          error: "An account with this Faculty ID or HTU email already exists.",
        },
        { status: 409 }
      );
    }
    console.error("POST /api/admin/instructors error:", error);
    return NextResponse.json(
      { error: "Unable to create Clinical Instructor account." },
      { status: 500 }
    );
  }
}
