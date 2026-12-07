import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, walkInBorrowers } from "@/db";
import { requireRole } from "@/lib/auth/server";
import { listWalkInBorrowers } from "@/lib/borrowings";
import { isDuplicateKeyError } from "@/lib/db-errors";
import {
  getFirstValidationMessage,
  walkInBorrowerSchema,
} from "@/lib/validations";

export async function GET(request: Request) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") ?? undefined;
    const walkIns = await listWalkInBorrowers(q);
    return NextResponse.json({ walkIns });
  } catch (error) {
    console.error("GET /api/admin/walk-ins error:", error);
    return NextResponse.json(
      { error: "Unable to load walk-in borrower registry." },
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
    const parsed = walkInBorrowerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: getFirstValidationMessage(
            parsed.error,
            "Please review the Walk-in Borrower details."
          ),
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const [insertRes] = await db.insert(walkInBorrowers).values({
      id_number: input.id_number.trim().toUpperCase(),
      full_name: input.full_name.trim(),
      borrower_type: input.borrower_type,
      department: input.department.trim(),
      contact_number: input.contact_number.trim(),
      status: input.status,
    });

    const createdId = Number(insertRes.insertId);
    const [created] = await db
      .select()
      .from(walkInBorrowers)
      .where(eq(walkInBorrowers.id, createdId))
      .limit(1);

    return NextResponse.json(
      {
        walkIn: created
          ? { ...created, active_borrowing_count: 0 }
          : null,
      },
      { status: 201 }
    );
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        {
          error:
            "A walk-in borrower with this ID number is already registered. Select them from the existing registry.",
        },
        { status: 409 }
      );
    }
    console.error("POST /api/admin/walk-ins error:", error);
    return NextResponse.json(
      { error: "Unable to register walk-in borrower." },
      { status: 500 }
    );
  }
}
