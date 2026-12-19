import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { borrowingTransactions, db, roles, users } from "@/db";
import { requireRole } from "@/lib/auth/server";
import { isDuplicateKeyError } from "@/lib/db-errors";

const createUserSchema = z.object({
  role: z.enum(["CSR Custodian", "Clinical Instructor", "Nursing Student"]),
  id_number: z
    .string()
    .trim()
    .min(3, "ID number must be at least 3 characters.")
    .max(32),
  full_name: z.string().trim().min(2, "Enter the user's full name.").max(120),
  email: z.string().trim().email("Enter a valid email address.").max(160),
  year_level: z.coerce.number().int().min(1).max(4).nullable().optional(),
  department: z.string().trim().max(100).nullable().optional(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128),
  status: z.enum(["Active", "Clearance Freeze", "Inactive"]).default("Active"),
});

export async function GET(request: Request) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) return auth.errorResponse;

  const url = new URL(request.url);
  const roleFilter = url.searchParams.get("role")?.trim() || "All";
  const search = url.searchParams.get("q")?.trim().toLowerCase() || "";

  try {
    const conditions = [];
    if (
      roleFilter === "CSR Custodian" ||
      roleFilter === "Clinical Instructor" ||
      roleFilter === "Nursing Student"
    ) {
      conditions.push(eq(roles.role_name, roleFilter));
    }

    const rows = await db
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
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(roles.role_name), asc(users.full_name));

    const activeBorrowingRows = await db
      .select({
        borrower_id: borrowingTransactions.borrower_id,
        count: sql<number>`COUNT(*)`,
      })
      .from(borrowingTransactions)
      .where(inArray(borrowingTransactions.status, ["Borrowed", "Overdue"]))
      .groupBy(borrowingTransactions.borrower_id);

    const activeBorrowingsMap = new Map<number, number>();
    for (const row of activeBorrowingRows) {
      if (row.borrower_id) {
        activeBorrowingsMap.set(row.borrower_id, Number(row.count));
      }
    }

    const filtered = rows
      .map((row) => ({
        ...row,
        active_borrowings: activeBorrowingsMap.get(row.id) ?? 0,
      }))
      .filter((row) => {
        if (!search) return true;
        return (
          row.full_name.toLowerCase().includes(search) ||
          row.id_number.toLowerCase().includes(search) ||
          row.email.toLowerCase().includes(search)
        );
      });

    return NextResponse.json({ users: filtered });
  } catch (error) {
    console.error("GET /api/admin/users error:", error);
    return NextResponse.json(
      { error: "Unable to load users." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) return auth.errorResponse;

  const body = await request.json().catch(() => null);
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Please review the account fields.",
      },
      { status: 400 }
    );
  }

  const input = parsed.data;
  if (input.role === "Nursing Student" && !input.year_level) {
    return NextResponse.json(
      { error: "Select a year level (1 to 4) for student accounts." },
      { status: 400 }
    );
  }

  try {
    const [roleRow] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.role_name, input.role))
      .limit(1);

    if (!roleRow) {
      return NextResponse.json(
        { error: "Selected role is not configured." },
        { status: 500 }
      );
    }

    const password_hash = await bcrypt.hash(input.password, 10);
    const defaultDepartment =
      input.role === "CSR Custodian"
        ? "Central Supply Room"
        : input.role === "Clinical Instructor"
          ? "College of Nursing"
          : null;

    const [insertResult] = await db.insert(users).values({
      role_id: roleRow.id,
      id_number: input.id_number.trim(),
      full_name: input.full_name.trim(),
      email: input.email.trim().toLowerCase(),
      year_level: input.role === "Nursing Student" ? input.year_level ?? 1 : null,
      department:
        input.role === "Nursing Student"
          ? null
          : input.department?.trim() || defaultDepartment,
      password_hash,
      status: input.status,
    });

    const [created] = await db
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
      .where(eq(users.id, Number(insertResult.insertId)))
      .limit(1);

    return NextResponse.json(
      { user: { ...created, active_borrowings: 0 } },
      { status: 201 }
    );
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        { error: "An account with this ID number or email already exists." },
        { status: 409 }
      );
    }
    console.error("POST /api/admin/users error:", error);
    return NextResponse.json(
      { error: "Unable to create user account." },
      { status: 500 }
    );
  }
}
