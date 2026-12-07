import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq, or, sql } from "drizzle-orm";
import { db, roles, users } from "@/db";
import { setSessionCookie } from "@/lib/auth/server";
import { isDuplicateKeyError } from "@/lib/db-errors";
import {
  getFirstValidationMessage,
  studentSignupSchema,
} from "@/lib/validations";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = studentSignupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: getFirstValidationMessage(
            parsed.error,
            "Please review the registration fields."
          ),
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { id_number, full_name, email, year_level, password } = parsed.data;
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedId = id_number.trim();

    const [existing] = await db
      .select({
        id_number: users.id_number,
        email: users.email,
      })
      .from(users)
      .where(
        or(
          eq(sql`LOWER(${users.email})`, normalizedEmail),
          eq(sql`LOWER(${users.id_number})`, normalizedId.toLowerCase())
        )
      )
      .limit(1);

    if (existing) {
      const sameEmail = existing.email.toLowerCase() === normalizedEmail;
      return NextResponse.json(
        {
          error: sameEmail
            ? "An account with this HTU email already exists."
            : "An account with this Student ID already exists.",
        },
        { status: 409 }
      );
    }

    const [studentRole] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.role_name, "Nursing Student"))
      .limit(1);

    if (!studentRole) {
      return NextResponse.json(
        {
          error:
            "Account registration is temporarily unavailable. Please contact the CSR Custodian.",
        },
        { status: 500 }
      );
    }

    const password_hash = await bcrypt.hash(password, 10);

    const [insertResult] = await db.insert(users).values({
      role_id: studentRole.id,
      id_number: normalizedId,
      full_name: full_name.trim(),
      email: normalizedEmail,
      year_level,
      department: "BS Nursing",
      password_hash,
      status: "Active",
    });

    const newUserId = Number(insertResult.insertId);

    await setSessionCookie({
      userId: newUserId,
      role: "Nursing Student",
      idNumber: normalizedId,
      fullName: full_name.trim(),
      email: normalizedEmail,
      yearLevel: year_level,
    });

    return NextResponse.json(
      {
        user: {
          id: newUserId,
          role: "Nursing Student",
          id_number: normalizedId,
          full_name: full_name.trim(),
          email: normalizedEmail,
          year_level,
          department: "BS Nursing",
          status: "Active",
        },
        redirectTo: "/student",
      },
      { status: 201 }
    );
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        { error: "An account with this Student ID or email already exists." },
        { status: 409 }
      );
    }
    console.error("Student signup error:", error);
    return NextResponse.json(
      { error: "Unable to create student account right now." },
      { status: 500 }
    );
  }
}
