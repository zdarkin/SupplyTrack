import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { borrowingTransactions, db } from "@/db";
import { syncOverdueBorrowings } from "@/lib/borrowings";
import { verifyCronAuthorization } from "@/lib/cron-auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authError = verifyCronAuthorization(request);
  if (authError) {
    return authError;
  }

  try {
    await syncOverdueBorrowings();
    const [overdueRow] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(borrowingTransactions)
      .where(eq(borrowingTransactions.status, "Overdue"));

    return NextResponse.json({
      ok: true,
      active_overdue_count: Number(overdueRow?.count ?? 0),
      ran_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error("GET /api/cron/overdue-alerts error:", error);
    return NextResponse.json(
      { error: "Failed to run overdue alerts cron job." },
      { status: 500 }
    );
  }
}
