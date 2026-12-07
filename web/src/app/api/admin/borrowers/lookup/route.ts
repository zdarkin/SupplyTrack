import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/server";
import { lookupBorrowerForCounter } from "@/lib/borrowings";

export async function GET(request: Request) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") ?? "";
    const result = await lookupBorrowerForCounter(q);
    return NextResponse.json(result);
  } catch (error) {
    console.error("GET /api/admin/borrowers/lookup error:", error);
    return NextResponse.json(
      { error: "Unable to search borrowers right now." },
      { status: 500 }
    );
  }
}
