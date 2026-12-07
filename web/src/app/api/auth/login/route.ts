import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, roles, users } from "@/db";
import { setSessionCookie } from "@/lib/auth/server";
import { getRoleHomePath } from "@/lib/auth/session";
import { getFirstValidationMessage, loginSchema } from "@/lib/validations";

const loginRequestSchema = loginSchema.extend({
  portal: z.enum(["admin", "portal"]).optional().default("portal"),
});

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = loginRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: getFirstValidationMessage(
            parsed.error,
            "Enter your institutional ID or HTU email and password."
          ),
        },
        { status: 400 }
      );
    }

    const { identifier, password, portal } = parsed.data;
    const normalized = identifier.trim().toLowerCase();

    const [userRow] = await db
      .select({
        id: users.id,
        role: roles.role_name,
        id_number: users.id_number,
        full_name: users.full_name,
        email: users.email,
        year_level: users.year_level,
        department: users.department,
        password_hash: users.password_hash,
        status: users.status,
      })
      .from(users)
      .innerJoin(roles, eq(users.role_id, roles.id))
      .where(
        or(
          eq(sql`LOWER(${users.email})`, normalized),
          eq(sql`LOWER(${users.id_number})`, normalized)
        )
      )
      .limit(1);

    if (!userRow) {
      return NextResponse.json(
        { error: "Invalid ID/email or password." },
        { status: 401 }
      );
    }

    const passwordValid = await bcrypt.compare(password, userRow.password_hash);
    if (!passwordValid) {
      return NextResponse.json(
        { error: "Invalid ID/email or password." },
        { status: 401 }
      );
    }

    if (portal === "admin" && userRow.role !== "CSR Custodian") {
      return NextResponse.json(
        {
          error:
            "This workstation login is restricted to CSR Custodian staff. Use the Student & Faculty portal.",
        },
        { status: 403 }
      );
    }

    if (userRow.status === "Inactive") {
      return NextResponse.json(
        {
          error:
            "Your account is currently pending verification or inactive. Contact the CNHS CSR Custodian.",
        },
        { status: 403 }
      );
    }

    await setSessionCookie({
      userId: userRow.id,
      role: userRow.role,
      idNumber: userRow.id_number,
      fullName: userRow.full_name,
      email: userRow.email,
      yearLevel: userRow.year_level,
    });

    return NextResponse.json({
      user: {
        id: userRow.id,
        role: userRow.role,
        id_number: userRow.id_number,
        full_name: userRow.full_name,
        email: userRow.email,
        year_level: userRow.year_level,
        department: userRow.department,
        status: userRow.status,
      },
      redirectTo: getRoleHomePath(userRow.role),
    });
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      { error: "Unable to sign in right now. Please try again." },
      { status: 500 }
    );
  }
}
