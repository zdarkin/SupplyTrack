import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import {
  academicTerms,
  clinicalProcedures,
  db,
  inventoryItems,
  procedureEquipment,
  reservationItems,
  reservations,
  roles,
  users,
  type AcademicTerm,
  type InventoryItem,
} from "@/db";
import type { AuthenticatedUser } from "@/lib/auth/server";
import type { RoleName } from "@/lib/auth/session";
import { RESERVATION_TIME_SLOTS } from "@/lib/reservations-shared";
import { expireUnclaimedApprovedReservations } from "@/lib/reservation-expiration";

export { RESERVATION_TIME_SLOTS };

export function getLocalTodayIso(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
  }).format(new Date());
}

export function getLocalTomorrowIso(): string {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
  }).format(tomorrow);
}

export function formatReservationCode(id: number): string {
  return `#RES-${String(id).padStart(4, "0")}`;
}

export interface VerifiedInstructorOption {
  id: number;
  id_number: string;
  full_name: string;
  email: string;
  department: string | null;
}

export interface CatalogProcedureItem {
  id: number;
  item_id: number;
  sku_code: string;
  item_name: string;
  category: string;
  is_disposable: boolean;
  standard_quantity: number;
  available_quantity: number;
  total_quantity: number;
  condition_status: InventoryItem["condition_status"];
}

export interface CatalogProcedureBundle {
  id: number;
  procedure_name: string;
  description: string;
  target_year_level: number;
  target_trimester: number;
  matches_default_curriculum: boolean;
  all_items_in_stock: boolean;
  equipment: CatalogProcedureItem[];
}

export interface BorrowerCatalogResponse {
  activeTerm: AcademicTerm | null;
  procedures: CatalogProcedureBundle[];
  totalProcedureCount: number;
  inventory: InventoryItem[];
  categories: string[];
  instructors: VerifiedInstructorOption[];
  userLevel: number | null;
}

export interface ReservationItemWithStock {
  id: number;
  item_id: number;
  sku_code: string;
  item_name: string;
  category: string;
  is_disposable: boolean;
  quantity: number;
  available_quantity: number;
  total_quantity: number;
  condition_status: InventoryItem["condition_status"];
  committed_same_day: number;
  projected_available: number;
  sufficient: boolean;
}

export interface ReservationRecord {
  id: number;
  code: string;
  request_type: "Student" | "Clinical Instructor";
  status:
    | "Pending CI Review"
    | "CI Declined"
    | "Pending CSR Review"
    | "CSR Declined"
    | "Appealed"
    | "Approved"
    | "Fulfilled"
    | "Cancelled"
    | "Expired";
  class_section: string | null;
  request_notes: string | null;
  reserved_date: string;
  return_date: string | null;
  return_time: string | null;
  time_slot: string;
  ci_remarks: string | null;
  ci_reviewed_at: string | null;
  csr_remarks: string | null;
  csr_reviewed_at: string | null;
  decline_reason: string | null;
  decline_context: string | null;
  declined_by_role: "Clinical Instructor" | "CSR Custodian" | null;
  declined_by: {
    id: number;
    full_name: string;
  } | null;
  appeal_message: string | null;
  appealed_at: string | null;
  created_at: string;
  requester: {
    id: number;
    id_number: string;
    full_name: string;
    email: string;
    year_level: number | null;
    department: string | null;
    status: "Active" | "Clearance Freeze" | "Inactive";
  };
  instructor: {
    id: number;
    id_number: string;
    full_name: string;
    email: string;
  } | null;
  approved_by: {
    id: number;
    full_name: string;
  } | null;
  term: {
    id: number;
    school_year: string;
    trimester: number;
  };
  procedure: {
    id: number;
    procedure_name: string;
    target_year_level: number;
    target_trimester: number;
  } | null;
  items: ReservationItemWithStock[];
  total_quantity: number;
  stock_sufficient: boolean;
  shortfall_count: number;
}

export interface CsrReservationCounts {
  pending_csr: number;
  waiting_ci: number;
  appealed: number;
  approved: number;
  declined: number;
  total: number;
}

export async function getActiveAcademicTerm(): Promise<AcademicTerm | null> {
  const [term] = await db
    .select()
    .from(academicTerms)
    .where(eq(academicTerms.is_active, true))
    .limit(1);
  return term ?? null;
}

export async function getVerifiedInstructors(): Promise<
  VerifiedInstructorOption[]
> {
  return db
    .select({
      id: users.id,
      id_number: users.id_number,
      full_name: users.full_name,
      email: users.email,
      department: users.department,
    })
    .from(users)
    .innerJoin(roles, eq(users.role_id, roles.id))
    .where(
      and(eq(roles.role_name, "Clinical Instructor"), eq(users.status, "Active"))
    )
    .orderBy(asc(users.full_name));
}

export async function getBorrowerCatalog(
  user: AuthenticatedUser,
  scope: "default" | "all" = "default"
): Promise<BorrowerCatalogResponse> {
  const [activeTerm, inventory, procedureRows, equipmentRows, instructors] =
    await Promise.all([
      getActiveAcademicTerm(),
      db
        .select()
        .from(inventoryItems)
        .orderBy(asc(inventoryItems.category), asc(inventoryItems.item_name)),
      db
        .select()
        .from(clinicalProcedures)
        .orderBy(
          asc(clinicalProcedures.target_year_level),
          asc(clinicalProcedures.target_trimester),
          asc(clinicalProcedures.procedure_name)
        ),
      db
        .select({
          id: procedureEquipment.id,
          procedure_id: procedureEquipment.procedure_id,
          item_id: procedureEquipment.item_id,
          standard_quantity: procedureEquipment.standard_quantity,
          sku_code: inventoryItems.sku_code,
          item_name: inventoryItems.item_name,
          category: inventoryItems.category,
          is_disposable: inventoryItems.is_disposable,
          available_quantity: inventoryItems.available_quantity,
          total_quantity: inventoryItems.total_quantity,
          condition_status: inventoryItems.condition_status,
        })
        .from(procedureEquipment)
        .innerJoin(
          inventoryItems,
          eq(procedureEquipment.item_id, inventoryItems.id)
        )
        .orderBy(asc(inventoryItems.sku_code)),
      getVerifiedInstructors(),
    ]);

  const equipmentByProcedure = new Map<number, CatalogProcedureItem[]>();
  for (const row of equipmentRows) {
    const existing = equipmentByProcedure.get(row.procedure_id) ?? [];
    existing.push({
      id: row.id,
      item_id: row.item_id,
      sku_code: row.sku_code,
      item_name: row.item_name,
      category: row.category,
      is_disposable: row.is_disposable,
      standard_quantity: row.standard_quantity,
      available_quantity: row.available_quantity,
      total_quantity: row.total_quantity,
      condition_status: row.condition_status,
    });
    equipmentByProcedure.set(row.procedure_id, existing);
  }

  const defaultLevel = user.year_level ?? 1;
  const defaultTrimester = activeTerm?.trimester ?? 1;

  const allBundles: CatalogProcedureBundle[] = procedureRows.map((proc) => {
    const equipment = equipmentByProcedure.get(proc.id) ?? [];
    const matchesDefault =
      proc.target_year_level === defaultLevel &&
      proc.target_trimester === defaultTrimester;
    const allInStock =
      equipment.length > 0 &&
      equipment.every(
        (eqItem) =>
          eqItem.condition_status === "Available" &&
          eqItem.available_quantity >= eqItem.standard_quantity
      );

    return {
      ...proc,
      matches_default_curriculum: matchesDefault,
      all_items_in_stock: allInStock,
      equipment,
    };
  });

  const filteredBundles =
    user.role === "Nursing Student" && scope === "default"
      ? allBundles.filter((bundle) => bundle.matches_default_curriculum)
      : allBundles;

  const categories = Array.from(
    new Set(inventory.map((item) => item.category))
  ).sort((a, b) => a.localeCompare(b));

  return {
    activeTerm,
    procedures: filteredBundles,
    totalProcedureCount: allBundles.length,
    inventory,
    categories,
    instructors,
    userLevel: user.year_level,
  };
}

export async function listHydratedReservations(options: {
  role: RoleName;
  userId: number;
  reservationId?: number;
}): Promise<ReservationRecord[]> {
  await expireUnclaimedApprovedReservations().catch((err) => {
    console.warn("[SupplyTrack Expiration] Lazy check warning:", err);
  });
  let condition;
  if (options.reservationId !== undefined) {
    condition = eq(reservations.id, options.reservationId);
  } else if (options.role === "Nursing Student") {
    condition = eq(reservations.requester_id, options.userId);
  } else if (options.role === "Clinical Instructor") {
    condition = or(
      eq(reservations.instructor_id, options.userId),
      eq(reservations.requester_id, options.userId)
    );
  }

  const reservationRowsRaw = condition
    ? await db
        .select()
        .from(reservations)
        .where(condition)
        .orderBy(desc(reservations.created_at), desc(reservations.id))
    : await db
        .select()
        .from(reservations)
        .orderBy(desc(reservations.created_at), desc(reservations.id));

  // Enforce strict appeal routing visibility so appealed requests appear ONLY
  // to the specific Clinical Instructor or CSR Custodian who declined them.
  const reservationRows =
    options.reservationId !== undefined
      ? reservationRowsRaw
      : reservationRowsRaw.filter((row) => {
          if (row.status !== "Appealed") {
            return true;
          }
          if (options.role === "Nursing Student") {
            return row.requester_id === options.userId;
          }
          if (options.role === "Clinical Instructor") {
            const declinerId = row.declined_by_id ?? row.instructor_id;
            return (
              row.declined_by_role === "Clinical Instructor" &&
              declinerId === options.userId
            );
          }
          if (options.role === "CSR Custodian") {
            const declinerId = row.declined_by_id ?? row.approved_by_id;
            return (
              row.declined_by_role === "CSR Custodian" &&
              declinerId === options.userId
            );
          }
          return false;
        });

  if (reservationRows.length === 0) {
    return [];
  }

  const reservationIds = reservationRows.map((r) => r.id);
  const userIds = Array.from(
    new Set(
      reservationRows.flatMap((r) =>
        [
          r.requester_id,
          r.instructor_id,
          r.approved_by_id,
          r.declined_by_id,
        ].filter((id): id is number => id !== null)
      )
    )
  );
  const termIds = Array.from(new Set(reservationRows.map((r) => r.term_id)));
  const procedureIds = Array.from(
    new Set(
      reservationRows
        .map((r) => r.procedure_id)
        .filter((id): id is number => id !== null)
    )
  );
  const reservedDates = Array.from(
    new Set(reservationRows.map((r) => r.reserved_date))
  );

  const [userRows, termRows, procedureRows, resItemRows, sameDayApprovedRows] =
    await Promise.all([
      db
        .select({
          id: users.id,
          id_number: users.id_number,
          full_name: users.full_name,
          email: users.email,
          year_level: users.year_level,
          department: users.department,
          status: users.status,
        })
        .from(users)
        .where(inArray(users.id, userIds)),
      db
        .select({
          id: academicTerms.id,
          school_year: academicTerms.school_year,
          trimester: academicTerms.trimester,
        })
        .from(academicTerms)
        .where(inArray(academicTerms.id, termIds)),
      procedureIds.length > 0
        ? db
            .select({
              id: clinicalProcedures.id,
              procedure_name: clinicalProcedures.procedure_name,
              target_year_level: clinicalProcedures.target_year_level,
              target_trimester: clinicalProcedures.target_trimester,
            })
            .from(clinicalProcedures)
            .where(inArray(clinicalProcedures.id, procedureIds))
        : Promise.resolve([]),
      db
        .select({
          id: reservationItems.id,
          reservation_id: reservationItems.reservation_id,
          item_id: reservationItems.item_id,
          quantity: reservationItems.quantity,
          sku_code: inventoryItems.sku_code,
          item_name: inventoryItems.item_name,
          category: inventoryItems.category,
          is_disposable: inventoryItems.is_disposable,
          available_quantity: inventoryItems.available_quantity,
          total_quantity: inventoryItems.total_quantity,
          condition_status: inventoryItems.condition_status,
        })
        .from(reservationItems)
        .innerJoin(
          inventoryItems,
          eq(reservationItems.item_id, inventoryItems.id)
        )
        .where(inArray(reservationItems.reservation_id, reservationIds))
        .orderBy(asc(inventoryItems.sku_code)),
      db
        .select({
          reserved_date: reservations.reserved_date,
          item_id: reservationItems.item_id,
          quantity: reservationItems.quantity,
        })
        .from(reservationItems)
        .innerJoin(
          reservations,
          eq(reservationItems.reservation_id, reservations.id)
        )
        .where(
          and(
            eq(reservations.status, "Approved"),
            inArray(reservations.reserved_date, reservedDates)
          )
        ),
    ]);

  const userMap = new Map(userRows.map((u) => [u.id, u]));
  const termMap = new Map(termRows.map((t) => [t.id, t]));
  const procedureMap = new Map(procedureRows.map((p) => [p.id, p]));

  const approvedByDateItem = new Map<string, number>();
  for (const row of sameDayApprovedRows) {
    const key = `${row.reserved_date}:${row.item_id}`;
    approvedByDateItem.set(
      key,
      (approvedByDateItem.get(key) ?? 0) + row.quantity
    );
  }

  const itemsByReservation = new Map<number, typeof resItemRows>();
  for (const row of resItemRows) {
    const existing = itemsByReservation.get(row.reservation_id) ?? [];
    existing.push(row);
    itemsByReservation.set(row.reservation_id, existing);
  }

  return reservationRows.map((res) => {
    const requester = userMap.get(res.requester_id) ?? {
      id: res.requester_id,
      id_number: "-",
      full_name: "Unknown Requester",
      email: "",
      year_level: null,
      department: null,
      status: "Active" as const,
    };
    const instructor = res.instructor_id
      ? userMap.get(res.instructor_id) ?? null
      : null;
    const approvedBy = res.approved_by_id
      ? userMap.get(res.approved_by_id) ?? null
      : null;
    const declinedBy = res.declined_by_id
      ? userMap.get(res.declined_by_id) ?? null
      : null;
    const term = termMap.get(res.term_id) ?? {
      id: res.term_id,
      school_year: "Unknown",
      trimester: 1,
    };
    const procedure = res.procedure_id
      ? procedureMap.get(res.procedure_id) ?? null
      : null;

    const rawItems = itemsByReservation.get(res.id) ?? [];
    let shortfallCount = 0;
    let totalQuantity = 0;

    const hydratedItems: ReservationItemWithStock[] = rawItems.map((item) => {
      totalQuantity += item.quantity;
      const totalApprovedOnDate =
        approvedByDateItem.get(`${res.reserved_date}:${item.item_id}`) ?? 0;
      const committedSameDay = Math.max(
        0,
        totalApprovedOnDate - (res.status === "Approved" ? item.quantity : 0)
      );
      const projectedAvailable = Math.max(
        0,
        item.available_quantity - committedSameDay
      );
      const sufficient =
        item.condition_status === "Available" &&
        projectedAvailable >= item.quantity;

      if (!sufficient) {
        shortfallCount += 1;
      }

      return {
        id: item.id,
        item_id: item.item_id,
        sku_code: item.sku_code,
        item_name: item.item_name,
        category: item.category,
        is_disposable: item.is_disposable,
        quantity: item.quantity,
        available_quantity: item.available_quantity,
        total_quantity: item.total_quantity,
        condition_status: item.condition_status,
        committed_same_day: committedSameDay,
        projected_available: projectedAvailable,
        sufficient,
      };
    });

    return {
      id: res.id,
      code: formatReservationCode(res.id),
      request_type: res.request_type,
      status: res.status,
      class_section: res.class_section,
      request_notes: res.request_notes ?? null,
      reserved_date: res.reserved_date,
      return_date: res.return_date ?? null,
      return_time: res.return_time ?? null,
      time_slot: res.time_slot,
      ci_remarks: res.ci_remarks,
      ci_reviewed_at: res.ci_reviewed_at ? res.ci_reviewed_at.toISOString() : null,
      csr_remarks: res.csr_remarks,
      csr_reviewed_at: res.csr_reviewed_at
        ? res.csr_reviewed_at.toISOString()
        : null,
      decline_reason: res.decline_reason,
      decline_context: res.decline_context,
      declined_by_role: res.declined_by_role,
      declined_by: declinedBy
        ? {
            id: declinedBy.id,
            full_name: declinedBy.full_name,
          }
        : null,
      appeal_message: res.appeal_message,
      appealed_at: res.appealed_at ? res.appealed_at.toISOString() : null,
      created_at:
        res.created_at instanceof Date
          ? res.created_at.toISOString()
          : String(res.created_at),
      requester: {
        id: requester.id,
        id_number: requester.id_number,
        full_name: requester.full_name,
        email: requester.email,
        year_level: requester.year_level,
        department: requester.department,
        status: requester.status,
      },
      instructor: instructor
        ? {
            id: instructor.id,
            id_number: instructor.id_number,
            full_name: instructor.full_name,
            email: instructor.email,
          }
        : null,
      approved_by: approvedBy
        ? {
            id: approvedBy.id,
            full_name: approvedBy.full_name,
          }
        : null,
      term,
      procedure,
      items: hydratedItems,
      total_quantity: totalQuantity,
      stock_sufficient: shortfallCount === 0,
      shortfall_count: shortfallCount,
    };
  });
}

export function computeCsrReservationCounts(
  rows: ReservationRecord[]
): CsrReservationCounts {
  let pending_csr = 0;
  let waiting_ci = 0;
  let appealed = 0;
  let approved = 0;
  let declined = 0;

  for (const row of rows) {
    if (row.status === "Pending CSR Review") {
      pending_csr += 1;
    } else if (row.status === "Pending CI Review") {
      waiting_ci += 1;
    } else if (row.status === "Appealed") {
      appealed += 1;
    } else if (row.status === "Approved" || row.status === "Fulfilled") {
      approved += 1;
    } else if (
      row.status === "CI Declined" ||
      row.status === "CSR Declined" ||
      row.status === "Cancelled" ||
      row.status === "Expired"
    ) {
      declined += 1;
    }
  }

  return {
    pending_csr,
    waiting_ci,
    appealed,
    approved,
    declined,
    total: rows.length,
  };
}

export async function getPendingCsrReservationsCount(
  userId?: number
): Promise<number> {
  const [pendingRow] = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(reservations)
    .where(eq(reservations.status, "Pending CSR Review"));

  if (!userId) {
    return Number(pendingRow?.count ?? 0);
  }

  const [appealedRow] = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(reservations)
    .where(
      and(
        eq(reservations.status, "Appealed"),
        eq(reservations.declined_by_role, "CSR Custodian"),
        eq(reservations.declined_by_id, userId)
      )
    );

  return Number(pendingRow?.count ?? 0) + Number(appealedRow?.count ?? 0);
}
