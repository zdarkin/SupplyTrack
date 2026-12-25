import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, roles, users } from "@/db";
import { isDesktopMode } from "@/lib/desktop-mode";
import { getCachedCustodianProfile } from "@/lib/desktop-sqlite";
import {
  getRoleHomePath,
  RoleName,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  SessionPayload,
  signSessionToken,
  verifySessionToken,
} from "./session";

export interface AuthenticatedUser {
  id: number;
  role: RoleName;
  id_number: string;
  full_name: string;
  email: string;
  year_level: number | null;
  department: string | null;
  status: "Active" | "Clearance Freeze" | "Inactive";
}

export async function setSessionCookie(
  payload: Omit<SessionPayload, "exp">
): Promise<void> {
  const token = await signSessionToken(payload);
  cookies().set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && !isDesktopMode(),
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export function clearSessionCookie(): void {
  cookies().set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && !isDesktopMode(),
    path: "/",
    maxAge: 0,
  });
}

export async function getSession(): Promise<SessionPayload | null> {
  const token = cookies().get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  const session = await getSession();
  if (!session) {
    return null;
  }

  if (isDesktopMode()) {
    if (session.role !== "CSR Custodian") {
      return null;
    }
    const cached = getCachedCustodianProfile();
    if (
      cached &&
      cached.id === session.userId &&
      cached.role === "CSR Custodian"
    ) {
      return cached.status === "Inactive" ? null : cached;
    }
    return {
      id: session.userId,
      role: session.role,
      id_number: session.idNumber,
      full_name: session.fullName,
      email: session.email,
      year_level: session.yearLevel,
      department: "College of Nursing and Health Sciences",
      status: "Active",
    };
  }

  const [row] = await db
    .select({
      id: users.id,
      role: roles.role_name,
      id_number: users.id_number,
      full_name: users.full_name,
      email: users.email,
      year_level: users.year_level,
      department: users.department,
      status: users.status,
    })
    .from(users)
    .innerJoin(roles, eq(users.role_id, roles.id))
    .where(eq(users.id, session.userId))
    .limit(1);

  if (!row || row.status === "Inactive") {
    return null;
  }

  return row;
}

export async function requireRole(
  allowedRoles: RoleName[]
): Promise<
  | { user: AuthenticatedUser; errorResponse?: never }
  | { user?: never; errorResponse: NextResponse }
> {
  const user = await getAuthenticatedUser();
  if (!user) {
    return {
      errorResponse: NextResponse.json(
        { error: "Session expired. Sign in again." },
        { status: 401 }
      ),
    };
  }

  if (!allowedRoles.includes(user.role)) {
    return {
      errorResponse: NextResponse.json(
        { error: "You do not have permission to perform this action." },
        { status: 403 }
      ),
    };
  }

  return { user };
}

export async function requirePageRole(
  allowedRoles: RoleName[]
): Promise<AuthenticatedUser> {
  const user = await getAuthenticatedUser();
  if (!user) {
    const loginPath = allowedRoles.includes("CSR Custodian")
      ? "/admin/login"
      : "/login";
    const hasStaleCookie = Boolean(cookies().get(SESSION_COOKIE_NAME)?.value);
    if (hasStaleCookie) {
      redirect(`/api/auth/clear-session?next=${encodeURIComponent(loginPath)}`);
    }
    redirect(loginPath);
  }

  if (!allowedRoles.includes(user.role)) {
    redirect(getRoleHomePath(user.role));
  }

  return user;
}
