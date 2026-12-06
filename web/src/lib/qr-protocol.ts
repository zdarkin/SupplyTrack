export type ParsedQrPayload =
  | { kind: "reservation"; reservationId: number; idNumber: string }
  | { kind: "user"; idNumber: string }
  | { kind: "reservation_code"; reservationId: number }
  | { kind: "manual"; query: string };

export function buildBorrowerIdentityQrValue(idNumber: string): string {
  return `SUPPLYTRACK:USER:${idNumber.trim().toUpperCase()}`;
}

export function buildBorrowerReservationQrValue(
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

  const resQrMatch = /^SUPPLYTRACK:RES:(\d+):([A-Za-z0-9._-]+)$/i.exec(trimmed);
  if (resQrMatch) {
    const reservationId = Number(resQrMatch[1]);
    if (Number.isInteger(reservationId) && reservationId > 0) {
      return {
        kind: "reservation",
        reservationId,
        idNumber: resQrMatch[2].toUpperCase(),
      };
    }
  }

  const userQrMatch = /^SUPPLYTRACK:USER:([A-Za-z0-9._-]+)$/i.exec(trimmed);
  if (userQrMatch) {
    return {
      kind: "user",
      idNumber: userQrMatch[1].toUpperCase(),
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
