import bcrypt from "bcryptjs";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db, passwordResetTokens, users } from "@/db";
import {
  generateRawResetToken,
  hashResetToken,
  isResetTokenUsable,
  RESET_TOKEN_TTL_MINUTES,
} from "@/lib/password-reset-utils";

export {
  generateRawResetToken,
  hashResetToken,
  isResetTokenUsable,
  RESET_TOKEN_TTL_MINUTES,
};

export async function createPasswordResetToken(
  userId: number,
  ttlMinutes = RESET_TOKEN_TTL_MINUTES
): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = generateRawResetToken();
  const tokenHash = hashResetToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000);

  await db.transaction(async (tx) => {
    // Invalidate any previous unused tokens for this user
    await tx
      .update(passwordResetTokens)
      .set({ used_at: now })
      .where(
        and(
          eq(passwordResetTokens.user_id, userId),
          isNull(passwordResetTokens.used_at)
        )
      );

    await tx.insert(passwordResetTokens).values({
      user_id: userId,
      token_hash: tokenHash,
      expires_at: expiresAt,
    });
  });

  return { rawToken, expiresAt };
}

export async function consumePasswordResetToken(
  rawToken: string,
  newPassword: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const tokenHash = hashResetToken(rawToken.trim());
  const now = new Date();

  const passwordHash = await bcrypt.hash(newPassword, 10);

  return db.transaction(async (tx) => {
    const [tokenRow] = await tx
      .select({
        id: passwordResetTokens.id,
        user_id: passwordResetTokens.user_id,
        expires_at: passwordResetTokens.expires_at,
        used_at: passwordResetTokens.used_at,
      })
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.token_hash, tokenHash))
      .limit(1);

    if (!tokenRow || !isResetTokenUsable(tokenRow, now)) {
      return {
        ok: false as const,
        error: "This reset link is invalid or has expired. Please request a new one.",
      };
    }

    // Double-check unexpired & unused inside the atomic UPDATE
    const [updateResult] = await tx
      .update(passwordResetTokens)
      .set({ used_at: now })
      .where(
        and(
          eq(passwordResetTokens.id, tokenRow.id),
          isNull(passwordResetTokens.used_at),
          gt(passwordResetTokens.expires_at, now)
        )
      );

    const affectedRows =
      (updateResult as unknown as { affectedRows?: number })?.affectedRows ?? 0;
    if (affectedRows !== 1) {
      return {
        ok: false as const,
        error: "This reset link has already been used.",
      };
    }

    await tx
      .update(users)
      .set({ password_hash: passwordHash })
      .where(eq(users.id, tokenRow.user_id));

    return { ok: true as const };
  });
}
