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

function isDesktopLocalApiRoute(pathname: string, method: string): boolean {
  if (
    pathname === "/api/auth/login" ||
    pathname === "/api/auth/logout" ||
    pathname === "/api/auth/clear-session" ||
    pathname === "/api/auth/me" ||
    pathname === "/api/admin/borrowers/lookup" ||
    pathname === "/api/admin/borrowings" ||
    pathname === "/api/admin/sync" ||
    pathname === "/api/admin/offline/snapshot" ||
    pathname.startsWith("/api/desktop/")
  ) {
    return true;
  }
  if (pathname === "/api/reservations" && method === "GET") {
    return true;
  }
  if (/^\/api\/admin\/borrowings\/-?\d+\/return$/.test(pathname)) {
    return true;
  }
  return false;
}

function isDesktopBlockedApiRoute(pathname: string, method: string): boolean {
  if (
    pathname === "/api/auth/signup" ||
    pathname === "/api/borrowings/my" ||
    pathname === "/api/catalog" ||
    pathname === "/api/push" ||
    pathname.startsWith("/api/push/") ||
    pathname === "/api/cron" ||
    pathname.startsWith("/api/cron/")
  ) {
    return true;
  }
  if (pathname === "/api/reservations" && method === "POST") {
    return true;
  }
  if (/^\/api\/reservations\/\d+\/(ci-review|appeal)$/.test(pathname)) {
    return true;
  }
  return false;
}

function isDesktopBlockedPageRoute(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname === "/signup" ||
    pathname === "/student" ||
    pathname.startsWith("/student/") ||
    pathname === "/ci" ||
    pathname.startsWith("/ci/")
  );
}

async function proxyDesktopApiRequest(
  request: NextRequest
): Promise<NextResponse> {
  const bridgeUrl = process.env.SUPPLYTRACK_BRIDGE_URL?.trim();
  const bridgeToken = process.env.SUPPLYTRACK_BRIDGE_TOKEN?.trim();
  if (!bridgeUrl || !bridgeToken) {
    return NextResponse.json(
      {
        error: "This feature requires an internet connection.",
        offline: true,
      },
      { status: 503 }
    );
  }

  const target = `${bridgeUrl.replace(/\/+$/, "")}/proxy${request.nextUrl.pathname}${request.nextUrl.search}`;
  const forwardHeaders = new Headers();
  forwardHeaders.set("Authorization", `Bearer ${bridgeToken}`);
  const contentType = request.headers.get("content-type");
  if (contentType) forwardHeaders.set("Content-Type", contentType);
  const accept = request.headers.get("accept");
  if (accept) forwardHeaders.set("Accept", accept);

  try {
    const hasBody = request.method !== "GET" && request.method !== "HEAD";
    const bodyBuffer = hasBody ? await request.arrayBuffer() : undefined;

    const upstream = await fetch(target, {
      method: request.method,
      headers: forwardHeaders,
      body: bodyBuffer,
      cache: "no-store",
    });

    const responseHeaders = new Headers();
    const resContentType = upstream.headers.get("content-type");
    if (resContentType) responseHeaders.set("Content-Type", resContentType);
    const contentDisposition = upstream.headers.get("content-disposition");
    if (contentDisposition) {
      responseHeaders.set("Content-Disposition", contentDisposition);
    }

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return NextResponse.json(
      {
        error: "You are offline. Connect to the internet to use this feature.",
        offline: true,
      },
      { status: 503 }
    );
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isDesktop = process.env.SUPPLYTRACK_DESKTOP === "1";

  // Internal desktop bridge routes validate their own Bearer token
  if (isDesktop && pathname.startsWith("/api/desktop/")) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  // Desktop root and non-custodian portals always redirect to CSR workstation
  if (isDesktop && (pathname === "/" || isDesktopBlockedPageRoute(pathname))) {
    return NextResponse.redirect(
      new URL(
        session?.role === "CSR Custodian" ? "/admin" : "/admin/login",
        request.url
      )
    );
  }

  // Block Student/CI-only APIs in Electron desktop mode
  if (isDesktop && isDesktopBlockedApiRoute(pathname, request.method)) {
    return NextResponse.json(
      {
        error:
          "This desktop application is restricted to CSR Custodian use only.",
      },
      { status: 403 }
    );
  }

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
    if (isDesktop && !isDesktopLocalApiRoute(pathname, request.method)) {
      return proxyDesktopApiRequest(request);
    }
    return NextResponse.next();
  }

  // Proxy other non-local API routes in Electron desktop mode (e.g., /api/reservations/[id]/csr-review, /api/notifications, /api/account/settings)
  if (
    isDesktop &&
    pathname.startsWith("/api/") &&
    !isDesktopLocalApiRoute(pathname, request.method)
  ) {
    return proxyDesktopApiRequest(request);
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
      const loginUrl = new URL(isDesktop ? "/admin/login" : "/login", request.url);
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
    "/api/:path*",
  ],
};
