import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/auth/server";

const ALLOWED_LOGIN_TARGETS = new Set(["/login", "/admin/login"]);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const requestedNext = searchParams.get("next") ?? "/login";
  const safeNext = ALLOWED_LOGIN_TARGETS.has(requestedNext)
    ? requestedNext
    : "/login";

  clearSessionCookie();
  return NextResponse.redirect(new URL(safeNext, request.url));
}
