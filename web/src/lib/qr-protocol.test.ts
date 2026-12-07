import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  signBorrowerIdentityQrToken,
  signBorrowerReservationQrToken,
  verifySignedQrTokenServer,
} from "./qr-hmac";
import { parseBorrowerQrPayload, verifyOfflineQrToken } from "./qr-protocol";

describe("HMAC-Signed QR Identity & Reservation Protocol", () => {
  it("mints and verifies a valid borrower identity QR token", () => {
    const token = signBorrowerIdentityQrToken("2024-00123");
    assert.match(token, /^SUPPLYTRACK:USER:2024-00123:[0-9a-f]{32}$/);

    const parsed = parseBorrowerQrPayload(token);
    assert.equal(parsed.kind, "user");
    if (parsed.kind === "user") {
      assert.equal(parsed.idNumber, "2024-00123");
    }

    const verified = verifySignedQrTokenServer(token);
    assert.equal(verified.valid, true);
    if (verified.valid) {
      assert.equal(verified.parsed.kind, "user");
      assert.equal(verified.parsed.idNumber, "2024-00123");
    }
  });

  it("mints and verifies a valid reservation QR token", () => {
    const token = signBorrowerReservationQrToken(42, "2024-00987");
    assert.match(token, /^SUPPLYTRACK:RES:42:2024-00987:[0-9a-f]{32}$/);

    const verified = verifySignedQrTokenServer(token);
    assert.equal(verified.valid, true);
    if (verified.valid && verified.parsed.kind === "reservation") {
      assert.equal(verified.parsed.reservationId, 42);
      assert.equal(verified.parsed.idNumber, "2024-00987");
    }
  });

  it("rejects tampered signature, tampered id_number, and tampered reservation_id", () => {
    const validUser = signBorrowerIdentityQrToken("2024-00123");
    const tamperedSig =
      validUser.slice(0, -1) + (validUser.endsWith("0") ? "1" : "0");
    assert.equal(verifySignedQrTokenServer(tamperedSig).valid, false);

    const sig = validUser.split(":")[3];
    const tamperedId = `SUPPLYTRACK:USER:2024-99999:${sig}`;
    assert.equal(verifySignedQrTokenServer(tamperedId).valid, false);

    const validRes = signBorrowerReservationQrToken(42, "2024-00123");
    const resSig = validRes.split(":")[4];
    const tamperedResId = `SUPPLYTRACK:RES:99:2024-00123:${resSig}`;
    assert.equal(verifySignedQrTokenServer(tamperedResId).valid, false);
  });

  it("rejects unsigned legacy or malformed SUPPLYTRACK QR strings", () => {
    const unsigned = parseBorrowerQrPayload("SUPPLYTRACK:USER:2024-00123");
    assert.equal(unsigned.kind, "invalid_qr");
    assert.equal(
      verifySignedQrTokenServer("SUPPLYTRACK:USER:2024-00123").valid,
      false
    );

    const malformedRes = parseBorrowerQrPayload(
      "SUPPLYTRACK:RES:42:2024-00123"
    );
    assert.equal(malformedRes.kind, "invalid_qr");
  });

  it("preserves manual search and #RES-code lookup for non-QR inputs", () => {
    assert.deepEqual(parseBorrowerQrPayload("#RES-0015"), {
      kind: "reservation_code",
      reservationId: 15,
    });
    assert.deepEqual(parseBorrowerQrPayload("Dela Cruz"), {
      kind: "manual",
      query: "Dela Cruz",
    });
  });

  it("verifies signed QR tokens offline against IndexedDB snapshot records", () => {
    const userToken = signBorrowerIdentityQrToken("2024-00123");
    const resToken = signBorrowerReservationQrToken(7, "2024-00123");

    const cachedUsers = [{ id_number: "2024-00123", qr_token: userToken }];
    const cachedReservations = [
      {
        id: 7,
        qr_token: resToken,
        requester: { id_number: "2024-00123" },
      },
    ];

    const okUser = verifyOfflineQrToken(
      userToken,
      cachedUsers,
      cachedReservations
    );
    assert.equal(okUser.ok, true);

    const okRes = verifyOfflineQrToken(
      resToken,
      cachedUsers,
      cachedReservations
    );
    assert.equal(okRes.ok, true);

    const forged = verifyOfflineQrToken(
      "SUPPLYTRACK:USER:2024-00123:00000000000000000000000000000000",
      cachedUsers,
      cachedReservations
    );
    assert.equal(forged.ok, false);

    const unsigned = verifyOfflineQrToken(
      "SUPPLYTRACK:USER:2024-00123",
      cachedUsers,
      cachedReservations
    );
    assert.equal(unsigned.ok, false);
  });
});
