import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, users } from "@/db";
import { requireRole } from "@/lib/auth/server";
import { listHydratedBorrowings } from "@/lib/borrowings";
import { signBorrowerIdentityQrToken } from "@/lib/qr-hmac";
import { computeBorrowerQrCycleState } from "@/lib/qr-protocol";

export async function GET() {
  const auth = await requireRole(["Nursing Student", "Clinical Instructor"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const borrowings = await listHydratedBorrowings({
      borrowerUserId: auth.user.id,
    });

    const [freshUser] = await db
      .select({ status: users.status })
      .from(users)
      .where(eq(users.id, auth.user.id))
      .limit(1);

    const cycle = computeBorrowerQrCycleState(borrowings);
    const identityQrToken = signBorrowerIdentityQrToken(
      auth.user.id_number,
      cycle.cycleNonce
    );

    return NextResponse.json({
      borrowings,
      userStatus: freshUser?.status ?? auth.user.status,
      identityQrToken,
      qrPhase: cycle.phase,
    });
  } catch (error) {
    console.error("GET /api/borrowings/my error:", error);
    return NextResponse.json(
      { error: "Unable to load active borrowings." },
      { status: 500 }
    );
  }
}
