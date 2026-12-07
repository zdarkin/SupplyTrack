export type ParsedQrPayload =
  | {
      kind: "reservation";
      reservationId: number;
      idNumber: string;
      signature: string;
    }
  | { kind: "user"; idNumber: string; signature: string }
  | { kind: "invalid_qr"; reason: string; raw: string }
  | { kind: "reservation_code"; reservationId: number }
  | { kind: "manual"; query: string };

const SIGNED_RES_QR_REGEX =
  /^SUPPLYTRACK:RES:(\d+):([A-Za-z0-9._-]+):([0-9a-f]{32})$/i;
const SIGNED_USER_QR_REGEX =
  /^SUPPLYTRACK:USER:([A-Za-z0-9._-]+):([0-9a-f]{32})$/i;

export function buildBorrowerIdentityPayloadBody(idNumber: string): string {
  return `SUPPLYTRACK:USER:${idNumber.trim().toUpperCase()}`;
}

export function buildBorrowerReservationPayloadBody(
  reservationId: number,
  idNumber: string
): string {
  return `SUPPLYTRACK:RES:${reservationId}:${idNumber.trim().toUpperCase()}`;
}

export function parseBorrowerQrPayload(raw: string): ParsedQrPayload {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { kind: "manual", query: "" };
  }

  const resQrMatch = SIGNED_RES_QR_REGEX.exec(trimmed);
  if (resQrMatch) {
    const reservationId = Number(resQrMatch[1]);
    if (Number.isInteger(reservationId) && reservationId > 0) {
      return {
        kind: "reservation",
        reservationId,
        idNumber: resQrMatch[2].toUpperCase(),
        signature: resQrMatch[3].toLowerCase(),
      };
    }
  }

  const userQrMatch = SIGNED_USER_QR_REGEX.exec(trimmed);
  if (userQrMatch) {
    return {
      kind: "user",
      idNumber: userQrMatch[1].toUpperCase(),
      signature: userQrMatch[2].toLowerCase(),
    };
  }

  if (trimmed.toUpperCase().startsWith("SUPPLYTRACK:")) {
    return {
      kind: "invalid_qr",
      reason: "Unsigned or malformed SupplyTrack QR pass.",
      raw: trimmed,
    };
  }

  const resCodeMatch = /^#?RES-(\d+)$/i.exec(trimmed);
  if (resCodeMatch) {
    const reservationId = Number(resCodeMatch[1]);
    if (Number.isInteger(reservationId) && reservationId > 0) {
      return {
        kind: "reservation_code",
        reservationId,
      };
    }
  }

  return { kind: "manual", query: trimmed };
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  if (left.length === 0 || left.length !== right.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

export function verifyOfflineQrToken(
  raw: string,
  cachedUsers: Array<{ id_number: string; qr_token?: string }>,
  cachedReservations: Array<{
    id: number;
    qr_token?: string;
    requester: { id_number: string };
  }>
):
  | { ok: true; parsed: Extract<ParsedQrPayload, { kind: "user" | "reservation" }> }
  | { ok: false; reason: string } {
  const parsed = parseBorrowerQrPayload(raw);
  if (parsed.kind === "invalid_qr") {
    return { ok: false, reason: parsed.reason };
  }
  if (parsed.kind !== "user" && parsed.kind !== "reservation") {
    return {
      ok: false,
      reason: "Not a signed SupplyTrack QR token.",
    };
  }

  if (parsed.kind === "user") {
    const matchedUser = cachedUsers.find(
      (u) => u.id_number.toUpperCase() === parsed.idNumber.toUpperCase()
    );
    if (!matchedUser || !matchedUser.qr_token) {
      return {
        ok: false,
        reason:
          "Borrower QR token could not be verified against offline snapshot.",
      };
    }
    const expected = parseBorrowerQrPayload(matchedUser.qr_token);
    if (
      expected.kind !== "user" ||
      !constantTimeEqualHex(parsed.signature, expected.signature)
    ) {
      return {
        ok: false,
        reason: "Invalid or tampered borrower QR signature.",
      };
    }
    return { ok: true, parsed };
  }

  const matchedRes = cachedReservations.find(
    (r) =>
      r.id === parsed.reservationId &&
      r.requester.id_number.toUpperCase() === parsed.idNumber.toUpperCase()
  );
  if (!matchedRes || !matchedRes.qr_token) {
    return {
      ok: false,
      reason:
        "Reservation QR token could not be verified against offline snapshot.",
    };
  }
  const expectedRes = parseBorrowerQrPayload(matchedRes.qr_token);
  if (
    expectedRes.kind !== "reservation" ||
    !constantTimeEqualHex(parsed.signature, expectedRes.signature)
  ) {
    return {
      ok: false,
      reason: "Invalid or tampered reservation QR signature.",
    };
  }
  return { ok: true, parsed };
}
