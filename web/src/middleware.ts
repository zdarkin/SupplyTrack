import { NextResponse, type NextRequest } from "next/server";
import {
  getRoleHomePath,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/auth/session";

const AUTH_ENTRY_ROUTES = new Set([
  "/login",
  "/signup",
  "/admin/login",
  "/forgot-password",
  "/reset-password",
]);

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  // Protect CSR Admin APIs
  if (pathname.startsWith("/api/admin")) {
    if (!session) {
      return NextResponse.json(
        { error: "Authentication required. Please sign in." },
        { status: 401 }
      );
    }
    if (session.role !== "CSR Custodian") {
      return NextResponse.json(
        { error: "Restricted to CSR Custodian accounts." },
        { status: 403 }
      );
    }
    return NextResponse.next();
  }

  // Redirect already authenticated users away from auth screens
  if (AUTH_ENTRY_ROUTES.has(pathname)) {
    if (session) {
      return NextResponse.redirect(
        new URL(getRoleHomePath(session.role), request.url)
      );
    }
    return NextResponse.next();
  }

  // Protect /admin/* (excluding /admin/login handled above)
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    if (!session) {
      const loginUrl = new URL("/admin/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    if (session.role !== "CSR Custodian") {
      return NextResponse.redirect(
        new URL(getRoleHomePath(session.role), request.url)
      );
    }
    return NextResponse.next();
  }

  // Protect /ci/*
  if (pathname === "/ci" || pathname.startsWith("/ci/")) {
    if (!session) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    if (session.role !== "Clinical Instructor") {
      return NextResponse.redirect(
        new URL(getRoleHomePath(session.role), request.url)
      );
    }
    return NextResponse.next();
  }

  // Protect /student/*
  if (pathname === "/student" || pathname.startsWith("/student/")) {
    if (!session) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    if (session.role !== "Nursing Student") {
      return NextResponse.redirect(
        new URL(getRoleHomePath(session.role), request.url)
      );
    }
    return NextResponse.next();
  }

  // Protect /settings (all 3 authenticated roles)
  if (pathname === "/settings" || pathname.startsWith("/settings/")) {
    if (!session) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/login",
    "/signup",
    "/forgot-password",
    "/reset-password",
    "/settings/:path*",
    "/admin/:path*",
    "/ci/:path*",
    "/student/:path*",
    "/api/admin/:path*",
  ],
};
