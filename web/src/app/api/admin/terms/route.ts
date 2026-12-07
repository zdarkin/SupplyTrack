import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { academicTerms, db } from "@/db";
import { requireRole } from "@/lib/auth/server";
import { isDuplicateKeyError } from "@/lib/db-errors";
import { listTerms, normalizeSqlTime } from "@/lib/terms-procedures";
import {
  academicTermSchema,
  getFirstValidationMessage,
} from "@/lib/validations";

export async function GET() {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const terms = await listTerms();
    return NextResponse.json({ terms });
  } catch (error) {
    console.error("GET /api/admin/terms error:", error);
    return NextResponse.json(
      { error: "Unable to load academic terms." },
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
    const parsed = academicTermSchema.safeParse(body);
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
    const startTime = normalizeSqlTime(input.operating_hours_start);
    const endTime = normalizeSqlTime(input.operating_hours_end);

    const createdTerm = await db.transaction(async (tx) => {
      if (input.is_active) {
        await tx.update(academicTerms).set({ is_active: false });
      }

      const [insertResult] = await tx.insert(academicTerms).values({
        school_year: input.school_year.trim(),
        trimester: input.trimester,
        start_date: input.start_date,
        end_date: input.end_date,
        is_active: input.is_active,
        reservation_intake_open: input.reservation_intake_open,
        operating_hours_start: startTime,
        operating_hours_end: endTime,
      });

      const [row] = await tx
        .select()
        .from(academicTerms)
        .where(eq(academicTerms.id, Number(insertResult.insertId)))
        .limit(1);
      return row;
    });

    return NextResponse.json({ term: createdTerm }, { status: 201 });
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
    console.error("POST /api/admin/terms error:", error);
    return NextResponse.json(
      { error: "Unable to create academic term." },
      { status: 500 }
    );
  }
}
