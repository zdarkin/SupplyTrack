import { and, asc, desc, eq, inArray, like, lt, or, sql } from "drizzle-orm";
import {
  borrowingItems,
  borrowingTransactions,
  clinicalProcedures,
  db,
  inventoryItems,
  reservations,
  roles,
  users,
  walkInBorrowers,
} from "@/db";
import { notifyUsers, type CreateNotificationParams } from "@/lib/notifications";
import {
  computeBorrowerQrCycleState,
  parseBorrowerQrPayload,
  type QrCyclePhase,
} from "@/lib/qr-protocol";
import { verifySignedQrTokenServer } from "@/lib/qr-hmac";
import {
  formatReservationCode,
  listHydratedReservations,
  type ReservationRecord,
} from "@/lib/reservations";

export function formatBorrowingCode(id: number): string {
  return `#BR-${String(id).padStart(4, "0")}`;
}

export type BorrowingStatus =
  | "Borrowed"
  | "Returned"
  | "Overdue"
  | "Damaged Hold";

export type ReturnConditionGrade =
  | "Good"
  | "Minor Wear"
  | "Damaged"
  | "Lost"
  | "Consumed"
  | "Available"
  | "Under Calibration";

export interface BorrowingItemRecord {
  id: number;
  borrowing_id: number;
  item_id: number;
  sku_code: string;
  item_name: string;
  category: string;
  is_disposable: boolean;
  quantity: number;
  available_quantity: number;
  total_quantity: number;
  return_condition: ReturnConditionGrade | null;
  damaged_quantity: number;
  condition_notes: string | null;
}

export interface BorrowingTransactionRecord {
  id: number;
  code: string;
  reservation_id: number | null;
  reservation_code: string | null;
  borrower_type: "Nursing Student" | "Clinical Instructor" | "Walk-In";
  borrower_user_id: number | null;
  walk_in_borrower_id: number | null;
  borrower_name: string;
  borrower_id_number: string;
  borrower_email: string | null;
  borrower_department: string | null;
  borrower_year_level: number | null;
  borrower_status: "Active" | "Clearance Freeze" | "Inactive";
  walk_in_category: "Faculty" | "Non-Nursing Student" | "External Staff" | null;
  walk_in_contact: string | null;
  processed_by_id: number;
  processed_by_name: string;
  procedure_id: number | null;
  procedure_name: string | null;
  status: BorrowingStatus;
  borrowed_at: string;
  due_at: string;
  returned_at: string | null;
  is_overdue: boolean;
  items: BorrowingItemRecord[];
  total_quantity: number;
  total_damaged_quantity: number;
}

export interface CounterLogbookMetrics {
  active_borrowings: number;
  active_units_out: number;
  overdue_returns: number;
  clearance_freezes: number;
  pending_csr_pickups: number;
  released_today: number;
  damaged_holds: number;
}

export interface ClearanceHoldRecord {
  key: string;
  target_type: "user" | "walk_in";
  target_id: number;
  id_number: string;
  full_name: string;
  role_label: string;
  department: string | null;
  year_level: number | null;
  contact_info: string;
  status: "Clearance Freeze";
  flagged_transactions: Array<{
    id: number;
    code: string;
    status: BorrowingStatus;
    due_at: string;
    returned_at: string | null;
    summary: string;
    issue_notes: string[];
  }>;
}

export interface CounterBorrowerSummary {
  id: number;
  id_number: string;
  full_name: string;
  email: string;
  role: "Nursing Student" | "Clinical Instructor";
  year_level: number | null;
  department: string | null;
  status: "Active" | "Clearance Freeze" | "Inactive";
}

export interface CounterLookupResult {
  matchedBorrower: CounterBorrowerSummary | null;
  suggestedReservationId: number | null;
  approvedReservations: ReservationRecord[];
  activeBorrowings: BorrowingTransactionRecord[];
  matches: CounterBorrowerSummary[];
  qrError?: string;
  qrPhase?: QrCyclePhase;
  scannedQrToken?: string;
}

export interface WalkInBorrowerOption {
  id: number;
  id_number: string;
  full_name: string;
  borrower_type: "Faculty" | "Non-Nursing Student" | "External Staff";
  department: string;
  contact_number: string;
  status: "Active" | "Clearance Freeze";
  active_borrowing_count: number;
}

function toIsoString(val: Date | string | null): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? String(val) : parsed.toISOString();
}

function getManilaDateKey(dateInput: Date | string): string {
  const dt = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(dt.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
  }).format(dt);
}

/**
 * Transitions past-due active borrowings to Overdue and automatically flags
 * delinquent borrowers with a Clearance Freeze if they are currently Active.
 */
export async function syncOverdueBorrowings(): Promise<void> {
  const now = new Date();
  const newlyOverdueRows = await db
    .select({
      id: borrowingTransactions.id,
      borrower_id: borrowingTransactions.borrower_id,
      walk_in_borrower_id: borrowingTransactions.walk_in_borrower_id,
      due_at: borrowingTransactions.due_at,
    })
    .from(borrowingTransactions)
    .where(
      and(
        eq(borrowingTransactions.status, "Borrowed"),
        lt(borrowingTransactions.due_at, now)
      )
    );

  if (newlyOverdueRows.length === 0) {
    return;
  }

  const overdueIds = newlyOverdueRows.map((r) => r.id);
  await db
    .update(borrowingTransactions)
    .set({ status: "Overdue" })
    .where(
      and(
        inArray(borrowingTransactions.id, overdueIds),
        eq(borrowingTransactions.status, "Borrowed")
      )
    );

  const registeredUserIds = Array.from(
    new Set(
      newlyOverdueRows
        .map((r) => r.borrower_id)
        .filter((id): id is number => id !== null)
    )
  );

  if (registeredUserIds.length > 0) {
    const activeUsersToFreeze = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(inArray(users.id, registeredUserIds), eq(users.status, "Active"))
      );

    if (activeUsersToFreeze.length > 0) {
      const freezeIds = activeUsersToFreeze.map((u) => u.id);
      await db
        .update(users)
        .set({ status: "Clearance Freeze" })
        .where(inArray(users.id, freezeIds));

      const notificationsToSend: CreateNotificationParams[] = freezeIds.map(
        (userId) => {
          const tx = newlyOverdueRows.find((r) => r.borrower_id === userId);
          const code = tx ? formatBorrowingCode(tx.id) : "your borrowing";
          return {
            user_id: userId,
            reservation_id: null,
            notification_type: "CLEARANCE_FREEZE_OVERDUE",
            channel: "Both",
            emailSubject: `SupplyTrack: Clearance Freeze Applied (${code} Overdue)`,
            message: `Borrowing ${code} is past its scheduled return time. A Clearance Freeze has been placed on your account until the equipment is returned and cleared by the CSR Custodian.`,
          };
        }
      );

      await notifyUsers(notificationsToSend);
    }
  }

  const walkInIds = Array.from(
    new Set(
      newlyOverdueRows
        .map((r) => r.walk_in_borrower_id)
        .filter((id): id is number => id !== null)
    )
  );

  if (walkInIds.length > 0) {
    await db
      .update(walkInBorrowers)
      .set({ status: "Clearance Freeze" })
      .where(
        and(
          inArray(walkInBorrowers.id, walkInIds),
          eq(walkInBorrowers.status, "Active")
        )
      );
  }
}

export async function listHydratedBorrowings(options?: {
  borrowerUserId?: number;
  walkInBorrowerId?: number;
  borrowingId?: number;
  status?: BorrowingStatus;
}): Promise<BorrowingTransactionRecord[]> {
  await syncOverdueBorrowings();

  const conditions = [];
  if (options?.borrowingId !== undefined) {
    conditions.push(eq(borrowingTransactions.id, options.borrowingId));
  }
  if (options?.borrowerUserId !== undefined) {
    conditions.push(eq(borrowingTransactions.borrower_id, options.borrowerUserId));
  }
  if (options?.walkInBorrowerId !== undefined) {
    conditions.push(
      eq(borrowingTransactions.walk_in_borrower_id, options.walkInBorrowerId)
    );
  }
  if (options?.status !== undefined) {
    conditions.push(eq(borrowingTransactions.status, options.status));
  }

  const txRows =
    conditions.length > 0
      ? await db
          .select()
          .from(borrowingTransactions)
          .where(and(...conditions))
          .orderBy(
            desc(borrowingTransactions.borrowed_at),
            desc(borrowingTransactions.id)
          )
      : await db
          .select()
          .from(borrowingTransactions)
          .orderBy(
            desc(borrowingTransactions.borrowed_at),
            desc(borrowingTransactions.id)
          );

  if (txRows.length === 0) {
    return [];
  }

  const txIds = txRows.map((t) => t.id);
  const userIds = Array.from(
    new Set(
      txRows.flatMap((t) =>
        [t.borrower_id, t.processed_by_id].filter(
          (id): id is number => id !== null
        )
      )
    )
  );
  const walkInIds = Array.from(
    new Set(
      txRows
        .map((t) => t.walk_in_borrower_id)
        .filter((id): id is number => id !== null)
    )
  );
  const procedureIds = Array.from(
    new Set(
      txRows
        .map((t) => t.procedure_id)
        .filter((id): id is number => id !== null)
    )
  );

  const [userRows, walkInRows, procRows, itemRows] = await Promise.all([
    userIds.length > 0
      ? db
          .select({
            id: users.id,
            id_number: users.id_number,
            full_name: users.full_name,
            email: users.email,
            year_level: users.year_level,
            department: users.department,
            status: users.status,
            role_name: roles.role_name,
          })
          .from(users)
          .innerJoin(roles, eq(users.role_id, roles.id))
          .where(inArray(users.id, userIds))
      : Promise.resolve([]),
    walkInIds.length > 0
      ? db
          .select()
          .from(walkInBorrowers)
          .where(inArray(walkInBorrowers.id, walkInIds))
      : Promise.resolve([]),
    procedureIds.length > 0
      ? db
          .select({
            id: clinicalProcedures.id,
            procedure_name: clinicalProcedures.procedure_name,
          })
          .from(clinicalProcedures)
          .where(inArray(clinicalProcedures.id, procedureIds))
      : Promise.resolve([]),
    db
      .select({
        id: borrowingItems.id,
        borrowing_id: borrowingItems.borrowing_id,
        item_id: borrowingItems.item_id,
        quantity: borrowingItems.quantity,
        return_condition: borrowingItems.return_condition,
        damaged_quantity: borrowingItems.damaged_quantity,
        condition_notes: borrowingItems.condition_notes,
        sku_code: inventoryItems.sku_code,
        item_name: inventoryItems.item_name,
        category: inventoryItems.category,
        is_disposable: inventoryItems.is_disposable,
        available_quantity: inventoryItems.available_quantity,
        total_quantity: inventoryItems.total_quantity,
      })
      .from(borrowingItems)
      .innerJoin(inventoryItems, eq(borrowingItems.item_id, inventoryItems.id))
      .where(inArray(borrowingItems.borrowing_id, txIds))
      .orderBy(asc(inventoryItems.sku_code)),
  ]);

  const userMap = new Map(userRows.map((u) => [u.id, u]));
  const walkInMap = new Map(walkInRows.map((w) => [w.id, w]));
  const procMap = new Map(procRows.map((p) => [p.id, p]));
  const itemsByTx = new Map<number, BorrowingItemRecord[]>();

  for (const row of itemRows) {
    const list = itemsByTx.get(row.borrowing_id) ?? [];
    list.push({
      id: row.id,
      borrowing_id: row.borrowing_id,
      item_id: row.item_id,
      sku_code: row.sku_code,
      item_name: row.item_name,
      category: row.category,
      is_disposable: row.is_disposable,
      quantity: row.quantity,
      available_quantity: row.available_quantity,
      total_quantity: row.total_quantity,
      return_condition: row.return_condition,
      damaged_quantity: row.damaged_quantity,
      condition_notes: row.condition_notes,
    });
    itemsByTx.set(row.borrowing_id, list);
  }

  const nowMs = Date.now();

  return txRows.map((tx) => {
    const registeredUser = tx.borrower_id ? userMap.get(tx.borrower_id) : undefined;
    const walkInUser = tx.walk_in_borrower_id
      ? walkInMap.get(tx.walk_in_borrower_id)
      : undefined;
    const processor = userMap.get(tx.processed_by_id);
    const procedure = tx.procedure_id ? procMap.get(tx.procedure_id) : undefined;
    const txItems = itemsByTx.get(tx.id) ?? [];

    let totalQty = 0;
    let totalDamaged = 0;
    for (const item of txItems) {
      totalQty += item.quantity;
      totalDamaged += item.damaged_quantity;
    }

    const dueIso = toIsoString(tx.due_at) ?? new Date().toISOString();
    const borrowedIso = toIsoString(tx.borrowed_at) ?? new Date().toISOString();
    const returnedIso = toIsoString(tx.returned_at);
    const dueMs = new Date(dueIso).getTime();
    const isOverdue =
      tx.status === "Overdue" ||
      (tx.status === "Borrowed" && !Number.isNaN(dueMs) && dueMs < nowMs);

    const borrowerType: BorrowingTransactionRecord["borrower_type"] = walkInUser
      ? "Walk-In"
      : registeredUser?.role_name === "Clinical Instructor"
        ? "Clinical Instructor"
        : "Nursing Student";

    return {
      id: tx.id,
      code: formatBorrowingCode(tx.id),
      reservation_id: tx.reservation_id,
      reservation_code: tx.reservation_id
        ? formatReservationCode(tx.reservation_id)
        : null,
      borrower_type: borrowerType,
      borrower_user_id: tx.borrower_id,
      walk_in_borrower_id: tx.walk_in_borrower_id,
      borrower_name:
        walkInUser?.full_name ?? registeredUser?.full_name ?? "Unknown Borrower",
      borrower_id_number:
        walkInUser?.id_number ?? registeredUser?.id_number ?? "-",
      borrower_email: registeredUser?.email ?? null,
      borrower_department:
        walkInUser?.department ?? registeredUser?.department ?? null,
      borrower_year_level: registeredUser?.year_level ?? null,
      borrower_status:
        walkInUser?.status ?? registeredUser?.status ?? "Active",
      walk_in_category: walkInUser?.borrower_type ?? null,
      walk_in_contact: walkInUser?.contact_number ?? null,
      processed_by_id: tx.processed_by_id,
      processed_by_name: processor?.full_name ?? "CSR Custodian",
      procedure_id: tx.procedure_id,
      procedure_name: procedure?.procedure_name ?? null,
      status: tx.status,
      borrowed_at: borrowedIso,
      due_at: dueIso,
      returned_at: returnedIso,
      is_overdue: isOverdue,
      items: txItems,
      total_quantity: totalQty,
      total_damaged_quantity: totalDamaged,
    };
  });
}

export async function getCounterLogbookMetrics(
  existingRows?: BorrowingTransactionRecord[]
): Promise<CounterLogbookMetrics> {
  const rows = existingRows ?? (await listHydratedBorrowings());
  const todayKey = getManilaDateKey(new Date());

  const [
    [frozenUsersRow],
    [frozenWalkInsRow],
    [approvedPickupsRow],
  ] = await Promise.all([
    db
      .select({ count: sql<number>`COUNT(*)` })
      .from(users)
      .where(eq(users.status, "Clearance Freeze")),
    db
      .select({ count: sql<number>`COUNT(*)` })
      .from(walkInBorrowers)
      .where(eq(walkInBorrowers.status, "Clearance Freeze")),
    db
      .select({ count: sql<number>`COUNT(*)` })
      .from(reservations)
      .where(eq(reservations.status, "Approved")),
  ]);

  let activeBorrowings = 0;
  let activeUnitsOut = 0;
  let overdueReturns = 0;
  let releasedToday = 0;
  let damagedHolds = 0;

  for (const row of rows) {
    if (row.status === "Borrowed" || row.status === "Overdue") {
      activeBorrowings += 1;
      activeUnitsOut += row.total_quantity;
    }
    if (row.status === "Overdue") {
      overdueReturns += 1;
    }
    if (row.status === "Damaged Hold") {
      damagedHolds += 1;
    }
    if (getManilaDateKey(row.borrowed_at) === todayKey) {
      releasedToday += 1;
    }
  }

  const clearanceFreezes =
    Number(frozenUsersRow?.count ?? 0) + Number(frozenWalkInsRow?.count ?? 0);

  return {
    active_borrowings: activeBorrowings,
    active_units_out: activeUnitsOut,
    overdue_returns: overdueReturns,
    clearance_freezes: clearanceFreezes,
    pending_csr_pickups: Number(approvedPickupsRow?.count ?? 0),
    released_today: releasedToday,
    damaged_holds: damagedHolds,
  };
}

export async function listClearanceHoldRecords(
  hydratedRows?: BorrowingTransactionRecord[]
): Promise<ClearanceHoldRecord[]> {
  const rows = hydratedRows ?? (await listHydratedBorrowings());

  const [frozenUsers, frozenWalkIns] = await Promise.all([
    db
      .select({
        id: users.id,
        id_number: users.id_number,
        full_name: users.full_name,
        email: users.email,
        year_level: users.year_level,
        department: users.department,
        role_name: roles.role_name,
      })
      .from(users)
      .innerJoin(roles, eq(users.role_id, roles.id))
      .where(eq(users.status, "Clearance Freeze"))
      .orderBy(asc(users.full_name)),
    db
      .select()
      .from(walkInBorrowers)
      .where(eq(walkInBorrowers.status, "Clearance Freeze"))
      .orderBy(asc(walkInBorrowers.full_name)),
  ]);

  const userHolds: ClearanceHoldRecord[] = frozenUsers.map((u) => {
    const related = rows.filter(
      (tx) =>
        tx.borrower_user_id === u.id &&
        (tx.status === "Overdue" ||
          tx.status === "Damaged Hold" ||
          tx.total_damaged_quantity > 0)
    );

    return {
      key: `user:${u.id}`,
      target_type: "user",
      target_id: u.id,
      id_number: u.id_number,
      full_name: u.full_name,
      role_label:
        u.role_name === "Nursing Student" && u.year_level
          ? `Nursing Student · Level ${u.year_level}`
          : u.role_name,
      department: u.department,
      year_level: u.year_level,
      contact_info: u.email,
      status: "Clearance Freeze",
      flagged_transactions: related.map((tx) => ({
        id: tx.id,
        code: tx.code,
        status: tx.status,
        due_at: tx.due_at,
        returned_at: tx.returned_at,
        summary:
          tx.procedure_name ?? `${tx.items.length} apparatus item(s) borrowed`,
        issue_notes: tx.items
          .filter(
            (i) =>
              i.return_condition === "Damaged" ||
              i.return_condition === "Lost" ||
              Boolean(i.condition_notes)
          )
          .map(
            (i) =>
              `${i.item_name} (${i.return_condition ?? "Borrowed"}${
                i.damaged_quantity > 0 ? ` x${i.damaged_quantity}` : ""
              })${i.condition_notes ? `: ${i.condition_notes}` : ""}`
          ),
      })),
    };
  });

  const walkInHolds: ClearanceHoldRecord[] = frozenWalkIns.map((w) => {
    const related = rows.filter(
      (tx) =>
        tx.walk_in_borrower_id === w.id &&
        (tx.status === "Overdue" ||
          tx.status === "Damaged Hold" ||
          tx.total_damaged_quantity > 0)
    );

    return {
      key: `walk_in:${w.id}`,
      target_type: "walk_in",
      target_id: w.id,
      id_number: w.id_number,
      full_name: w.full_name,
      role_label: `Walk-In · ${w.borrower_type}`,
      department: w.department,
      year_level: null,
      contact_info: w.contact_number,
      status: "Clearance Freeze",
      flagged_transactions: related.map((tx) => ({
        id: tx.id,
        code: tx.code,
        status: tx.status,
        due_at: tx.due_at,
        returned_at: tx.returned_at,
        summary:
          tx.procedure_name ?? `${tx.items.length} apparatus item(s) borrowed`,
        issue_notes: tx.items
          .filter(
            (i) =>
              i.return_condition === "Damaged" ||
              i.return_condition === "Lost" ||
              Boolean(i.condition_notes)
          )
          .map(
            (i) =>
              `${i.item_name} (${i.return_condition ?? "Borrowed"}${
                i.damaged_quantity > 0 ? ` x${i.damaged_quantity}` : ""
              })${i.condition_notes ? `: ${i.condition_notes}` : ""}`
          ),
      })),
    };
  });

  return [...userHolds, ...walkInHolds];
}

export async function getOverdueAndHoldCount(): Promise<number> {
  await syncOverdueBorrowings();
  const [row] = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(borrowingTransactions)
    .where(
      or(
        eq(borrowingTransactions.status, "Overdue"),
        eq(borrowingTransactions.status, "Damaged Hold")
      )
    );
  return Number(row?.count ?? 0);
}

export async function listWalkInBorrowers(
  searchQuery?: string
): Promise<WalkInBorrowerOption[]> {
  const q = searchQuery?.trim();
  const rows = q
    ? await db
        .select()
        .from(walkInBorrowers)
        .where(
          or(
            like(walkInBorrowers.id_number, `%${q}%`),
            like(walkInBorrowers.full_name, `%${q}%`),
            like(walkInBorrowers.department, `%${q}%`)
          )
        )
        .orderBy(asc(walkInBorrowers.full_name))
    : await db
        .select()
        .from(walkInBorrowers)
        .orderBy(asc(walkInBorrowers.full_name));

  if (rows.length === 0) return [];

  const activeCountsRows = await db
    .select({
      walk_in_borrower_id: borrowingTransactions.walk_in_borrower_id,
      count: sql<number>`COUNT(*)`,
    })
    .from(borrowingTransactions)
    .where(
      and(
        inArray(
          borrowingTransactions.walk_in_borrower_id,
          rows.map((r) => r.id)
        ),
        or(
          eq(borrowingTransactions.status, "Borrowed"),
          eq(borrowingTransactions.status, "Overdue"),
          eq(borrowingTransactions.status, "Damaged Hold")
        )
      )
    )
    .groupBy(borrowingTransactions.walk_in_borrower_id);

  const countMap = new Map<number, number>();
  for (const r of activeCountsRows) {
    if (r.walk_in_borrower_id !== null) {
      countMap.set(r.walk_in_borrower_id, Number(r.count));
    }
  }

  return rows.map((w) => ({
    ...w,
    active_borrowing_count: countMap.get(w.id) ?? 0,
  }));
}

export async function lookupBorrowerForCounter(
  rawQuery: string
): Promise<CounterLookupResult> {
  await syncOverdueBorrowings();
  const parsed = parseBorrowerQrPayload(rawQuery);
  let matchedUser: CounterBorrowerSummary | null = null;
  let suggestedReservationId: number | null = null;
  let candidateMatches: CounterBorrowerSummary[] = [];

  const baseSelect = {
    id: users.id,
    id_number: users.id_number,
    full_name: users.full_name,
    email: users.email,
    year_level: users.year_level,
    department: users.department,
    status: users.status,
    role_name: roles.role_name,
  };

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
    const verified = verifySignedQrTokenServer(rawQuery);
    if (!verified.valid) {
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
    const [resRow] = await db
      .select({
        id: reservations.id,
        requester_id: reservations.requester_id,
      })
      .from(reservations)
      .where(eq(reservations.id, parsed.reservationId))
      .limit(1);

    if (resRow) {
      const [userRow] = await db
        .select(baseSelect)
        .from(users)
        .innerJoin(roles, eq(users.role_id, roles.id))
        .where(eq(users.id, resRow.requester_id))
        .limit(1);

      if (
        userRow &&
        (userRow.role_name === "Nursing Student" ||
          userRow.role_name === "Clinical Instructor")
      ) {
        matchedUser = {
          id: userRow.id,
          id_number: userRow.id_number,
          full_name: userRow.full_name,
          email: userRow.email,
          role: userRow.role_name,
          year_level: userRow.year_level,
          department: userRow.department,
          status: userRow.status,
        };
      }
    }
  } else if (parsed.kind === "user") {
    const [userRow] = await db
      .select(baseSelect)
      .from(users)
      .innerJoin(roles, eq(users.role_id, roles.id))
      .where(eq(users.id_number, parsed.idNumber))
      .limit(1);

    if (
      userRow &&
      (userRow.role_name === "Nursing Student" ||
        userRow.role_name === "Clinical Instructor")
    ) {
      matchedUser = {
        id: userRow.id,
        id_number: userRow.id_number,
        full_name: userRow.full_name,
        email: userRow.email,
        role: userRow.role_name,
        year_level: userRow.year_level,
        department: userRow.department,
        status: userRow.status,
      };
    }
  } else if (parsed.query.length > 0) {
    const q = parsed.query;
    const rows = await db
      .select(baseSelect)
      .from(users)
      .innerJoin(roles, eq(users.role_id, roles.id))
      .where(
        and(
          inArray(roles.role_name, ["Nursing Student", "Clinical Instructor"]),
          or(
            like(users.id_number, `%${q}%`),
            like(users.full_name, `%${q}%`),
            like(users.email, `%${q}%`)
          )
        )
      )
      .orderBy(asc(users.full_name))
      .limit(10);

    candidateMatches = rows.map((r) => ({
      id: r.id,
      id_number: r.id_number,
      full_name: r.full_name,
      email: r.email,
      role: r.role_name as "Nursing Student" | "Clinical Instructor",
      year_level: r.year_level,
      department: r.department,
      status: r.status,
    }));

    const exact = candidateMatches.find(
      (c) =>
        c.id_number.toLowerCase() === q.toLowerCase() ||
        c.email.toLowerCase() === q.toLowerCase()
    );
    if (exact) {
      matchedUser = exact;
    } else if (candidateMatches.length === 1) {
      matchedUser = candidateMatches[0];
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

  const [allBorrowerReservations, allBorrowerTx] = await Promise.all([
    listHydratedReservations({
      role: matchedUser.role,
      userId: matchedUser.id,
    }),
    listHydratedBorrowings({
      borrowerUserId: matchedUser.id,
    }),
  ]);

  let qrPhase: QrCyclePhase | undefined;
  let scannedQrToken: string | undefined;

  if (parsed.kind === "user") {
    const expectedCycle = computeBorrowerQrCycleState(allBorrowerTx);
    if (
      parsed.cycleNonce.toUpperCase() !==
      expectedCycle.cycleNonce.toUpperCase()
    ) {
      return {
        matchedBorrower: null,
        suggestedReservationId: null,
        approvedReservations: [],
        activeBorrowings: [],
        matches: [],
        qrError:
          "This Personal Identity QR has already been used and reset. Ask the borrower to display their updated Personal Identity QR.",
      };
    }
    qrPhase = expectedCycle.phase;
    scannedQrToken = rawQuery.trim();
  }

  const approvedReservations = allBorrowerReservations.filter(
    (r) =>
      r.requester.id === matchedUser!.id && r.status === "Approved"
  );
  const activeBorrowings = allBorrowerTx.filter(
    (b) => b.status !== "Returned"
  );

  return {
    matchedBorrower: matchedUser,
    suggestedReservationId,
    approvedReservations,
    activeBorrowings,
    matches: candidateMatches.length > 0 ? candidateMatches : [matchedUser],
    qrPhase,
    scannedQrToken,
  };
}
