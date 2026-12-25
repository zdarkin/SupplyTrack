import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { signBorrowerIdentityQrToken } from "./qr-hmac";
import {
  DesktopSqliteError,
  closeDesktopDb,
  countPendingMutationsFromSqlite,
  enqueueCheckoutInSqlite,
  enqueueReturnInSqlite,
  getCachedCustodianProfile,
  getLayoutSummaryFromSqlite,
  initDesktopDb,
  listInventoryFromSqlite,
  listQueuedMutationsFromSqlite,
  lookupBorrowerFromSqlite,
  saveCachedCustodianProfile,
  saveSnapshotTransaction,
  updateMutationSyncResult,
} from "./desktop-sqlite";
import type { OfflineSnapshotDto } from "./offline-db";

const CUSTODIAN = {
  id: 1,
  role: "CSR Custodian" as const,
  id_number: "CSR-2026-001",
  full_name: "Maria Santos",
  email: "csr@htu.edu.ph",
  year_level: null,
  department: "CNHS",
  status: "Active" as const,
};

function makeSnapshot(): OfflineSnapshotDto {
  const qrToken = signBorrowerIdentityQrToken("BSN-25-0101", "I0");
  return {
    synced_at_iso: "2026-12-25T08:00:00.000Z",
    active_term: {
      school_year: "2026-2027",
      trimester: 1,
      reservation_intake_open: true,
    },
    pending_csr_reservations_count: 2,
    inventory: [
      {
        id: 10,
        sku_code: "STETH-01",
        item_name: "Stethoscope",
        category: "Vital Signs",
        is_disposable: false,
        total_quantity: 5,
        available_quantity: 5,
        min_stock_threshold: 2,
        condition_status: "Available",
        calibration_due_at: null,
        image_url: null,
      },
      {
        id: 11,
        sku_code: "GLOVE-01",
        item_name: "Sterile Gloves",
        category: "Disposable Supplies",
        is_disposable: true,
        total_quantity: 20,
        available_quantity: 20,
        min_stock_threshold: 5,
        condition_status: "Available",
        calibration_due_at: null,
        image_url: null,
      },
    ],
    procedures: [
      {
        id: 1,
        procedure_name: "Vital Signs Taking",
        description: "Standard vitals",
        target_year_level: 1,
        target_trimester: 1,
        equipment: [{ item_id: 10, standard_quantity: 1 }],
      },
    ],
    users: [
      {
        id: "user:101",
        kind: "user",
        numeric_id: 101,
        id_number: "BSN-25-0101",
        full_name: "Juan Dela Cruz",
        email: "juan@htu.edu.ph",
        year_level: 2,
        department: "CNHS",
        status: "Active",
        role_name: "Nursing Student",
        qr_token: qrToken,
        qr_consumed_offline: false,
      },
    ],
    reservations: [],
    active_borrowings: [
      {
        id: 500,
        code: "#BR-0500",
        reservation_id: null,
        reservation_code: null,
        borrower_type: "Nursing Student",
        borrower_user_id: 101,
        walk_in_borrower_id: null,
        borrower_name: "Juan Dela Cruz",
        borrower_id_number: "BSN-25-0101",
        borrower_email: "juan@htu.edu.ph",
        borrower_department: "CNHS",
        borrower_year_level: 2,
        borrower_status: "Active",
        walk_in_category: null,
        walk_in_contact: null,
        processed_by_id: 1,
        processed_by_name: "Maria Santos",
        procedure_id: 1,
        procedure_name: "Vital Signs Taking",
        status: "Borrowed",
        borrowed_at: "2026-12-25T07:00:00.000Z",
        due_at: "2026-12-25T17:00:00.000Z",
        returned_at: null,
        is_overdue: false,
        total_quantity: 1,
        total_damaged_quantity: 0,
        items: [
          {
            id: 9001,
            borrowing_id: 500,
            item_id: 10,
            sku_code: "STETH-01",
            item_name: "Stethoscope",
            category: "Vital Signs",
            is_disposable: false,
            quantity: 1,
            available_quantity: 5,
            total_quantity: 5,
            return_condition: null,
            damaged_quantity: 0,
            condition_notes: null,
          },
        ],
      },
    ],
  };
}

describe("desktop-sqlite offline engine", () => {
  afterEach(() => {
    closeDesktopDb();
  });

  it("caches custodian profile, saves snapshot, verifies QR, and blocks offline double-scan", () => {
    initDesktopDb(":memory:");
    saveCachedCustodianProfile(CUSTODIAN);
    assert.equal(getCachedCustodianProfile()?.email, "csr@htu.edu.ph");

    const snap = makeSnapshot();
    saveSnapshotTransaction(snap);

    const layout = getLayoutSummaryFromSqlite();
    assert.equal(layout.activeTerm?.school_year, "2026-2027");
    assert.equal(layout.pendingReservationsCount, 2);

    const token = snap.users[0].qr_token!;
    const firstLookup = lookupBorrowerFromSqlite(token);
    assert.equal(firstLookup.matchedBorrower?.id_number, "BSN-25-0101");
    assert.equal(firstLookup.qrError, undefined);

    const checkout = enqueueCheckoutInSqlite(
      {
        reservation_id: null,
        borrower_id: 101,
        walk_in_borrower_id: null,
        procedure_id: 1,
        due_at: "2026-12-25T18:00:00.000Z",
        items: [
          { item_id: 10, quantity: 2 },
          { item_id: 11, quantity: 3 },
        ],
      },
      CUSTODIAN
    );

    assert.ok(checkout.borrowing.id < 0);
    assert.equal(countPendingMutationsFromSqlite().queued, 1);

    const inv = listInventoryFromSqlite();
    const steth = inv.find((i) => i.id === 10)!;
    const gloves = inv.find((i) => i.id === 11)!;
    assert.equal(steth.available_quantity, 3);
    assert.equal(steth.total_quantity, 5);
    assert.equal(gloves.available_quantity, 17);
    assert.equal(gloves.total_quantity, 17);

    // Same QR must be rejected after offline checkout
    const secondLookup = lookupBorrowerFromSqlite(token);
    assert.equal(secondLookup.matchedBorrower, null);
    assert.match(secondLookup.qrError ?? "", /already scanned/i);

    // Returning an unsynced negative-ID local checkout must be blocked cleanly
    assert.throws(
      () =>
        enqueueReturnInSqlite(checkout.borrowing.id, {
          items: [],
          flag_overdue_freeze: false,
        }),
      DesktopSqliteError
    );

    // Returning a synced positive-ID borrowing queues RETURN_INSPECTION and restocks
    const ret = enqueueReturnInSqlite(500, {
      items: [
        {
          borrowing_item_id: 9001,
          return_condition: "Good",
          damaged_quantity: 0,
          condition_notes: null,
        },
      ],
      flag_overdue_freeze: false,
    });
    assert.equal(ret.restockedTotal, 1);
    assert.equal(listQueuedMutationsFromSqlite().length, 2);

    updateMutationSyncResult({
      clientMutationId: checkout.mutationId,
      syncStatus: "Synced",
      errorNote: null,
    });
    assert.equal(countPendingMutationsFromSqlite().queued, 1);
  });
});
