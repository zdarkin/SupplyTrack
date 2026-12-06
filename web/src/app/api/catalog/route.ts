import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/server";
import { getBorrowerCatalog } from "@/lib/reservations";

export async function GET(request: Request) {
  const auth = await requireRole([
    "Nursing Student",
    "Clinical Instructor",
    "CSR Custodian",
  ]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { searchParams } = new URL(request.url);
    const scopeParam = searchParams.get("scope");
    const defaultScope =
      auth.user.role === "Nursing Student" ? "default" : "all";
    const scope =
      scopeParam === "all" || scopeParam === "default"
        ? scopeParam
        : defaultScope;

    const catalog = await getBorrowerCatalog(auth.user, scope);
    return NextResponse.json(catalog);
  } catch (error) {
    console.error("GET /api/catalog error:", error);
    return NextResponse.json(
      { error: "Unable to load apparatus and clinical procedure catalog." },
      { status: 500 }
    );
  }
}
