import { createHmac, timingSafeEqual } from "node:crypto";
import {
  buildBorrowerIdentityPayloadBody,
  buildBorrowerReservationPayloadBody,
  parseBorrowerQrPayload,
  type ParsedQrPayload,
} from "@/lib/qr-protocol";

const DEV_FALLBACK_QR_SECRET =
  "supplytrack-dev-only-session-secret-change-in-prod";

function getQrHmacSecret(): string {
  const qrSecret = process.env.QR_HMAC_SECRET;
  if (qrSecret && qrSecret.length >= 16) {
    return qrSecret;
  }

  const sessionSecret = process.env.SESSION_SECRET;
  if (sessionSecret && sessionSecret.length >= 16) {
    return sessionSecret;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "QR_HMAC_SECRET or SESSION_SECRET must be set (>= 16 chars) in production."
    );
  }

  return DEV_FALLBACK_QR_SECRET;
}

function computeQrHmacHex(payloadBody: string): string {
  return createHmac("sha256", getQrHmacSecret())
    .update(payloadBody, "utf8")
    .digest("hex")
    .slice(0, 32);
}

export function signBorrowerIdentityQrToken(idNumber: string): string {
  const body = buildBorrowerIdentityPayloadBody(idNumber);
  return `${body}:${computeQrHmacHex(body)}`;
}

export function signBorrowerReservationQrToken(
  reservationId: number,
  idNumber: string
): string {
  const body = buildBorrowerReservationPayloadBody(reservationId, idNumber);
  return `${body}:${computeQrHmacHex(body)}`;
}

export function verifySignedQrTokenServer(raw: string):
  | {
      valid: true;
      parsed: Extract<ParsedQrPayload, { kind: "user" | "reservation" }>;
    }
  | { valid: false; reason: string } {
  const parsed = parseBorrowerQrPayload(raw);
  if (parsed.kind === "invalid_qr") {
    return { valid: false, reason: parsed.reason };
  }
  if (parsed.kind !== "user" && parsed.kind !== "reservation") {
    return { valid: false, reason: "Not a signed SupplyTrack QR token." };
  }

  const body =
    parsed.kind === "user"
      ? buildBorrowerIdentityPayloadBody(parsed.idNumber)
      : buildBorrowerReservationPayloadBody(
          parsed.reservationId,
          parsed.idNumber
        );

  const expectedHex = computeQrHmacHex(body);
  const actualBuf = Buffer.from(parsed.signature.toLowerCase(), "utf8");
  const expectedBuf = Buffer.from(expectedHex.toLowerCase(), "utf8");

  if (
    actualBuf.length !== expectedBuf.length ||
    !timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return {
      valid: false,
      reason: "Invalid or tampered SupplyTrack QR signature.",
    };
  }

  return { valid: true, parsed };
}
