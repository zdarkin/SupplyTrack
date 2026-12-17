export type QrCyclePhase = "identity" | "return";

export type ParsedQrPayload =
  | {
      kind: "user";
      idNumber: string;
      cycleNonce: string;
      phase: QrCyclePhase;
      signature: string;
    }
  | { kind: "invalid_qr"; reason: string; raw: string }
  | { kind: "reservation_code"; reservationId: number }
  | { kind: "manual"; query: string };

const SIGNED_USER_QR_REGEX =
  /^SUPPLYTRACK:USER:([A-Za-z0-9._-]+):(I\d+|R\d+\.[0-9]+(?:\.[0-9]+)*):([0-9a-f]{32})$/i;
const LEGACY_STATIC_USER_QR_REGEX =
  /^SUPPLYTRACK:USER:([A-Za-z0-9._-]+):([0-9a-f]{32})$/i;

export function computeBorrowerQrCycleState(
  txs: Array<{ id: number; status: string }>
): {
  cycleNonce: string;
  phase: QrCyclePhase;
  activeBorrowingIds: number[];
} {
  const totalCount = txs.length;
  const activeIds = txs
    .filter((t) => t.status === "Borrowed" || t.status === "Overdue")
    .map((t) => t.id)
    .sort((a, b) => a - b);

  if (activeIds.length > 0) {
    return {
      cycleNonce: `R${totalCount}.${activeIds.join(".")}`,
      phase: "return",
      activeBorrowingIds: activeIds,
    };
  }

  return {
    cycleNonce: `I${totalCount}`,
    phase: "identity",
    activeBorrowingIds: [],
  };
}

export function buildBorrowerIdentityPayloadBody(
  idNumber: string,
  cycleNonce = "I0"
): string {
  const cleanId = idNumber.trim().toUpperCase();
  const cleanNonce = cycleNonce.trim().toUpperCase();
  return `SUPPLYTRACK:USER:${cleanId}:${cleanNonce}`;
}

export function parseBorrowerQrPayload(raw: string): ParsedQrPayload {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { kind: "manual", query: "" };
  }

  const userQrMatch = SIGNED_USER_QR_REGEX.exec(trimmed);
  if (userQrMatch) {
    const cycleNonce = userQrMatch[2].toUpperCase();
    const phase: QrCyclePhase = cycleNonce.startsWith("R")
      ? "return"
      : "identity";
    return {
      kind: "user",
      idNumber: userQrMatch[1].toUpperCase(),
      cycleNonce,
      phase,
      signature: userQrMatch[3].toLowerCase(),
    };
  }

  if (trimmed.toUpperCase().startsWith("SUPPLYTRACK:RES:")) {
    return {
      kind: "invalid_qr",
      reason:
        "Separate reservation QR passes are no longer used. Ask the borrower to present their Personal Identity QR.",
      raw: trimmed,
    };
  }

  if (LEGACY_STATIC_USER_QR_REGEX.test(trimmed)) {
    return {
      kind: "invalid_qr",
      reason:
        "This Personal Identity QR is outdated and has reset. Ask the borrower to refresh their My QR screen.",
      raw: trimmed,
    };
  }

  if (trimmed.toUpperCase().startsWith("SUPPLYTRACK:")) {
    return {
      kind: "invalid_qr",
      reason: "Unsigned or malformed SupplyTrack Personal Identity QR.",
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
  cachedUsers: Array<{
    id_number: string;
    qr_token?: string;
    qr_consumed_offline?: boolean;
  }>
):
  | { ok: true; parsed: Extract<ParsedQrPayload, { kind: "user" }> }
  | { ok: false; reason: string } {
  const parsed = parseBorrowerQrPayload(raw);
  if (parsed.kind === "invalid_qr") {
    return { ok: false, reason: parsed.reason };
  }
  if (parsed.kind !== "user") {
    return {
      ok: false,
      reason: "Not a signed SupplyTrack Personal Identity QR.",
    };
  }

  const matchedUser = cachedUsers.find(
    (u) => u.id_number.toUpperCase() === parsed.idNumber.toUpperCase()
  );
  if (!matchedUser || !matchedUser.qr_token) {
    return {
      ok: false,
      reason:
        "Personal Identity QR could not be verified against the offline snapshot.",
    };
  }

  if (matchedUser.qr_consumed_offline) {
    return {
      ok: false,
      reason:
        "This Personal Identity QR was already scanned in offline mode and cannot be double-scanned before sync.",
    };
  }

  const expected = parseBorrowerQrPayload(matchedUser.qr_token);
  if (expected.kind !== "user") {
    return {
      ok: false,
      reason: "Saved offline QR snapshot is outdated. Reconnect to refresh.",
    };
  }

  if (expected.cycleNonce.toUpperCase() !== parsed.cycleNonce.toUpperCase()) {
    return {
      ok: false,
      reason:
        "This Personal Identity QR has already been used and reset. Ask the borrower to display their updated Personal Identity QR.",
    };
  }

  if (!constantTimeEqualHex(parsed.signature, expected.signature)) {
    return {
      ok: false,
      reason: "Invalid or tampered Personal Identity QR signature.",
    };
  }

  return { ok: true, parsed };
}
