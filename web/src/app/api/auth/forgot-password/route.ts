import { NextResponse } from "next/server";
import { and, eq, ne, or } from "drizzle-orm";
import { z } from "zod";
import { db, users } from "@/db";
import { sendEmailNotification } from "@/lib/notifications";
import {
  createPasswordResetToken,
  RESET_TOKEN_TTL_MINUTES,
} from "@/lib/password-reset";

const forgotPasswordSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, "Enter your registered email or ID number.")
    .max(160),
});

function getAppOrigin(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  const proto = request.headers.get("x-forwarded-proto") ?? "http";
  const host =
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host") ??
    "localhost:3000";
  return `${proto}://${host}`;
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = forgotPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter your registered email address or ID number." },
      { status: 400 }
    );
  }

  const identifier = parsed.data.identifier;
  const normalizedEmail = identifier.toLowerCase();

  try {
    const [userRow] = await db
      .select({
        id: users.id,
        full_name: users.full_name,
        email: users.email,
        status: users.status,
      })
      .from(users)
      .where(
        and(
          or(
            eq(users.email, normalizedEmail),
            eq(users.id_number, identifier)
          ),
          ne(users.status, "Inactive")
        )
      )
      .limit(1);

    if (userRow) {
      const { rawToken } = await createPasswordResetToken(userRow.id);
      const resetUrl = `${getAppOrigin(request)}/reset-password?token=${encodeURIComponent(
        rawToken
      )}`;

      await sendEmailNotification({
        to: userRow.email,
        recipientName: userRow.full_name,
        subject: "SupplyTrack Password Reset",
        notificationType: "PASSWORD_RESET",
        body: `We received a request to reset your SupplyTrack password. Open the link below within ${RESET_TOKEN_TTL_MINUTES} minutes to set a new password (this link can only be used once):\n\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email. If you lost access to your email, ask a CSR Custodian to reset your password from Users.`,
      });
    }

    return NextResponse.json({
      ok: true,
      message:
        "If an active account matches that email or ID, a password reset link has been sent. The link expires in 30 minutes.",
    });
  } catch (error) {
    console.error("POST /api/auth/forgot-password error:", error);
    return NextResponse.json(
      { error: "Unable to process your reset request right now." },
      { status: 500 }
    );
  }
}
