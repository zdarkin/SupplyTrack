import { NextResponse } from "next/server";
import { asc, eq, inArray } from "drizzle-orm";
import {
  academicTerms,
  clinicalProcedures,
  db,
  inventoryItems,
  procedureEquipment,
  roles,
  users,
  walkInBorrowers,
} from "@/db";
import { requireRole } from "@/lib/auth/server";
import { listHydratedBorrowings } from "@/lib/borrowings";
import { isDesktopMode } from "@/lib/desktop-mode";
import { getLastSyncedAtFromSqlite } from "@/lib/desktop-sqlite";
import { pullRemoteSnapshotIntoSqlite } from "@/lib/desktop-sync";
import { signBorrowerIdentityQrToken } from "@/lib/qr-hmac";
import { computeBorrowerQrCycleState } from "@/lib/qr-protocol";
import type {
  CachedProcedureRecord,
  CachedUserRecord,
  OfflineSnapshotDto,
} from "@/lib/offline-db";
import { listHydratedReservations } from "@/lib/reservations";
import { listSyncAuditLogDtos } from "@/lib/sync-logs";

export async function GET(request: Request) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  if (isDesktopMode()) {
    const { searchParams } = new URL(request.url);
    if (searchParams.get("refresh") === "1") {
      const pulled = await pullRemoteSnapshotIntoSqlite();
      if (!pulled.ok) {
        return NextResponse.json(
          { error: pulled.error ?? "Unable to update workstation data." },
          { status: pulled.requiresReauth ? 401 : 503 }
        );
      }
      return NextResponse.json({
        ok: true,
        synced_at_iso: pulled.syncedAt ?? getLastSyncedAtFromSqlite(),
      });
    }
    return NextResponse.json({
      ok: true,
      synced_at_iso: getLastSyncedAtFromSqlite(),
    });
  }

  try {
    const [
      inventory,
      proceduresRows,
      procEquipmentRows,
      borrowerUserRows,
      walkInRows,
      allReservations,
      allBorrowings,
      activeTermRows,
      syncLogsData,
    ] = await Promise.all([
      db.select().from(inventoryItems).orderBy(asc(inventoryItems.sku_code)),
      db
        .select()
        .from(clinicalProcedures)
        .orderBy(
          asc(clinicalProcedures.target_year_level),
          asc(clinicalProcedures.target_trimester),
          asc(clinicalProcedures.procedure_name)
        ),
      db.select().from(procedureEquipment),
      db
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
        .where(
          inArray(roles.role_name, ["Nursing Student", "Clinical Instructor"])
        )
        .orderBy(asc(users.full_name)),
      db.select().from(walkInBorrowers).orderBy(asc(walkInBorrowers.full_name)),
      listHydratedReservations({
        role: "CSR Custodian",
        userId: auth.user.id,
      }),
      listHydratedBorrowings(),
      db
        .select({
          school_year: academicTerms.school_year,
          trimester: academicTerms.trimester,
          reservation_intake_open: academicTerms.reservation_intake_open,
        })
        .from(academicTerms)
        .where(eq(academicTerms.is_active, true))
        .limit(1),
      listSyncAuditLogDtos(),
    ]);

    const eqByProc = new Map<
      number,
      Array<{ item_id: number; standard_quantity: number }>
    >();
    for (const pe of procEquipmentRows) {
      const list = eqByProc.get(pe.procedure_id) ?? [];
      list.push({
        item_id: pe.item_id,
        standard_quantity: pe.standard_quantity,
      });
      eqByProc.set(pe.procedure_id, list);
    }

    const procedures: CachedProcedureRecord[] = proceduresRows.map((p) => ({
      id: p.id,
      procedure_name: p.procedure_name,
      description: p.description,
      target_year_level: p.target_year_level,
      target_trimester: p.target_trimester,
      equipment: eqByProc.get(p.id) ?? [],
    }));

    const borrowingsByUserId = new Map<
      number,
      Array<{ id: number; status: string }>
    >();
    for (const b of allBorrowings) {
      if (b.borrower_user_id !== null) {
        const list = borrowingsByUserId.get(b.borrower_user_id) ?? [];
        list.push({ id: b.id, status: b.status });
        borrowingsByUserId.set(b.borrower_user_id, list);
      }
    }

    const cachedUsers: CachedUserRecord[] = [
      ...borrowerUserRows.map((u) => {
        const cycle = computeBorrowerQrCycleState(
          borrowingsByUserId.get(u.id) ?? []
        );
        return {
          id: `user:${u.id}`,
          kind: "user" as const,
          numeric_id: u.id,
          id_number: u.id_number,
          full_name: u.full_name,
          email: u.email,
          year_level: u.year_level,
          department: u.department,
          status: u.status,
          role_name:
            u.role_name === "Clinical Instructor"
              ? ("Clinical Instructor" as const)
              : ("Nursing Student" as const),
          qr_token: signBorrowerIdentityQrToken(u.id_number, cycle.cycleNonce),
          qr_consumed_offline: false,
        };
      }),
      ...walkInRows.map((w) => ({
        id: `walk_in:${w.id}`,
        kind: "walk_in" as const,
        numeric_id: w.id,
        id_number: w.id_number,
        full_name: w.full_name,
        email: null,
        year_level: null,
        department: w.department,
        status: w.status,
        role_name: "Walk-In" as const,
        borrower_type: w.borrower_type,
        contact_number: w.contact_number,
      })),
    ];

    const approvedReservations = allReservations.filter(
      (r) => r.status === "Approved"
    );
    const activeBorrowings = allBorrowings.filter(
      (b) => b.status === "Borrowed" || b.status === "Overdue"
    );

    const pendingCsrCount = allReservations.filter(
      (r) => r.status === "Pending CSR Review" || r.status === "Appealed"
    ).length;

    const snapshot: OfflineSnapshotDto = {
      inventory,
      procedures,
      users: cachedUsers,
      reservations: approvedReservations,
      active_borrowings: activeBorrowings,
      synced_at_iso: new Date().toISOString(),
      active_term: activeTermRows[0] ?? null,
      pending_csr_reservations_count: pendingCsrCount,
      recent_sync_logs: syncLogsData.logs,
    };

    return NextResponse.json({ snapshot });
  } catch (error) {
    console.error("GET /api/admin/offline/snapshot error:", error);
    return NextResponse.json(
      { error: "Unable to prepare offline data copy right now." },
      { status: 500 }
    );
  }
}
