import { NextResponse } from "next/server";
import { getStockAnalyticsReport } from "@/lib/analytics";
import { requireRole } from "@/lib/auth/server";

export async function GET(request: Request) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { searchParams } = new URL(request.url);
    const daysParam = Number(searchParams.get("days") ?? "60");
    const alphaParam = Number(searchParams.get("alpha") ?? "0.35");

    const report = await getStockAnalyticsReport({
      days: Number.isFinite(daysParam) ? daysParam : 60,
      alpha: Number.isFinite(alphaParam) ? alphaParam : 0.35,
    });

    return NextResponse.json({ report });
  } catch (error) {
    console.error("GET /api/admin/analytics error:", error);
    return NextResponse.json(
      { error: "Unable to load stock analytics right now." },
      { status: 500 }
    );
  }
}
