import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  signBorrowerIdentityQrToken,
  verifySignedQrTokenServer,
} from "./qr-hmac";
import {
  computeBorrowerQrCycleState,
  parseBorrowerQrPayload,
  verifyOfflineQrToken,
} from "./qr-protocol";

describe("Rotating Personal Identity QR (PI QR) Lifecycle Protocol", () => {
  it("computes deterministic cycle nonces across pickup, release, and return", () => {
    // 1. Before any release (even if reservation is Pending or Approved, not yet received)
    const initial = computeBorrowerQrCycleState([]);
    assert.deepEqual(initial, {
      cycleNonce: "I0",
      phase: "identity",
      activeBorrowingIds: [],
    });

    // 2. Confirmed equipment release -> PI QR resets into Return phase
    const afterRelease = computeBorrowerQrCycleState([
      { id: 42, status: "Borrowed" },
    ]);
    assert.deepEqual(afterRelease, {
      cycleNonce: "R1.42",
      phase: "return",
      activeBorrowingIds: [42],
    });

    // 3. Return confirmed -> PI QR resets again for the next cycle
    const afterReturn = computeBorrowerQrCycleState([
      { id: 42, status: "Returned" },
    ]);
    assert.deepEqual(afterReturn, {
      cycleNonce: "I1",
      phase: "identity",
      activeBorrowingIds: [],
    });
    assert.notEqual(afterReturn.cycleNonce, initial.cycleNonce);
    assert.notEqual(afterReturn.cycleNonce, afterRelease.cycleNonce);
  });

  it("mints and verifies valid identity-phase and return-phase PI QR tokens", () => {
    const pickupToken = signBorrowerIdentityQrToken("BSN-25-0201", "I0");
    assert.match(
      pickupToken,
      /^SUPPLYTRACK:USER:BSN-25-0201:I0:[0-9a-f]{32}$/
    );

    const verifiedPickup = verifySignedQrTokenServer(pickupToken);
    assert.equal(verifiedPickup.valid, true);
    if (verifiedPickup.valid) {
      assert.equal(verifiedPickup.parsed.idNumber, "BSN-25-0201");
      assert.equal(verifiedPickup.parsed.cycleNonce, "I0");
      assert.equal(verifiedPickup.parsed.phase, "identity");
    }

    const returnToken = signBorrowerIdentityQrToken("BSN-25-0201", "R1.18");
    assert.match(
      returnToken,
      /^SUPPLYTRACK:USER:BSN-25-0201:R1\.18:[0-9a-f]{32}$/
    );

    const verifiedReturn = verifySignedQrTokenServer(returnToken);
    assert.equal(verifiedReturn.valid, true);
    if (verifiedReturn.valid) {
      assert.equal(verifiedReturn.parsed.cycleNonce, "R1.18");
      assert.equal(verifiedReturn.parsed.phase, "return");
    }
  });

  it("rejects tampered signatures, tampered IDs, tampered nonces, and legacy static/RES QR strings", () => {
    const validToken = signBorrowerIdentityQrToken("2024-00123", "I2");
    const tamperedSig =
      validToken.slice(0, -1) + (validToken.endsWith("0") ? "1" : "0");
    assert.equal(verifySignedQrTokenServer(tamperedSig).valid, false);

    const sig = validToken.split(":")[4];
    assert.equal(
      verifySignedQrTokenServer(`SUPPLYTRACK:USER:2024-99999:I2:${sig}`).valid,
      false
    );
    assert.equal(
      verifySignedQrTokenServer(`SUPPLYTRACK:USER:2024-00123:I3:${sig}`).valid,
      false
    );

    // Unsigned or retired formats
    assert.equal(
      parseBorrowerQrPayload("SUPPLYTRACK:USER:2024-00123").kind,
      "invalid_qr"
    );
    assert.equal(
      parseBorrowerQrPayload(
        "SUPPLYTRACK:RES:42:2024-00123:0123456789abcdef0123456789abcdef"
      ).kind,
      "invalid_qr"
    );
    assert.equal(
      parseBorrowerQrPayload(
        "SUPPLYTRACK:USER:2024-00123:0123456789abcdef0123456789abcdef"
      ).kind,
      "invalid_qr"
    );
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

  it("verifies PI QR offline and blocks stale or offline-consumed double-scans", () => {
    const currentToken = signBorrowerIdentityQrToken("2024-00123", "R1.7");
    const previousToken = signBorrowerIdentityQrToken("2024-00123", "I0");

    const cachedUsers = [{ id_number: "2024-00123", qr_token: currentToken }];

    assert.equal(verifyOfflineQrToken(currentToken, cachedUsers).ok, true);

    // Old pre-release QR rejected once reset to R1.7
    const staleCheck = verifyOfflineQrToken(previousToken, cachedUsers);
    assert.equal(staleCheck.ok, false);

    // Offline double-scan blocked after local checkout/return consumption
    const consumedUsers = [
      {
        id_number: "2024-00123",
        qr_token: currentToken,
        qr_consumed_offline: true,
      },
    ];
    assert.equal(verifyOfflineQrToken(currentToken, consumedUsers).ok, false);
  });
});

describe("PI QR with free-form faculty ID numbers", () => {
  it("signs and verifies IDs containing spaces, slashes, or dots", () => {
    for (const id of ["CI 2026/003", "FAC.CAS 011", "CI_2026#7"]) {
      const token = signBorrowerIdentityQrToken(id, "I0");
      const result = verifySignedQrTokenServer(token);
      assert.equal(result.valid, true, id);
    }
  });
});
