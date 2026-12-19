import crypto from "crypto";

export const RESET_TOKEN_TTL_MINUTES = 30;

export function generateRawResetToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashResetToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function isResetTokenUsable(
  token: { expires_at: Date; used_at: Date | null },
  now: Date = new Date()
): boolean {
  if (token.used_at !== null) return false;
  return token.expires_at.getTime() > now.getTime();
}
