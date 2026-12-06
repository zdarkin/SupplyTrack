import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, roles, users } from "@/db";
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
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export function clearSessionCookie(): void {
  cookies().set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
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
        { error: "Authentication required. Please sign in." },
        { status: 401 }
      ),
    };
  }

  if (!allowedRoles.includes(user.role)) {
    return {
      errorResponse: NextResponse.json(
        { error: "You do not have permission to access this resource." },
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
    redirect(loginPath);
  }

  if (!allowedRoles.includes(user.role)) {
    redirect(getRoleHomePath(user.role));
  }

  return user;
}
