"use client";

import type { InventoryItem } from "@/db";
import type {
  BorrowingTransactionRecord,
  CounterBorrowerSummary,
  CounterLookupResult,
  WalkInBorrowerOption,
} from "@/lib/borrowings";
import {
  parseBorrowerQrPayload,
  verifyOfflineQrToken,
} from "@/lib/qr-protocol";
import type { ReservationRecord } from "@/lib/reservations";

const DB_NAME = "SupplyTrack_Offline_DB";
const DB_VERSION = 1;
const LAST_SYNC_STORAGE_KEY = "supplytrack_offline_last_sync";
export const OFFLINE_QUEUE_CHANGED_EVENT = "supplytrack:offline-queue-changed";

export const OFFLINE_STORES = {
  INVENTORY: "cached_inventory",
  PROCEDURES: "cached_procedures",
  USERS: "cached_users",
  RESERVATIONS: "cached_reservations",
  ACTIVE_BORROWINGS: "cached_active_borrowings",
  MUTATION_QUEUE: "offline_mutation_queue",
} as const;

export interface CachedProcedureRecord {
  id: number;
  procedure_name: string;
  description: string;
  target_year_level: number;
  target_trimester: number;
  equipment: Array<{
    item_id: number;
    standard_quantity: number;
  }>;
}

export interface CachedUserRecord {
  id: string; // "user:<id>" | "walk_in:<id>"
  kind: "user" | "walk_in";
  numeric_id: number;
  id_number: string;
  full_name: string;
  email: string | null;
  year_level: number | null;
  department: string | null;
  status: "Active" | "Clearance Freeze" | "Inactive";
  role_name: "Nursing Student" | "Clinical Instructor" | "Walk-In";
  borrower_type?: "Faculty" | "Non-Nursing Student" | "External Staff";
  contact_number?: string;
  qr_token?: string;
  qr_consumed_offline?: boolean;
}

export interface OfflineSnapshotDto {
  inventory: InventoryItem[];
  procedures: CachedProcedureRecord[];
  users: CachedUserRecord[];
  reservations: ReservationRecord[];
  active_borrowings: BorrowingTransactionRecord[];
  synced_at_iso: string;
}

export interface OfflineStoreCounts {
  inventory: number;
  procedures: number;
  users: number;
  reservations: number;
  active_borrowings: number;
  queued_mutations: number;
  last_synced_at: string | null;
}

export interface OfflineCheckoutData {
  reservation_id: number | null;
  borrower_id: number | null;
  walk_in_borrower_id: number | null;
  procedure_id: number | null;
  due_at: string;
  items: Array<{ item_id: number; quantity: number }>;
}

export interface OfflineReturnInspectionData {
  borrowing_id: number;
  items: Array<{
    borrowing_item_id: number;
    return_condition:
      | "Good"
      | "Minor Wear"
      | "Damaged"
      | "Lost"
      | "Consumed"
      | "Available"
      | "Under Calibration";
    damaged_quantity: number;
    condition_notes: string | null;
  }>;
  flag_overdue_freeze: boolean;
}

export type OfflineMutationEntry =
  | {
      client_mutation_id: string;
      action_type: "CHECKOUT";
      created_at: string;
      summary: string;
      sync_status: "Queued" | "Conflict Flagged" | "Failed";
      error_note: string | null;
      data: OfflineCheckoutData;
    }
  | {
      client_mutation_id: string;
      action_type: "RETURN_INSPECTION";
      created_at: string;
      summary: string;
      sync_status: "Queued" | "Conflict Flagged" | "Failed";
      error_note: string | null;
      data: OfflineReturnInspectionData;
    };

export function isIndexedDbAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

export function dispatchOfflineQueueChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_CHANGED_EVENT));
  }
}

function generateClientMutationId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error("Offline storage is unavailable in this browser."));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(OFFLINE_STORES.INVENTORY)) {
        db.createObjectStore(OFFLINE_STORES.INVENTORY, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(OFFLINE_STORES.PROCEDURES)) {
        db.createObjectStore(OFFLINE_STORES.PROCEDURES, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(OFFLINE_STORES.USERS)) {
        db.createObjectStore(OFFLINE_STORES.USERS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(OFFLINE_STORES.RESERVATIONS)) {
        db.createObjectStore(OFFLINE_STORES.RESERVATIONS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(OFFLINE_STORES.ACTIVE_BORROWINGS)) {
        db.createObjectStore(OFFLINE_STORES.ACTIVE_BORROWINGS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(OFFLINE_STORES.MUTATION_QUEUE)) {
        const queueStore = db.createObjectStore(OFFLINE_STORES.MUTATION_QUEUE, {
          keyPath: "client_mutation_id",
        });
        queueStore.createIndex("by_created_at", "created_at", { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Unable to open offline storage."));
  });
}

function idbGetAll<T>(store: IDBObjectStore): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

function idbCount(store: IDBObjectStore): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = store.count();
    req.onsuccess = () => resolve(Number(req.result ?? 0));
    req.onerror = () => reject(req.error);
  });
}

function txComplete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Offline save failed."));
    tx.onabort = () => reject(tx.error ?? new Error("Offline save aborted."));
  });
}

export async function saveOfflineSnapshot(
  snapshot: OfflineSnapshotDto
): Promise<OfflineStoreCounts> {
  const db = await openOfflineDb();
  try {
    const tx = db.transaction(
      [
        OFFLINE_STORES.INVENTORY,
        OFFLINE_STORES.PROCEDURES,
        OFFLINE_STORES.USERS,
        OFFLINE_STORES.RESERVATIONS,
        OFFLINE_STORES.ACTIVE_BORROWINGS,
      ],
      "readwrite"
    );

    const invStore = tx.objectStore(OFFLINE_STORES.INVENTORY);
    const procStore = tx.objectStore(OFFLINE_STORES.PROCEDURES);
    const userStore = tx.objectStore(OFFLINE_STORES.USERS);
    const resStore = tx.objectStore(OFFLINE_STORES.RESERVATIONS);
    const borStore = tx.objectStore(OFFLINE_STORES.ACTIVE_BORROWINGS);

    invStore.clear();
    for (const item of snapshot.inventory) invStore.put(item);

    procStore.clear();
    for (const proc of snapshot.procedures) procStore.put(proc);

    userStore.clear();
    for (const u of snapshot.users) userStore.put(u);

    resStore.clear();
    for (const r of snapshot.reservations) resStore.put(r);

    borStore.clear();
    for (const b of snapshot.active_borrowings) borStore.put(b);

    await txComplete(tx);

    if (typeof window !== "undefined") {
      window.localStorage.setItem(LAST_SYNC_STORAGE_KEY, snapshot.synced_at_iso);
    }

    return await getOfflineStoreCounts();
  } finally {
    db.close();
  }
}

export async function getOfflineStoreCounts(): Promise<OfflineStoreCounts> {
  const lastSyncedAt =
    typeof window !== "undefined"
      ? window.localStorage.getItem(LAST_SYNC_STORAGE_KEY)
      : null;

  if (!isIndexedDbAvailable()) {
    return {
      inventory: 0,
      procedures: 0,
      users: 0,
      reservations: 0,
      active_borrowings: 0,
      queued_mutations: 0,
      last_synced_at: lastSyncedAt,
    };
  }

  const db = await openOfflineDb();
  try {
    const tx = db.transaction(
      [
        OFFLINE_STORES.INVENTORY,
        OFFLINE_STORES.PROCEDURES,
        OFFLINE_STORES.USERS,
        OFFLINE_STORES.RESERVATIONS,
        OFFLINE_STORES.ACTIVE_BORROWINGS,
        OFFLINE_STORES.MUTATION_QUEUE,
      ],
      "readonly"
    );

    const [
      inventory,
      procedures,
      users,
      reservations,
      active_borrowings,
      queued_mutations,
    ] = await Promise.all([
      idbCount(tx.objectStore(OFFLINE_STORES.INVENTORY)),
      idbCount(tx.objectStore(OFFLINE_STORES.PROCEDURES)),
      idbCount(tx.objectStore(OFFLINE_STORES.USERS)),
      idbCount(tx.objectStore(OFFLINE_STORES.RESERVATIONS)),
      idbCount(tx.objectStore(OFFLINE_STORES.ACTIVE_BORROWINGS)),
      idbCount(tx.objectStore(OFFLINE_STORES.MUTATION_QUEUE)),
    ]);

    return {
      inventory,
      procedures,
      users,
      reservations,
      active_borrowings,
      queued_mutations,
      last_synced_at: lastSyncedAt,
    };
  } finally {
    db.close();
  }
}

export async function listQueuedMutations(): Promise<OfflineMutationEntry[]> {
  if (!isIndexedDbAvailable()) return [];
  const db = await openOfflineDb();
  try {
    const tx = db.transaction(OFFLINE_STORES.MUTATION_QUEUE, "readonly");
    const items = await idbGetAll<OfflineMutationEntry>(
      tx.objectStore(OFFLINE_STORES.MUTATION_QUEUE)
    );
    return items.sort((a, b) => a.created_at.localeCompare(b.created_at));
  } finally {
    db.close();
  }
}

export async function enqueueOfflineMutation(
  input:
    | {
        action_type: "CHECKOUT";
        summary: string;
        data: OfflineCheckoutData;
      }
    | {
        action_type: "RETURN_INSPECTION";
        summary: string;
        data: OfflineReturnInspectionData;
      }
): Promise<OfflineMutationEntry> {
  const db = await openOfflineDb();
  const entry: OfflineMutationEntry =
    input.action_type === "CHECKOUT"
      ? {
          client_mutation_id: generateClientMutationId(),
          action_type: "CHECKOUT",
          created_at: new Date().toISOString(),
          summary: input.summary,
          sync_status: "Queued",
          error_note: null,
          data: input.data,
        }
      : {
          client_mutation_id: generateClientMutationId(),
          action_type: "RETURN_INSPECTION",
          created_at: new Date().toISOString(),
          summary: input.summary,
          sync_status: "Queued",
          error_note: null,
          data: input.data,
        };

  try {
    const tx = db.transaction(
      [
        OFFLINE_STORES.MUTATION_QUEUE,
        OFFLINE_STORES.INVENTORY,
        OFFLINE_STORES.USERS,
        OFFLINE_STORES.RESERVATIONS,
        OFFLINE_STORES.ACTIVE_BORROWINGS,
      ],
      "readwrite"
    );

    tx.objectStore(OFFLINE_STORES.MUTATION_QUEUE).put(entry);

    const userStore = tx.objectStore(OFFLINE_STORES.USERS);
    const allUsers = await idbGetAll<CachedUserRecord>(userStore);

    if (entry.action_type === "CHECKOUT") {
      const invStore = tx.objectStore(OFFLINE_STORES.INVENTORY);
      const allInv = await idbGetAll<InventoryItem>(invStore);
      const qtyMap = new Map(
        entry.data.items.map((i) => [i.item_id, i.quantity])
      );
      for (const item of allInv) {
        const dec = qtyMap.get(item.id) ?? 0;
        if (dec > 0) {
          invStore.put({
            ...item,
            available_quantity: Math.max(0, item.available_quantity - dec),
            total_quantity: item.is_disposable
              ? Math.max(0, item.total_quantity - dec)
              : item.total_quantity,
          });
        }
      }
      if (entry.data.reservation_id) {
        tx.objectStore(OFFLINE_STORES.RESERVATIONS).delete(
          entry.data.reservation_id
        );
      }
      if (entry.data.borrower_id) {
        const matchedUser = allUsers.find(
          (u) => u.kind === "user" && u.numeric_id === entry.data.borrower_id
        );
        if (matchedUser) {
          userStore.put({ ...matchedUser, qr_consumed_offline: true });
        }
      }
    } else {
      const borStore = tx.objectStore(OFFLINE_STORES.ACTIVE_BORROWINGS);
      const allBor = await idbGetAll<BorrowingTransactionRecord>(borStore);
      const targetBor = allBor.find((b) => b.id === entry.data.borrowing_id);

      if (targetBor) {
        const invStore = tx.objectStore(OFFLINE_STORES.INVENTORY);
        const allInv = await idbGetAll<InventoryItem>(invStore);
        const restockByItemId = new Map<number, number>();

        for (const inspected of entry.data.items) {
          const borItem = targetBor.items.find(
            (i) => i.id === inspected.borrowing_item_id
          );
          if (!borItem) continue;
          let restockQty = 0;
          if (borItem.is_disposable) {
            restockQty =
              inspected.return_condition === "Good" ||
              inspected.return_condition === "Available"
                ? borItem.quantity
                : 0;
          } else if (
            inspected.return_condition === "Good" ||
            inspected.return_condition === "Minor Wear" ||
            inspected.return_condition === "Available"
          ) {
            restockQty = borItem.quantity;
          } else if (inspected.return_condition === "Under Calibration") {
            restockQty = 0;
          } else {
            restockQty = Math.max(
              0,
              borItem.quantity - inspected.damaged_quantity
            );
          }
          if (restockQty > 0) {
            restockByItemId.set(
              borItem.item_id,
              (restockByItemId.get(borItem.item_id) ?? 0) + restockQty
            );
          }
        }

        for (const item of allInv) {
          const add = restockByItemId.get(item.id) ?? 0;
          if (add > 0) {
            invStore.put({
              ...item,
              available_quantity: Math.min(
                item.total_quantity,
                item.available_quantity + add
              ),
            });
          }
        }

        if (targetBor.borrower_user_id) {
          const matchedUser = allUsers.find(
            (u) =>
              u.kind === "user" && u.numeric_id === targetBor.borrower_user_id
          );
          if (matchedUser) {
            userStore.put({ ...matchedUser, qr_consumed_offline: true });
          }
        }
      }

      borStore.delete(entry.data.borrowing_id);
    }

    await txComplete(tx);
    dispatchOfflineQueueChanged();
    return entry;
  } finally {
    db.close();
  }
}

export async function removeQueuedMutation(
  clientMutationId: string
): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openOfflineDb();
  try {
    const tx = db.transaction(OFFLINE_STORES.MUTATION_QUEUE, "readwrite");
    tx.objectStore(OFFLINE_STORES.MUTATION_QUEUE).delete(clientMutationId);
    await txComplete(tx);
    dispatchOfflineQueueChanged();
  } finally {
    db.close();
  }
}

export async function markQueuedMutationIssue(
  clientMutationId: string,
  status: "Conflict Flagged" | "Failed",
  note: string
): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openOfflineDb();
  try {
    const tx = db.transaction(OFFLINE_STORES.MUTATION_QUEUE, "readwrite");
    const store = tx.objectStore(OFFLINE_STORES.MUTATION_QUEUE);
    const items = await idbGetAll<OfflineMutationEntry>(store);
    const target = items.find((i) => i.client_mutation_id === clientMutationId);
    if (target) {
      store.put({
        ...target,
        sync_status: status,
        error_note: note,
      });
    }
    await txComplete(tx);
    dispatchOfflineQueueChanged();
  } finally {
    db.close();
  }
}

function toBorrowerSummary(u: CachedUserRecord): CounterBorrowerSummary {
  return {
    id: u.numeric_id,
    id_number: u.id_number,
    full_name: u.full_name,
    email: u.email ?? "",
    year_level: u.year_level,
    department: u.department,
    status: u.status,
    role:
      u.role_name === "Clinical Instructor"
        ? "Clinical Instructor"
        : "Nursing Student",
  };
}

export async function lookupOfflineBorrower(
  rawQuery: string
): Promise<CounterLookupResult> {
  const parsed = parseBorrowerQrPayload(rawQuery);
  if (!isIndexedDbAvailable()) {
    return {
      matchedBorrower: null,
      suggestedReservationId: null,
      approvedReservations: [],
      activeBorrowings: [],
      matches: [],
    };
  }

  const db = await openOfflineDb();
  try {
    const tx = db.transaction(
      [
        OFFLINE_STORES.USERS,
        OFFLINE_STORES.RESERVATIONS,
        OFFLINE_STORES.ACTIVE_BORROWINGS,
      ],
      "readonly"
    );
    const [cachedUsers, cachedReservations, cachedBorrowings] = await Promise.all([
      idbGetAll<CachedUserRecord>(tx.objectStore(OFFLINE_STORES.USERS)),
      idbGetAll<ReservationRecord>(tx.objectStore(OFFLINE_STORES.RESERVATIONS)),
      idbGetAll<BorrowingTransactionRecord>(
        tx.objectStore(OFFLINE_STORES.ACTIVE_BORROWINGS)
      ),
    ]);

    const registeredUsers = cachedUsers.filter((u) => u.kind === "user");
    let matchedUser: CounterBorrowerSummary | null = null;
    let suggestedReservationId: number | null = null;
    let candidateMatches: CounterBorrowerSummary[] = [];

    if (parsed.kind === "invalid_qr") {
      return {
        matchedBorrower: null,
        suggestedReservationId: null,
        approvedReservations: [],
        activeBorrowings: [],
        matches: [],
        qrError: parsed.reason,
      };
    }

    if (parsed.kind === "user") {
      const verified = verifyOfflineQrToken(rawQuery, registeredUsers);
      if (!verified.ok) {
        return {
          matchedBorrower: null,
          suggestedReservationId: null,
          approvedReservations: [],
          activeBorrowings: [],
          matches: [],
          qrError: verified.reason,
        };
      }
    }

    if (parsed.kind === "reservation_code") {
      suggestedReservationId = parsed.reservationId;
      const resHit = cachedReservations.find(
        (r) => r.id === parsed.reservationId
      );
      if (resHit) {
        const userHit = registeredUsers.find(
          (u) => u.numeric_id === resHit.requester.id
        );
        if (userHit) matchedUser = toBorrowerSummary(userHit);
      }
    } else if (parsed.kind === "user") {
      const userHit = registeredUsers.find(
        (u) => u.id_number.toUpperCase() === parsed.idNumber.toUpperCase()
      );
      if (userHit) matchedUser = toBorrowerSummary(userHit);
    } else {
      const q = parsed.query.trim().toLowerCase();
      if (q) {
        const exact = registeredUsers.find(
          (u) =>
            u.id_number.toLowerCase() === q ||
            (u.email?.toLowerCase() ?? "") === q
        );
        if (exact) {
          matchedUser = toBorrowerSummary(exact);
        } else {
          const hits = registeredUsers
            .filter(
              (u) =>
                u.id_number.toLowerCase().includes(q) ||
                u.full_name.toLowerCase().includes(q) ||
                (u.email?.toLowerCase() ?? "").includes(q)
            )
            .slice(0, 8)
            .map(toBorrowerSummary);
          if (hits.length === 1) {
            matchedUser = hits[0];
          } else {
            candidateMatches = hits;
          }
        }
      }
    }

    if (!matchedUser) {
      return {
        matchedBorrower: null,
        suggestedReservationId,
        approvedReservations: [],
        activeBorrowings: [],
        matches: candidateMatches,
      };
    }

    const approvedReservations = cachedReservations.filter(
      (r) => r.requester.id === matchedUser!.id && r.status === "Approved"
    );
    const activeBorrowings = cachedBorrowings.filter(
      (b) => b.borrower_user_id === matchedUser!.id
    );

    return {
      matchedBorrower: matchedUser,
      suggestedReservationId,
      approvedReservations,
      activeBorrowings,
      matches: [matchedUser],
      qrPhase: parsed.kind === "user" ? parsed.phase : undefined,
      scannedQrToken: parsed.kind === "user" ? rawQuery.trim() : undefined,
    };
  } finally {
    db.close();
  }
}

export async function listOfflineWalkIns(): Promise<WalkInBorrowerOption[]> {
  if (!isIndexedDbAvailable()) return [];
  const db = await openOfflineDb();
  try {
    const tx = db.transaction(OFFLINE_STORES.USERS, "readonly");
    const cachedUsers = await idbGetAll<CachedUserRecord>(
      tx.objectStore(OFFLINE_STORES.USERS)
    );
    return cachedUsers
      .filter((u) => u.kind === "walk_in")
      .map((w) => ({
        id: w.numeric_id,
        id_number: w.id_number,
        full_name: w.full_name,
        borrower_type: w.borrower_type ?? "Faculty",
        department: w.department ?? "",
        contact_number: w.contact_number ?? "",
        status: w.status === "Clearance Freeze" ? "Clearance Freeze" : "Active",
        active_borrowing_count: 0,
      }));
  } finally {
    db.close();
  }
}
