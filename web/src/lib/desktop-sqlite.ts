import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { InventoryItem } from "@/db";
import type { AuthenticatedUser } from "@/lib/auth/server";
import type {
  BorrowingItemRecord,
  BorrowingTransactionRecord,
  ClearanceHoldRecord,
  CounterBorrowerSummary,
  CounterLogbookMetrics,
  CounterLookupResult,
  WalkInBorrowerOption,
} from "@/lib/borrowings";
import type {
  CachedActiveTermSummary,
  CachedProcedureRecord,
  CachedUserRecord,
  OfflineCheckoutData,
  OfflineMutationEntry,
  OfflineReturnInspectionData,
  OfflineSnapshotDto,
} from "@/lib/offline-db";
import {
  parseBorrowerQrPayload,
  verifyOfflineQrToken,
} from "@/lib/qr-protocol";
import type { ReservationRecord } from "@/lib/reservations";
import type { SyncAuditLogDto } from "@/lib/sync-logs";

interface SqliteStatement {
  run(...params: unknown[]): { changes: number; lastInsertRowid: number | bigint };
  get<T = unknown>(...params: unknown[]): T | undefined;
  all<T = unknown>(...params: unknown[]): T[];
}

interface SqliteDatabase {
  pragma(source: string): unknown;
  exec(source: string): this;
  prepare(source: string): SqliteStatement;
  transaction<T extends (...args: never[]) => unknown>(fn: T): T;
  close(): void;
}

type BetterSqlite3Constructor = new (filename: string) => SqliteDatabase;

export class DesktopSqliteError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "DesktopSqliteError";
    this.status = status;
  }
}

const globalForSqlite = globalThis as unknown as {
  __supplyTrackSqliteDb?: SqliteDatabase;
  __supplyTrackSqlitePath?: string;
};

function loadBetterSqlite3(): BetterSqlite3Constructor {
  const getBuiltinModule = (
    process as unknown as {
      getBuiltinModule?: (id: string) => {
        createRequire: (filename: string) => NodeRequire;
      };
    }
  ).getBuiltinModule;
  const nodeModule = getBuiltinModule?.("node:module");
  if (!nodeModule) {
    throw new Error("Node built-in module loader is unavailable.");
  }
  const req = nodeModule.createRequire(path.join(process.cwd(), "package.json"));
  const candidates = [
    path.join(process.cwd(), "node_modules", "better-sqlite3"),
    "better-sqlite3",
    path.resolve(process.cwd(), "..", "desktop", "node_modules", "better-sqlite3"),
  ];
  const errors: string[] = [];
  for (const candidate of candidates) {
    try {
      return req(candidate) as BetterSqlite3Constructor;
    } catch (err) {
      errors.push(
        `${candidate}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }
  throw new Error(
    `Failed to load better-sqlite3 native module:\n${errors.join("\n")}`
  );
}

export function resolveDesktopDbPath(): string {
  const configured = process.env.SUPPLYTRACK_DB_PATH?.trim();
  if (configured) return configured;

  const appData =
    process.env.APPDATA ||
    (process.platform === "win32"
      ? path.join(process.env.USERPROFILE || process.cwd(), "AppData", "Roaming")
      : path.join(process.env.HOME || process.cwd(), ".config"));
  return path.join(appData, "SupplyTrack", "local.db");
}

function applySchema(db: SqliteDatabase): void {
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 5000");
  db.pragma("synchronous = NORMAL");
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cached_inventory (
      id INTEGER PRIMARY KEY,
      sku_code TEXT NOT NULL,
      item_name TEXT NOT NULL,
      category TEXT NOT NULL,
      is_disposable INTEGER NOT NULL,
      total_quantity INTEGER NOT NULL,
      available_quantity INTEGER NOT NULL,
      min_stock_threshold INTEGER NOT NULL,
      condition_status TEXT NOT NULL,
      calibration_due_at TEXT,
      image_url TEXT,
      raw_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cached_procedures (
      id INTEGER PRIMARY KEY,
      procedure_name TEXT NOT NULL,
      description TEXT NOT NULL,
      target_year_level INTEGER NOT NULL,
      target_trimester INTEGER NOT NULL,
      equipment_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cached_users (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      numeric_id INTEGER NOT NULL,
      id_number TEXT NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT,
      year_level INTEGER,
      department TEXT,
      status TEXT NOT NULL,
      role_name TEXT NOT NULL,
      borrower_type TEXT,
      contact_number TEXT,
      qr_token TEXT,
      qr_consumed_offline INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_cached_users_id_number
      ON cached_users (id_number COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_cached_users_kind_num
      ON cached_users (kind, numeric_id);

    CREATE TABLE IF NOT EXISTS cached_reservations (
      id INTEGER PRIMARY KEY,
      requester_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      reserved_date TEXT NOT NULL,
      raw_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cached_active_borrowings (
      id INTEGER PRIMARY KEY,
      borrower_user_id INTEGER,
      walk_in_borrower_id INTEGER,
      status TEXT NOT NULL,
      due_at TEXT NOT NULL,
      is_local_pending INTEGER NOT NULL DEFAULT 0,
      raw_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS offline_mutation_queue (
      client_mutation_id TEXT PRIMARY KEY,
      action_type TEXT NOT NULL,
      created_at TEXT NOT NULL,
      summary TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      sync_status TEXT NOT NULL DEFAULT 'Queued',
      error_note TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      synced_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_mutation_queue_status_created
      ON offline_mutation_queue (sync_status, created_at);
  `);
}

export function initDesktopDb(customPath?: string): SqliteDatabase {
  if (
    globalForSqlite.__supplyTrackSqliteDb &&
    (!customPath || globalForSqlite.__supplyTrackSqlitePath === customPath)
  ) {
    return globalForSqlite.__supplyTrackSqliteDb;
  }

  const targetPath = customPath ?? resolveDesktopDbPath();

  if (globalForSqlite.__supplyTrackSqliteDb) {
    try {
      globalForSqlite.__supplyTrackSqliteDb.close();
    } catch {
      // Ignore close error
    }
    globalForSqlite.__supplyTrackSqliteDb = undefined;
  }

  if (targetPath !== ":memory:") {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const Database = loadBetterSqlite3();
  const db = new Database(targetPath);
  applySchema(db);

  globalForSqlite.__supplyTrackSqliteDb = db;
  globalForSqlite.__supplyTrackSqlitePath = targetPath;
  return db;
}

export function closeDesktopDb(): void {
  if (globalForSqlite.__supplyTrackSqliteDb) {
    try {
      globalForSqlite.__supplyTrackSqliteDb.close();
    } catch {
      // Ignore
    }
    globalForSqlite.__supplyTrackSqliteDb = undefined;
    globalForSqlite.__supplyTrackSqlitePath = undefined;
  }
}

function getDb(): SqliteDatabase {
  return initDesktopDb();
}

function getMeta<T>(key: string): T | null {
  const row = getDb()
    .prepare("SELECT value_json FROM app_meta WHERE key = ?")
    .get<{ value_json: string }>(key);
  if (!row) return null;
  try {
    return JSON.parse(row.value_json) as T;
  } catch {
    return null;
  }
}

function setMeta(db: SqliteDatabase, key: string, value: unknown): void {
  db.prepare(
    `INSERT INTO app_meta (key, value_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
  ).run(key, JSON.stringify(value), new Date().toISOString());
}

function deleteMeta(db: SqliteDatabase, key: string): void {
  db.prepare("DELETE FROM app_meta WHERE key = ?").run(key);
}

export function getCachedCustodianProfile(): AuthenticatedUser | null {
  return getMeta<AuthenticatedUser>("custodian_profile");
}

export function saveCachedCustodianProfile(user: AuthenticatedUser): void {
  setMeta(getDb(), "custodian_profile", user);
}

export function clearCachedCustodianProfile(): void {
  deleteMeta(getDb(), "custodian_profile");
}

export function getActiveTermFromSqlite(): CachedActiveTermSummary | null {
  return getMeta<CachedActiveTermSummary>("active_term");
}

export function getLastSyncedAtFromSqlite(): string | null {
  return getMeta<string>("last_synced_at");
}

export function saveSnapshotTransaction(snapshot: OfflineSnapshotDto): void {
  const db = getDb();

  const run = db.transaction(() => {
    db.prepare("DELETE FROM cached_inventory").run();
    const insertInv = db.prepare(`
      INSERT INTO cached_inventory (
        id, sku_code, item_name, category, is_disposable,
        total_quantity, available_quantity, min_stock_threshold,
        condition_status, calibration_due_at, image_url, raw_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const item of snapshot.inventory) {
      insertInv.run(
        item.id,
        item.sku_code,
        item.item_name,
        item.category,
        item.is_disposable ? 1 : 0,
        item.total_quantity,
        item.available_quantity,
        item.min_stock_threshold,
        item.condition_status,
        item.calibration_due_at ? String(item.calibration_due_at) : null,
        item.image_url ?? null,
        JSON.stringify(item)
      );
    }

    db.prepare("DELETE FROM cached_procedures").run();
    const insertProc = db.prepare(`
      INSERT INTO cached_procedures (
        id, procedure_name, description, target_year_level, target_trimester, equipment_json
      ) VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const proc of snapshot.procedures) {
      insertProc.run(
        proc.id,
        proc.procedure_name,
        proc.description,
        proc.target_year_level,
        proc.target_trimester,
        JSON.stringify(proc.equipment ?? [])
      );
    }

    db.prepare("DELETE FROM cached_users").run();
    const insertUser = db.prepare(`
      INSERT INTO cached_users (
        id, kind, numeric_id, id_number, full_name, email, year_level,
        department, status, role_name, borrower_type, contact_number,
        qr_token, qr_consumed_offline
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `);
    for (const u of snapshot.users) {
      insertUser.run(
        u.id,
        u.kind,
        u.numeric_id,
        u.id_number,
        u.full_name,
        u.email ?? null,
        u.year_level ?? null,
        u.department ?? null,
        u.status,
        u.role_name,
        u.borrower_type ?? null,
        u.contact_number ?? null,
        u.qr_token ?? null
      );
    }

    db.prepare("DELETE FROM cached_reservations").run();
    const insertRes = db.prepare(`
      INSERT INTO cached_reservations (
        id, requester_id, status, reserved_date, raw_json
      ) VALUES (?, ?, ?, ?, ?)
    `);
    for (const r of snapshot.reservations) {
      insertRes.run(
        r.id,
        r.requester.id,
        r.status,
        r.reserved_date,
        JSON.stringify(r)
      );
    }

    // Preserve unsynced local-only borrowings (id < 0) if any are still Queued
    const queuedCountRow = db
      .prepare(
        "SELECT COUNT(*) as cnt FROM offline_mutation_queue WHERE sync_status = 'Queued'"
      )
      .get<{ cnt: number }>();
    const hasQueued = (queuedCountRow?.cnt ?? 0) > 0;

    if (hasQueued) {
      db.prepare("DELETE FROM cached_active_borrowings WHERE is_local_pending = 0").run();
    } else {
      db.prepare("DELETE FROM cached_active_borrowings").run();
    }

    const insertBor = db.prepare(`
      INSERT OR REPLACE INTO cached_active_borrowings (
        id, borrower_user_id, walk_in_borrower_id, status, due_at, is_local_pending, raw_json
      ) VALUES (?, ?, ?, ?, ?, 0, ?)
    `);
    for (const b of snapshot.active_borrowings) {
      insertBor.run(
        b.id,
        b.borrower_user_id ?? null,
        b.walk_in_borrower_id ?? null,
        b.status,
        b.due_at,
        JSON.stringify(b)
      );
    }

    setMeta(db, "last_synced_at", snapshot.synced_at_iso || new Date().toISOString());
    if (snapshot.active_term !== undefined) {
      setMeta(db, "active_term", snapshot.active_term);
    }
    if (typeof snapshot.pending_csr_reservations_count === "number") {
      setMeta(
        db,
        "pending_csr_reservations_count",
        snapshot.pending_csr_reservations_count
      );
    }
    if (Array.isArray(snapshot.recent_sync_logs)) {
      setMeta(db, "recent_sync_logs", snapshot.recent_sync_logs);
    }
  });

  run();
}

export function listInventoryFromSqlite(): InventoryItem[] {
  const rows = getDb()
    .prepare(
      `SELECT id, sku_code, item_name, category, is_disposable,
              total_quantity, available_quantity, min_stock_threshold,
              condition_status, calibration_due_at, image_url, raw_json
       FROM cached_inventory
       ORDER BY category ASC, item_name ASC`
    )
    .all<{
      id: number;
      sku_code: string;
      item_name: string;
      category: string;
      is_disposable: number;
      total_quantity: number;
      available_quantity: number;
      min_stock_threshold: number;
      condition_status: InventoryItem["condition_status"];
      calibration_due_at: string | null;
      image_url: string | null;
      raw_json: string;
    }>();

  return rows.map((r) => {
    const parsed = JSON.parse(r.raw_json) as InventoryItem;
    return {
      ...parsed,
      id: r.id,
      sku_code: r.sku_code,
      item_name: r.item_name,
      category: r.category,
      is_disposable: Boolean(r.is_disposable),
      total_quantity: r.total_quantity,
      available_quantity: r.available_quantity,
      min_stock_threshold: r.min_stock_threshold,
      condition_status: r.condition_status,
      calibration_due_at: r.calibration_due_at,
      image_url: r.image_url,
    };
  });
}

export function listProceduresFromSqlite(): CachedProcedureRecord[] {
  const rows = getDb()
    .prepare(
      `SELECT id, procedure_name, description, target_year_level, target_trimester, equipment_json
       FROM cached_procedures
       ORDER BY target_year_level ASC, procedure_name ASC`
    )
    .all<{
      id: number;
      procedure_name: string;
      description: string;
      target_year_level: number;
      target_trimester: number;
      equipment_json: string;
    }>();

  return rows.map((r) => ({
    id: r.id,
    procedure_name: r.procedure_name,
    description: r.description,
    target_year_level: r.target_year_level,
    target_trimester: r.target_trimester,
    equipment: JSON.parse(r.equipment_json) as Array<{
      item_id: number;
      standard_quantity: number;
    }>,
  }));
}

function mapCachedUserRow(r: {
  id: string;
  kind: string;
  numeric_id: number;
  id_number: string;
  full_name: string;
  email: string | null;
  year_level: number | null;
  department: string | null;
  status: string;
  role_name: string;
  borrower_type: string | null;
  contact_number: string | null;
  qr_token: string | null;
  qr_consumed_offline: number;
}): CachedUserRecord {
  return {
    id: r.id,
    kind: r.kind === "walk_in" ? "walk_in" : "user",
    numeric_id: r.numeric_id,
    id_number: r.id_number,
    full_name: r.full_name,
    email: r.email,
    year_level: r.year_level,
    department: r.department,
    status: r.status as CachedUserRecord["status"],
    role_name: r.role_name as CachedUserRecord["role_name"],
    borrower_type: (r.borrower_type as CachedUserRecord["borrower_type"]) ?? undefined,
    contact_number: r.contact_number ?? undefined,
    qr_token: r.qr_token ?? undefined,
    qr_consumed_offline: Boolean(r.qr_consumed_offline),
  };
}

export function listWalkInsFromSqlite(): WalkInBorrowerOption[] {
  const rows = getDb()
    .prepare(
      `SELECT id, kind, numeric_id, id_number, full_name, email, year_level,
              department, status, role_name, borrower_type, contact_number,
              qr_token, qr_consumed_offline
       FROM cached_users
       WHERE kind = 'walk_in'
       ORDER BY full_name ASC`
    )
    .all<Parameters<typeof mapCachedUserRow>[0]>();

  const borrowings = listBorrowingsFromSqlite();
  const activeByWalkIn = new Map<number, number>();
  for (const b of borrowings) {
    if (
      b.walk_in_borrower_id &&
      (b.status === "Borrowed" || b.status === "Overdue")
    ) {
      activeByWalkIn.set(
        b.walk_in_borrower_id,
        (activeByWalkIn.get(b.walk_in_borrower_id) ?? 0) + 1
      );
    }
  }

  return rows.map((r) => ({
    id: r.numeric_id,
    id_number: r.id_number,
    full_name: r.full_name,
    borrower_type:
      (r.borrower_type as WalkInBorrowerOption["borrower_type"]) ?? "Faculty",
    department: r.department ?? "",
    contact_number: r.contact_number ?? "",
    status: r.status === "Clearance Freeze" ? "Clearance Freeze" : "Active",
    active_borrowing_count: activeByWalkIn.get(r.numeric_id) ?? 0,
  }));
}

export function listReservationsFromSqlite(): ReservationRecord[] {
  const rows = getDb()
    .prepare(
      `SELECT raw_json FROM cached_reservations
       ORDER BY id DESC`
    )
    .all<{ raw_json: string }>();

  return rows.map((r) => JSON.parse(r.raw_json) as ReservationRecord);
}

export function saveReservationsToSqlite(rows: ReservationRecord[]): void {
  const db = getDb();
  const run = db.transaction(() => {
    db.prepare("DELETE FROM cached_reservations").run();
    const insertRes = db.prepare(`
      INSERT INTO cached_reservations (
        id, requester_id, status, reserved_date, raw_json
      ) VALUES (?, ?, ?, ?, ?)
    `);
    let pendingCsr = 0;
    for (const r of rows) {
      if (r.status === "Pending CSR Review" || r.status === "Appealed") {
        pendingCsr += 1;
      }
      insertRes.run(
        r.id,
        r.requester.id,
        r.status,
        r.reserved_date,
        JSON.stringify(r)
      );
    }
    setMeta(db, "pending_csr_reservations_count", pendingCsr);
  });
  run();
}

export function listBorrowingsFromSqlite(): BorrowingTransactionRecord[] {
  const rows = getDb()
    .prepare(
      `SELECT raw_json FROM cached_active_borrowings
       ORDER BY is_local_pending DESC, id DESC`
    )
    .all<{ raw_json: string }>();

  const nowMs = Date.now();
  return rows.map((r) => {
    const tx = JSON.parse(r.raw_json) as BorrowingTransactionRecord;
    const dueMs = new Date(tx.due_at).getTime();
    const computedOverdue =
      tx.status === "Overdue" ||
      (tx.status === "Borrowed" && !Number.isNaN(dueMs) && dueMs < nowMs);
    return {
      ...tx,
      status: computedOverdue && tx.status === "Borrowed" ? "Overdue" : tx.status,
      is_overdue: computedOverdue,
    };
  });
}

export function getBorrowingByIdFromSqlite(
  borrowingId: number
): BorrowingTransactionRecord | null {
  const row = getDb()
    .prepare("SELECT raw_json FROM cached_active_borrowings WHERE id = ?")
    .get<{ raw_json: string }>(borrowingId);
  if (!row) return null;
  return JSON.parse(row.raw_json) as BorrowingTransactionRecord;
}

function getManilaDateKey(dateInput: Date | string): string {
  const dt = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(dt.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
  }).format(dt);
}

export function getCounterMetricsFromSqlite(
  existingRows?: BorrowingTransactionRecord[]
): CounterLogbookMetrics {
  const db = getDb();
  const rows = existingRows ?? listBorrowingsFromSqlite();
  const todayKey = getManilaDateKey(new Date());

  const frozenCount =
    db
      .prepare(
        "SELECT COUNT(*) as cnt FROM cached_users WHERE status = 'Clearance Freeze'"
      )
      .get<{ cnt: number }>()?.cnt ?? 0;

  const approvedPickupsCount =
    db
      .prepare(
        "SELECT COUNT(*) as cnt FROM cached_reservations WHERE status = 'Approved'"
      )
      .get<{ cnt: number }>()?.cnt ?? 0;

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

  return {
    active_borrowings: activeBorrowings,
    active_units_out: activeUnitsOut,
    overdue_returns: overdueReturns,
    clearance_freezes: frozenCount,
    pending_csr_pickups: approvedPickupsCount,
    released_today: releasedToday,
    damaged_holds: damagedHolds,
  };
}

export function listClearanceHoldsFromSqlite(
  existingRows?: BorrowingTransactionRecord[]
): ClearanceHoldRecord[] {
  const rows = existingRows ?? listBorrowingsFromSqlite();
  const frozenRows = getDb()
    .prepare(
      `SELECT id, kind, numeric_id, id_number, full_name, email, year_level,
              department, status, role_name, borrower_type, contact_number,
              qr_token, qr_consumed_offline
       FROM cached_users
       WHERE status = 'Clearance Freeze'
       ORDER BY full_name ASC`
    )
    .all<Parameters<typeof mapCachedUserRow>[0]>();

  return frozenRows.map((u) => {
    const isWalkIn = u.kind === "walk_in";
    const related = rows.filter((tx) => {
      const matchOwner = isWalkIn
        ? tx.walk_in_borrower_id === u.numeric_id
        : tx.borrower_user_id === u.numeric_id;
      return (
        matchOwner &&
        (tx.status === "Overdue" ||
          tx.status === "Damaged Hold" ||
          tx.total_damaged_quantity > 0)
      );
    });

    const roleLabel = isWalkIn
      ? `Walk-In · ${u.borrower_type ?? "Faculty"}`
      : u.role_name === "Nursing Student" && u.year_level
        ? `Nursing Student · Level ${u.year_level}`
        : u.role_name;

    return {
      key: u.id,
      target_type: isWalkIn ? "walk_in" : "user",
      target_id: u.numeric_id,
      id_number: u.id_number,
      full_name: u.full_name,
      role_label: roleLabel,
      department: u.department,
      year_level: u.year_level,
      contact_info: isWalkIn ? u.contact_number ?? "" : u.email ?? "",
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
}

export function getLayoutSummaryFromSqlite(): {
  activeTerm: CachedActiveTermSummary | null;
  lowStockCount: number;
  pendingReservationsCount: number;
  pendingReturnsCount: number;
} {
  const db = getDb();
  const activeTerm = getActiveTermFromSqlite();
  const lowStockCount =
    db
      .prepare(
        "SELECT COUNT(*) as cnt FROM cached_inventory WHERE available_quantity <= min_stock_threshold"
      )
      .get<{ cnt: number }>()?.cnt ?? 0;

  const pendingReservationsCount =
    db
      .prepare(
        "SELECT COUNT(*) as cnt FROM cached_reservations WHERE status IN ('Pending CSR Review', 'Appealed')"
      )
      .get<{ cnt: number }>()?.cnt ??
    getMeta<number>("pending_csr_reservations_count") ??
    0;

  const borrowings = listBorrowingsFromSqlite();
  const pendingReturnsCount = borrowings.filter(
    (b) => b.status === "Overdue" || b.status === "Damaged Hold"
  ).length;

  return {
    activeTerm,
    lowStockCount,
    pendingReservationsCount,
    pendingReturnsCount,
  };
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

export function lookupBorrowerFromSqlite(rawQuery: string): CounterLookupResult {
  const parsed = parseBorrowerQrPayload(rawQuery);
  const db = getDb();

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

  const registeredUsers = db
    .prepare(
      `SELECT id, kind, numeric_id, id_number, full_name, email, year_level,
              department, status, role_name, borrower_type, contact_number,
              qr_token, qr_consumed_offline
       FROM cached_users
       WHERE kind = 'user'`
    )
    .all<Parameters<typeof mapCachedUserRow>[0]>()
    .map(mapCachedUserRow);

  const cachedReservations = db
    .prepare("SELECT raw_json FROM cached_reservations")
    .all<{ raw_json: string }>()
    .map((r) => JSON.parse(r.raw_json) as ReservationRecord);

  const cachedBorrowings = listBorrowingsFromSqlite();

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

  let matchedUser: CounterBorrowerSummary | null = null;
  let suggestedReservationId: number | null = null;
  let candidateMatches: CounterBorrowerSummary[] = [];

  if (parsed.kind === "reservation_code") {
    suggestedReservationId = parsed.reservationId;
    const resHit = cachedReservations.find((r) => r.id === parsed.reservationId);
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
    (b) =>
      b.borrower_user_id === matchedUser!.id &&
      (b.status === "Borrowed" || b.status === "Overdue")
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
}

export function enqueueCheckoutInSqlite(
  input: OfflineCheckoutData,
  custodian: AuthenticatedUser
): {
  mutationId: string;
  borrowing: BorrowingTransactionRecord;
} {
  const db = getDb();
  const mutationId = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  const run = db.transaction(() => {
    const qtyByItem = new Map<number, number>();
    for (const entry of input.items) {
      qtyByItem.set(
        entry.item_id,
        (qtyByItem.get(entry.item_id) ?? 0) + entry.quantity
      );
    }

    let borrowerUser: CachedUserRecord | null = null;
    if (input.borrower_id) {
      const row = db
        .prepare(
          `SELECT id, kind, numeric_id, id_number, full_name, email, year_level,
                  department, status, role_name, borrower_type, contact_number,
                  qr_token, qr_consumed_offline
           FROM cached_users
           WHERE kind = 'user' AND numeric_id = ?`
        )
        .get<Parameters<typeof mapCachedUserRow>[0]>(input.borrower_id);
      if (!row) {
        throw new DesktopSqliteError("Registered borrower not found in offline copy.", 404);
      }
      borrowerUser = mapCachedUserRow(row);
      if (borrowerUser.status === "Clearance Freeze") {
        throw new DesktopSqliteError(
          `Checkout blocked: ${borrowerUser.full_name} has an active Clearance Freeze.`,
          409
        );
      }
      if (borrowerUser.status !== "Active") {
        throw new DesktopSqliteError(
          `Checkout blocked: ${borrowerUser.full_name}'s account is currently ${borrowerUser.status}.`,
          409
        );
      }
    } else if (input.walk_in_borrower_id) {
      const row = db
        .prepare(
          `SELECT id, kind, numeric_id, id_number, full_name, email, year_level,
                  department, status, role_name, borrower_type, contact_number,
                  qr_token, qr_consumed_offline
           FROM cached_users
           WHERE kind = 'walk_in' AND numeric_id = ?`
        )
        .get<Parameters<typeof mapCachedUserRow>[0]>(input.walk_in_borrower_id);
      if (!row) {
        throw new DesktopSqliteError("Walk-in Borrower not found in offline copy.", 404);
      }
      borrowerUser = mapCachedUserRow(row);
      if (borrowerUser.status === "Clearance Freeze") {
        throw new DesktopSqliteError(
          `Checkout blocked: ${borrowerUser.full_name} has an active Clearance Freeze.`,
          409
        );
      }
    } else {
      throw new DesktopSqliteError("Select a borrower before releasing equipment.", 400);
    }

    if (input.reservation_id) {
      const resRow = db
        .prepare("SELECT requester_id, status FROM cached_reservations WHERE id = ?")
        .get<{ requester_id: number; status: string }>(input.reservation_id);
      if (!resRow || resRow.status !== "Approved") {
        throw new DesktopSqliteError(
          "This reservation is no longer available for counter release.",
          409
        );
      }
      if (resRow.requester_id !== input.borrower_id) {
        throw new DesktopSqliteError(
          "Linked reservation does not belong to the selected borrower.",
          409
        );
      }
    }

    const borrowingItems: BorrowingItemRecord[] = [];
    let allDisposable = true;
    let totalUnits = 0;

    const nextLocalId = (getMeta<number>("next_local_borrowing_id") ?? -1);
    setMeta(db, "next_local_borrowing_id", nextLocalId - 1);

    let localItemIndex = 1;
    for (const [itemId, qty] of Array.from(qtyByItem.entries())) {
      const invRow = db
        .prepare("SELECT * FROM cached_inventory WHERE id = ?")
        .get<{
          id: number;
          sku_code: string;
          item_name: string;
          category: string;
          is_disposable: number;
          total_quantity: number;
          available_quantity: number;
          condition_status: InventoryItem["condition_status"];
          raw_json: string;
        }>(itemId);

      if (!invRow) {
        throw new DesktopSqliteError(
          "One or more selected equipment items were not found in inventory.",
          400
        );
      }
      if (invRow.condition_status !== "Available") {
        throw new DesktopSqliteError(
          `${invRow.item_name} (${invRow.sku_code}) is currently marked ${invRow.condition_status} and cannot be released.`,
          409
        );
      }
      if (invRow.available_quantity < qty) {
        throw new DesktopSqliteError(
          `Insufficient stock for ${invRow.item_name} (${invRow.sku_code}): requested ${qty}, available ${invRow.available_quantity}.`,
          409
        );
      }

      const isDisposable = Boolean(invRow.is_disposable);
      if (!isDisposable) allDisposable = false;
      totalUnits += qty;

      const nextAvail = Math.max(0, invRow.available_quantity - qty);
      const nextTotal = isDisposable
        ? Math.max(0, invRow.total_quantity - qty)
        : invRow.total_quantity;
      const parsedRaw = JSON.parse(invRow.raw_json) as InventoryItem;
      const updatedRaw = {
        ...parsedRaw,
        available_quantity: nextAvail,
        total_quantity: nextTotal,
      };

      db.prepare(
        `UPDATE cached_inventory
         SET available_quantity = ?, total_quantity = ?, raw_json = ?
         WHERE id = ?`
      ).run(nextAvail, nextTotal, JSON.stringify(updatedRaw), itemId);

      borrowingItems.push({
        id: nextLocalId * 1000 - localItemIndex,
        borrowing_id: nextLocalId,
        item_id: itemId,
        sku_code: invRow.sku_code,
        item_name: invRow.item_name,
        category: invRow.category,
        is_disposable: isDisposable,
        quantity: qty,
        available_quantity: nextAvail,
        total_quantity: nextTotal,
        return_condition: isDisposable ? "Consumed" : null,
        damaged_quantity: 0,
        condition_notes: null,
      });
      localItemIndex += 1;
    }

    if (input.reservation_id) {
      const existingRes = db
        .prepare("SELECT raw_json FROM cached_reservations WHERE id = ?")
        .get<{ raw_json: string }>(input.reservation_id);
      if (existingRes) {
        const parsedRes = JSON.parse(existingRes.raw_json) as ReservationRecord;
        const fulfilledRes: ReservationRecord = {
          ...parsedRes,
          status: "Fulfilled",
        };
        db.prepare(
          "UPDATE cached_reservations SET status = 'Fulfilled', raw_json = ? WHERE id = ?"
        ).run(JSON.stringify(fulfilledRes), input.reservation_id);
      }
    }

    if (input.borrower_id) {
      db.prepare(
        "UPDATE cached_users SET qr_consumed_offline = 1 WHERE kind = 'user' AND numeric_id = ?"
      ).run(input.borrower_id);
    }

    let procedureName: string | null = null;
    if (input.procedure_id) {
      const procRow = db
        .prepare("SELECT procedure_name FROM cached_procedures WHERE id = ?")
        .get<{ procedure_name: string }>(input.procedure_id);
      procedureName = procRow?.procedure_name ?? null;
    }

    const summary = `Release ${totalUnits} unit${totalUnits === 1 ? "" : "s"} to ${borrowerUser.full_name}`;
    db.prepare(
      `INSERT INTO offline_mutation_queue (
        client_mutation_id, action_type, created_at, summary, payload_json, sync_status, error_note, attempts, synced_at
      ) VALUES (?, 'CHECKOUT', ?, ?, ?, 'Queued', NULL, 0, NULL)`
    ).run(mutationId, nowIso, summary, JSON.stringify(input));

    const localCode = `#BR-LOCAL-${String(Math.abs(nextLocalId)).padStart(3, "0")}`;
    const syntheticTx: BorrowingTransactionRecord = {
      id: nextLocalId,
      code: localCode,
      reservation_id: input.reservation_id ?? null,
      reservation_code: input.reservation_id
        ? `#RES-${String(input.reservation_id).padStart(4, "0")}`
        : null,
      borrower_type: borrowerUser.role_name,
      borrower_user_id: input.borrower_id ?? null,
      walk_in_borrower_id: input.walk_in_borrower_id ?? null,
      borrower_name: borrowerUser.full_name,
      borrower_id_number: borrowerUser.id_number,
      borrower_email: borrowerUser.email,
      borrower_department: borrowerUser.department,
      borrower_year_level: borrowerUser.year_level,
      borrower_status: borrowerUser.status,
      walk_in_category: borrowerUser.borrower_type ?? null,
      walk_in_contact: borrowerUser.contact_number ?? null,
      processed_by_id: custodian.id,
      processed_by_name: custodian.full_name,
      procedure_id: input.procedure_id ?? null,
      procedure_name: procedureName,
      status: allDisposable ? "Returned" : "Borrowed",
      borrowed_at: nowIso,
      due_at: input.due_at,
      returned_at: allDisposable ? nowIso : null,
      is_overdue: false,
      items: borrowingItems,
      total_quantity: totalUnits,
      total_damaged_quantity: 0,
    };

    db.prepare(
      `INSERT INTO cached_active_borrowings (
        id, borrower_user_id, walk_in_borrower_id, status, due_at, is_local_pending, raw_json
      ) VALUES (?, ?, ?, ?, ?, 1, ?)`
    ).run(
      syntheticTx.id,
      syntheticTx.borrower_user_id,
      syntheticTx.walk_in_borrower_id,
      syntheticTx.status,
      syntheticTx.due_at,
      JSON.stringify(syntheticTx)
    );

    return { mutationId, borrowing: syntheticTx };
  });

  return run();
}

export function enqueueReturnInSqlite(
  borrowingId: number,
  input: Omit<OfflineReturnInspectionData, "borrowing_id">
): {
  mutationId: string;
  borrowing: BorrowingTransactionRecord;
  freezeApplied: boolean;
  restockedTotal: number;
} {
  if (borrowingId <= 0) {
    throw new DesktopSqliteError(
      "This checkout was recorded offline and has not synced yet. Connect to the internet to sync before recording its return.",
      409
    );
  }

  const db = getDb();
  const mutationId = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  const run = db.transaction(() => {
    const row = db
      .prepare("SELECT raw_json FROM cached_active_borrowings WHERE id = ?")
      .get<{ raw_json: string }>(borrowingId);
    if (!row) {
      throw new DesktopSqliteError("Borrowing transaction not found.", 404);
    }

    const tx = JSON.parse(row.raw_json) as BorrowingTransactionRecord;
    if (tx.status === "Returned" || tx.status === "Damaged Hold") {
      throw new DesktopSqliteError(
        `Transaction ${tx.code} has already been processed (${tx.status}).`,
        409
      );
    }

    const inspectionMap = new Map(
      input.items.map((i) => [i.borrowing_item_id, i])
    );

    let hasDamageOrLoss = false;
    let restockedTotal = 0;

    const updatedItems = tx.items.map((item) => {
      if (item.is_disposable && item.return_condition === "Consumed") {
        return item;
      }
      const grade = inspectionMap.get(item.id);
      if (!grade) {
        throw new DesktopSqliteError(
          `Condition inspection is missing for ${item.item_name}.`,
          400
        );
      }
      const damagedQty =
        grade.return_condition === "Damaged" ||
        grade.return_condition === "Lost"
          ? grade.damaged_quantity
          : 0;
      if (damagedQty > item.quantity) {
        throw new DesktopSqliteError(
          `Damaged quantity exceeds borrowed quantity for ${item.item_name}.`,
          400
        );
      }

      let restockQty = 0;
      if (item.is_disposable) {
        restockQty =
          grade.return_condition === "Good" ||
          grade.return_condition === "Available"
            ? item.quantity
            : 0;
      } else if (
        grade.return_condition === "Good" ||
        grade.return_condition === "Minor Wear" ||
        grade.return_condition === "Available"
      ) {
        restockQty = item.quantity;
      } else if (grade.return_condition === "Under Calibration") {
        restockQty = 0;
      } else {
        restockQty = Math.max(0, item.quantity - damagedQty);
      }

      if (
        grade.return_condition === "Damaged" ||
        grade.return_condition === "Lost"
      ) {
        hasDamageOrLoss = true;
      }

      if (restockQty > 0) {
        const invRow = db
          .prepare(
            "SELECT available_quantity, total_quantity, raw_json FROM cached_inventory WHERE id = ?"
          )
          .get<{
            available_quantity: number;
            total_quantity: number;
            raw_json: string;
          }>(item.item_id);
        if (invRow) {
          const nextAvail = Math.min(
            invRow.total_quantity,
            invRow.available_quantity + restockQty
          );
          const parsedRaw = JSON.parse(invRow.raw_json) as InventoryItem;
          db.prepare(
            "UPDATE cached_inventory SET available_quantity = ?, raw_json = ? WHERE id = ?"
          ).run(
            nextAvail,
            JSON.stringify({ ...parsedRaw, available_quantity: nextAvail }),
            item.item_id
          );
        }
        restockedTotal += restockQty;
      }

      return {
        ...item,
        return_condition: grade.return_condition,
        damaged_quantity: damagedQty,
        condition_notes: grade.condition_notes ?? null,
      };
    });

    const isOverdue =
      tx.status === "Overdue" || new Date(nowIso) > new Date(tx.due_at);
    const finalStatus = hasDamageOrLoss ? "Damaged Hold" : "Returned";
    const freezeApplied =
      hasDamageOrLoss || (isOverdue && input.flag_overdue_freeze);

    const updatedTx: BorrowingTransactionRecord = {
      ...tx,
      status: finalStatus,
      returned_at: nowIso,
      items: updatedItems,
      total_damaged_quantity: updatedItems.reduce(
        (sum, i) => sum + i.damaged_quantity,
        0
      ),
    };

    db.prepare(
      "UPDATE cached_active_borrowings SET status = ?, raw_json = ? WHERE id = ?"
    ).run(finalStatus, JSON.stringify(updatedTx), borrowingId);

    if (tx.borrower_user_id) {
      db.prepare(
        "UPDATE cached_users SET qr_consumed_offline = 1 WHERE kind = 'user' AND numeric_id = ?"
      ).run(tx.borrower_user_id);
      if (freezeApplied) {
        db.prepare(
          "UPDATE cached_users SET status = 'Clearance Freeze' WHERE kind = 'user' AND numeric_id = ?"
        ).run(tx.borrower_user_id);
      }
    } else if (tx.walk_in_borrower_id && freezeApplied) {
      db.prepare(
        "UPDATE cached_users SET status = 'Clearance Freeze' WHERE kind = 'walk_in' AND numeric_id = ?"
      ).run(tx.walk_in_borrower_id);
    }

    const fullPayload: OfflineReturnInspectionData = {
      borrowing_id: borrowingId,
      items: input.items,
      flag_overdue_freeze: input.flag_overdue_freeze,
    };

    const summary = `Return inspection for ${tx.code} (${tx.borrower_name})`;
    db.prepare(
      `INSERT INTO offline_mutation_queue (
        client_mutation_id, action_type, created_at, summary, payload_json, sync_status, error_note, attempts, synced_at
      ) VALUES (?, 'RETURN_INSPECTION', ?, ?, ?, 'Queued', NULL, 0, NULL)`
    ).run(mutationId, nowIso, summary, JSON.stringify(fullPayload));

    return {
      mutationId,
      borrowing: updatedTx,
      freezeApplied,
      restockedTotal,
    };
  });

  return run();
}

export function listQueuedMutationsFromSqlite(): OfflineMutationEntry[] {
  const rows = getDb()
    .prepare(
      `SELECT client_mutation_id, action_type, created_at, summary, payload_json,
              sync_status, error_note, attempts, synced_at
       FROM offline_mutation_queue
       WHERE sync_status != 'Synced'
       ORDER BY created_at ASC`
    )
    .all<{
      client_mutation_id: string;
      action_type: "CHECKOUT" | "RETURN_INSPECTION";
      created_at: string;
      summary: string;
      payload_json: string;
      sync_status: "Queued" | "Conflict Flagged" | "Failed";
      error_note: string | null;
      attempts: number;
      synced_at: string | null;
    }>();

  return rows.map((r) => {
    const data = JSON.parse(r.payload_json);
    if (r.action_type === "CHECKOUT") {
      return {
        client_mutation_id: r.client_mutation_id,
        action_type: "CHECKOUT" as const,
        created_at: r.created_at,
        summary: r.summary,
        sync_status: r.sync_status,
        error_note: r.error_note,
        attempts: r.attempts,
        synced_at: r.synced_at,
        data: data as OfflineCheckoutData,
      };
    }
    return {
      client_mutation_id: r.client_mutation_id,
      action_type: "RETURN_INSPECTION" as const,
      created_at: r.created_at,
      summary: r.summary,
      sync_status: r.sync_status,
      error_note: r.error_note,
      attempts: r.attempts,
      synced_at: r.synced_at,
      data: data as OfflineReturnInspectionData,
    };
  });
}

export function countPendingMutationsFromSqlite(): {
  queued: number;
  conflicts: number;
  total: number;
} {
  const rows = getDb()
    .prepare(
      `SELECT sync_status, COUNT(*) as cnt
       FROM offline_mutation_queue
       WHERE sync_status != 'Synced'
       GROUP BY sync_status`
    )
    .all<{ sync_status: string; cnt: number }>();

  let queued = 0;
  let conflicts = 0;
  for (const r of rows) {
    if (r.sync_status === "Queued") queued += r.cnt;
    else conflicts += r.cnt;
  }
  return { queued, conflicts, total: queued + conflicts };
}

export function updateMutationSyncResult(params: {
  clientMutationId: string;
  syncStatus: "Synced" | "Conflict Flagged" | "Failed";
  errorNote: string | null;
}): void {
  const nowIso = new Date().toISOString();
  getDb()
    .prepare(
      `UPDATE offline_mutation_queue
       SET sync_status = ?,
           error_note = ?,
           attempts = attempts + 1,
           synced_at = CASE WHEN ? = 'Synced' THEN ? ELSE synced_at END
       WHERE client_mutation_id = ?`
    )
    .run(
      params.syncStatus,
      params.errorNote,
      params.syncStatus,
      nowIso,
      params.clientMutationId
    );
}

export function removeQueuedMutationFromSqlite(clientMutationId: string): void {
  getDb()
    .prepare("DELETE FROM offline_mutation_queue WHERE client_mutation_id = ?")
    .run(clientMutationId);
}

export function getSyncPageDataFromSqlite(): {
  logs: SyncAuditLogDto[];
  counts: { synced: number; conflict: number; failed: number };
  queuedItems: OfflineMutationEntry[];
  lastSyncedAt: string | null;
} {
  const logs = getMeta<SyncAuditLogDto[]>("recent_sync_logs") ?? [];
  let synced = 0;
  let conflict = 0;
  let failed = 0;
  for (const log of logs) {
    if (log.sync_status === "Synced") synced += 1;
    else if (log.sync_status === "Conflict Flagged") conflict += 1;
    else failed += 1;
  }

  return {
    logs,
    counts: { synced, conflict, failed },
    queuedItems: listQueuedMutationsFromSqlite(),
    lastSyncedAt: getLastSyncedAtFromSqlite(),
  };
}
