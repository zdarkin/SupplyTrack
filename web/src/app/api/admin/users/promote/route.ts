import { NextResponse } from "next/server";
import { eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { borrowingTransactions, db, roles, users } from "@/db";
import { requireRole } from "@/lib/auth/server";
import { computePromotionPlan } from "@/lib/year-promotion";

const promoteSchema = z.object({
  dryRun: z.boolean().default(false),
  graduateLevel4: z.boolean().default(false),
});

export async function POST(request: Request) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) return auth.errorResponse;

  const body = await request.json().catch(() => ({}));
  const parsed = promoteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid promotion parameters." },
      { status: 400 }
    );
  }

  const { dryRun, graduateLevel4 } = parsed.data;

  try {
    const studentRows = await db
      .select({
        id: users.id,
        year_level: users.year_level,
        status: users.status,
      })
      .from(users)
      .innerJoin(roles, eq(users.role_id, roles.id))
      .where(eq(roles.role_name, "Nursing Student"));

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

    const plan = computePromotionPlan(
      studentRows.map((s) => ({
        id: s.id,
        year_level: s.year_level,
        status: s.status,
        activeBorrowingCount: activeBorrowingsMap.get(s.id) ?? 0,
      })),
      { graduateLevel4 }
    );

    if (!dryRun) {
      await db.transaction(async (tx) => {
        // Update descending so nobody gets promoted twice
        if (plan.toGraduateInactive.length > 0) {
          await tx
            .update(users)
            .set({ status: "Inactive" })
            .where(inArray(users.id, plan.toGraduateInactive));
        }
        if (plan.toLevel4.length > 0) {
          await tx
            .update(users)
            .set({ year_level: 4 })
            .where(inArray(users.id, plan.toLevel4));
        }
        if (plan.toLevel3.length > 0) {
          await tx
            .update(users)
            .set({ year_level: 3 })
            .where(inArray(users.id, plan.toLevel3));
        }
        if (plan.toLevel2.length > 0) {
          await tx
            .update(users)
            .set({ year_level: 2 })
            .where(inArray(users.id, plan.toLevel2));
        }
      });
    }

    return NextResponse.json({
      dryRun,
      promotedLevel1To2: plan.toLevel2.length,
      promotedLevel2To3: plan.toLevel3.length,
      promotedLevel3To4: plan.toLevel4.length,
      graduatedLevel4: plan.toGraduateInactive.length,
      skippedInactive: plan.skippedInactive,
      skippedLevel4Kept: plan.skippedLevel4Kept,
      skippedLevel4WithHoldOrBorrowing: plan.skippedLevel4WithHoldOrBorrowing,
      totalAffected:
        plan.toLevel2.length +
        plan.toLevel3.length +
        plan.toLevel4.length +
        plan.toGraduateInactive.length,
    });
  } catch (error) {
    console.error("POST /api/admin/users/promote error:", error);
    return NextResponse.json(
      { error: "Unable to run batch year-level promotion." },
      { status: 500 }
    );
  }
}
