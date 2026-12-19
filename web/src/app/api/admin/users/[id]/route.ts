import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { and, eq, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { db, passwordResetTokens, roles, users } from "@/db";
import { requireRole } from "@/lib/auth/server";
import { isDuplicateKeyError } from "@/lib/db-errors";

const overrideUserSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").max(160).optional(),
  new_password: z
    .string()
    .min(8, "New password must be at least 8 characters.")
    .max(128)
    .optional(),
  status: z.enum(["Active", "Clearance Freeze", "Inactive"]).optional(),
  year_level: z.coerce.number().int().min(1).max(4).nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) return auth.errorResponse;

  const userId = Number(context.params.id);
  if (!Number.isInteger(userId) || userId <= 0) {
    return NextResponse.json({ error: "Invalid user ID." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = overrideUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Please review the override fields.",
      },
      { status: 400 }
    );
  }

  const input = parsed.data;
  if (userId === auth.user.id && input.status === "Inactive") {
    return NextResponse.json(
      { error: "You cannot deactivate your own currently signed-in account." },
      { status: 400 }
    );
  }

  try {
    const [target] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!target) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    const updateValues: Partial<typeof users.$inferInsert> = {};

    if (input.email !== undefined) {
      const normalizedEmail = input.email.trim().toLowerCase();
      const [conflict] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.email, normalizedEmail), ne(users.id, userId)))
        .limit(1);
      if (conflict) {
        return NextResponse.json(
          { error: "That email address is already registered to another user." },
          { status: 409 }
        );
      }
      updateValues.email = normalizedEmail;
    }

    if (input.status !== undefined) {
      updateValues.status = input.status;
    }

    if (input.year_level !== undefined) {
      updateValues.year_level = input.year_level;
    }

    if (input.new_password) {
      updateValues.password_hash = await bcrypt.hash(input.new_password, 10);
    }

    if (Object.keys(updateValues).length > 0) {
      await db.transaction(async (tx) => {
        await tx.update(users).set(updateValues).where(eq(users.id, userId));

        if (input.new_password) {
          // Invalidate any pending self-service reset tokens
          await tx
            .update(passwordResetTokens)
            .set({ used_at: new Date() })
            .where(
              and(
                eq(passwordResetTokens.user_id, userId),
                isNull(passwordResetTokens.used_at)
              )
            );
        }
      });
    }

    const [updated] = await db
      .select({
        id: users.id,
        role: roles.role_name,
        id_number: users.id_number,
        full_name: users.full_name,
        email: users.email,
        year_level: users.year_level,
        department: users.department,
        status: users.status,
      })
      .from(users)
      .innerJoin(roles, eq(users.role_id, roles.id))
      .where(eq(users.id, userId))
      .limit(1);

    return NextResponse.json({ user: updated });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        { error: "That email address is already in use." },
        { status: 409 }
      );
    }
    console.error("PATCH /api/admin/users/[id] error:", error);
    return NextResponse.json(
      { error: "Unable to update user account." },
      { status: 500 }
    );
  }
}
