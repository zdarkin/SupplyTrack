import { NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db, roles, users } from "@/db";
import { getAuthenticatedUser, setSessionCookie } from "@/lib/auth/server";
import { isDuplicateKeyError } from "@/lib/db-errors";

const updateSettingsSchema = z.object({
  full_name: z.string().trim().min(2, "Enter your full name.").max(120).optional(),
  id_number: z
    .string()
    .trim()
    .min(3, "ID number must be at least 3 characters.")
    .max(32)
    .optional(),
  email: z.string().trim().email("Enter a valid email address.").max(160).optional(),
  year_level: z.coerce.number().int().min(1).max(4).nullable().optional(),
  department: z.string().trim().max(100).nullable().optional(),
  push_notifications_enabled: z.boolean().optional(),
  email_notifications_enabled: z.boolean().optional(),
  theme_preference: z.enum(["classic", "dark", "modern"]).optional(),
});

function getRolePermissionsSummary(role: string): string {
  switch (role) {
    case "CSR Custodian":
      return "Counter checkout & returns, final request approval, inventory, analytics, terms & procedures, and user management.";
    case "Clinical Instructor":
      return "Class equipment reservations, student request review, and personal identity QR checkout.";
    default:
      return "Catalog browsing, equipment reservations, decline appeals, and personal identity QR checkout.";
  }
}

export async function GET() {
  const authUser = await getAuthenticatedUser();
  if (!authUser) {
    return NextResponse.json(
      { error: "Session expired. Sign in again." },
      { status: 401 }
    );
  }

  const [row] = await db
    .select({
      id: users.id,
      role: roles.role_name,
      id_number: users.id_number,
      full_name: users.full_name,
      email: users.email,
      year_level: users.year_level,
      department: users.department,
      status: users.status,
      theme_preference: users.theme_preference,
      push_notifications_enabled: users.push_notifications_enabled,
      email_notifications_enabled: users.email_notifications_enabled,
    })
    .from(users)
    .innerJoin(roles, eq(users.role_id, roles.id))
    .where(eq(users.id, authUser.id))
    .limit(1);

  if (!row) {
    return NextResponse.json({ error: "Account not found." }, { status: 404 });
  }

  return NextResponse.json({
    profile: {
      ...row,
      permissions_summary: getRolePermissionsSummary(row.role),
    },
  });
}

export async function PATCH(request: Request) {
  const authUser = await getAuthenticatedUser();
  if (!authUser) {
    return NextResponse.json(
      { error: "Session expired. Sign in again." },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = updateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message;
    return NextResponse.json(
      { error: firstIssue ?? "Please check your profile fields." },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const normalizedEmail = data.email?.trim().toLowerCase();
  const normalizedId = data.id_number?.trim();

  try {
    if (normalizedEmail) {
      const [conflict] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.email, normalizedEmail), ne(users.id, authUser.id)))
        .limit(1);
      if (conflict) {
        return NextResponse.json(
          { error: "That email address is already registered to another account." },
          { status: 409 }
        );
      }
    }

    if (normalizedId) {
      const [conflict] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id_number, normalizedId), ne(users.id, authUser.id)))
        .limit(1);
      if (conflict) {
        return NextResponse.json(
          { error: "That ID number is already registered to another account." },
          { status: 409 }
        );
      }
    }

    const updateValues: Partial<typeof users.$inferInsert> = {};

    if (data.full_name !== undefined) {
      updateValues.full_name = data.full_name.trim();
    }
    if (normalizedId !== undefined) {
      updateValues.id_number = normalizedId;
    }
    if (normalizedEmail !== undefined) {
      updateValues.email = normalizedEmail;
    }
    if (authUser.role === "Nursing Student" && data.year_level !== undefined) {
      updateValues.year_level = data.year_level;
    }
    if (authUser.role !== "Nursing Student" && data.department !== undefined) {
      updateValues.department = data.department?.trim() || null;
    }
    if (data.push_notifications_enabled !== undefined) {
      updateValues.push_notifications_enabled = data.push_notifications_enabled;
    }
    if (data.email_notifications_enabled !== undefined) {
      updateValues.email_notifications_enabled = data.email_notifications_enabled;
    }
    if (data.theme_preference !== undefined) {
      updateValues.theme_preference = data.theme_preference;
    }

    if (Object.keys(updateValues).length > 0) {
      await db
        .update(users)
        .set(updateValues)
        .where(eq(users.id, authUser.id));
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
        theme_preference: users.theme_preference,
        push_notifications_enabled: users.push_notifications_enabled,
        email_notifications_enabled: users.email_notifications_enabled,
      })
      .from(users)
      .innerJoin(roles, eq(users.role_id, roles.id))
      .where(eq(users.id, authUser.id))
      .limit(1);

    if (!updated) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    // Sync active session cookie immediately
    await setSessionCookie({
      userId: updated.id,
      role: updated.role,
      idNumber: updated.id_number,
      fullName: updated.full_name,
      email: updated.email,
      yearLevel: updated.year_level,
    });

    return NextResponse.json({
      profile: {
        ...updated,
        permissions_summary: getRolePermissionsSummary(updated.role),
      },
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        { error: "That email or ID number is already in use." },
        { status: 409 }
      );
    }
    console.error("PATCH /api/account/settings error:", error);
    return NextResponse.json(
      { error: "Unable to save settings right now." },
      { status: 500 }
    );
  }
}
