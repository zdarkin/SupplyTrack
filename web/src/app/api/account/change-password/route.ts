import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, users } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth/server";

const changePasswordSchema = z
  .object({
    current_password: z
      .string()
      .min(1, "Enter your current password.")
      .max(128),
    new_password: z
      .string()
      .min(8, "New password must be at least 8 characters.")
      .max(128),
    confirm_password: z.string().min(8).max(128),
  })
  .refine((data) => data.new_password === data.confirm_password, {
    message: "New passwords do not match.",
    path: ["confirm_password"],
  })
  .refine((data) => data.new_password !== data.current_password, {
    message: "New password must be different from your current password.",
    path: ["new_password"],
  });

export async function POST(request: Request) {
  const authUser = await getAuthenticatedUser();
  if (!authUser) {
    return NextResponse.json(
      { error: "Session expired. Sign in again." },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Check your password fields.",
      },
      { status: 400 }
    );
  }

  try {
    const [userRow] = await db
      .select({ id: users.id, password_hash: users.password_hash })
      .from(users)
      .where(eq(users.id, authUser.id))
      .limit(1);

    if (!userRow) {
      return NextResponse.json(
        { error: "Account not found." },
        { status: 404 }
      );
    }

    const matches = await bcrypt.compare(
      parsed.data.current_password,
      userRow.password_hash
    );
    if (!matches) {
      return NextResponse.json(
        { error: "Your current password is incorrect." },
        { status: 400 }
      );
    }

    const nextHash = await bcrypt.hash(parsed.data.new_password, 10);
    await db
      .update(users)
      .set({ password_hash: nextHash })
      .where(eq(users.id, authUser.id));

    return NextResponse.json({
      ok: true,
      message: "Your password has been changed.",
    });
  } catch (error) {
    console.error("POST /api/account/change-password error:", error);
    return NextResponse.json(
      { error: "Unable to change password right now." },
      { status: 500 }
    );
  }
}
