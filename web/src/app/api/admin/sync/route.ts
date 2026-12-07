import { NextResponse } from "next/server";
import { and, eq, gte, inArray, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import {
  borrowingItems,
  borrowingTransactions,
  clinicalProcedures,
  db,
  inventoryItems,
  reservations,
  roles,
  syncAuditLogs,
  users,
  walkInBorrowers,
} from "@/db";
import { requireRole } from "@/lib/auth/server";
import { listSyncAuditLogDtos } from "@/lib/sync-logs";
import { INSPECT_RETURN_GRADES } from "@/lib/validations";

const offlineCheckoutDataSchema = z.object({
  reservation_id: z.coerce.number().int().positive().nullable().optional(),
  borrower_id: z.coerce.number().int().positive().nullable().optional(),
  walk_in_borrower_id: z.coerce.number().int().positive().nullable().optional(),
  procedure_id: z.coerce.number().int().positive().nullable().optional(),
  due_at: z.string().min(1),
  items: z
    .array(
      z.object({
        item_id: z.coerce.number().int().positive(),
        quantity: z.coerce.number().int().min(1),
      })
    )
    .min(1),
});

const offlineReturnDataSchema = z.object({
  borrowing_id: z.coerce.number().int().positive(),
  items: z
    .array(
      z.object({
        borrowing_item_id: z.coerce.number().int().positive(),
        return_condition: z.enum(INSPECT_RETURN_GRADES),
        damaged_quantity: z.coerce.number().int().min(0).default(0),
        condition_notes: z.string().trim().max(1000).nullable().optional(),
      })
    )
    .min(1),
  flag_overdue_freeze: z.boolean().default(true),
});

const syncBatchSchema = z.object({
  mutations: z
    .array(
      z.discriminatedUnion("action_type", [
        z.object({
          client_mutation_id: z.string().uuid(),
          action_type: z.literal("CHECKOUT"),
          created_at: z.string().min(1),
          data: offlineCheckoutDataSchema,
        }),
        z.object({
          client_mutation_id: z.string().uuid(),
          action_type: z.literal("RETURN_INSPECTION"),
          created_at: z.string().min(1),
          data: offlineReturnDataSchema,
        }),
      ])
    )
    .max(100),
});

class SyncConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SyncConflictError";
  }
}

async function upsertSyncAuditLog(params: {
  adminId: number;
  clientMutationId: string;
  actionType: string;
  syncStatus: "Synced" | "Conflict Flagged" | "Failed";
}) {
  const now = new Date();
  await db
    .insert(syncAuditLogs)
    .values({
      admin_id: params.adminId,
      client_mutation_id: params.clientMutationId,
      action_type: params.actionType,
      processed_at: now,
      sync_status: params.syncStatus,
    })
    .onDuplicateKeyUpdate({
      set: {
        admin_id: params.adminId,
        action_type: params.actionType,
        processed_at: now,
        sync_status: params.syncStatus,
      },
    });
}

export async function GET() {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const result = await listSyncAuditLogDtos();
    return NextResponse.json(result);
  } catch (error) {
    console.error("GET /api/admin/sync error:", error);
    return NextResponse.json(
      { error: "Unable to load sync history right now." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = syncBatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Offline actions could not be verified. Please refresh and try again." },
        { status: 400 }
      );
    }

    // Sort chronologically (FIFO)
    const mutations = [...parsed.data.mutations].sort((a, b) =>
      a.created_at.localeCompare(b.created_at)
    );

    const results: Array<{
      client_mutation_id: string;
      sync_status: "Synced" | "Conflict Flagged" | "Failed";
      note: string;
    }> = [];

    let syncedCount = 0;
    let conflictCount = 0;
    let failedCount = 0;

    for (const mut of mutations) {
      // Idempotency guard: skip already-synced mutations
      const [existingLog] = await db
        .select({
          id: syncAuditLogs.id,
          sync_status: syncAuditLogs.sync_status,
        })
        .from(syncAuditLogs)
        .where(eq(syncAuditLogs.client_mutation_id, mut.client_mutation_id))
        .limit(1);

      if (existingLog?.sync_status === "Synced") {
        syncedCount += 1;
        results.push({
          client_mutation_id: mut.client_mutation_id,
          sync_status: "Synced",
          note: "Already synced.",
        });
        continue;
      }

      try {
        if (mut.action_type === "CHECKOUT") {
          const input = mut.data;
          const dueDate = new Date(input.due_at);
          if (Number.isNaN(dueDate.getTime())) {
            throw new SyncConflictError("Invalid due date on offline checkout.");
          }
          const createdDate = new Date(mut.created_at);
          const borrowedAt = Number.isNaN(createdDate.getTime())
            ? new Date()
            : createdDate;

          const qtyByItem = new Map<number, number>();
          for (const entry of input.items) {
            qtyByItem.set(
              entry.item_id,
              (qtyByItem.get(entry.item_id) ?? 0) + entry.quantity
            );
          }
          const itemIds = Array.from(qtyByItem.keys());

          await db.transaction(async (tx) => {
            if (input.borrower_id) {
              const [uRow] = await tx
                .select({
                  id: users.id,
                  full_name: users.full_name,
                  status: users.status,
                  role_name: roles.role_name,
                })
                .from(users)
                .innerJoin(roles, eq(users.role_id, roles.id))
                .where(eq(users.id, input.borrower_id))
                .limit(1);

              if (!uRow) {
                throw new SyncConflictError("Registered borrower no longer exists.");
              }
              if (uRow.status === "Clearance Freeze") {
                throw new SyncConflictError(
                  `${uRow.full_name} now has an active Clearance Freeze.`
                );
              }
              if (uRow.status !== "Active") {
                throw new SyncConflictError(
                  `${uRow.full_name}'s account is currently ${uRow.status}.`
                );
              }
            } else if (input.walk_in_borrower_id) {
              const [wRow] = await tx
                .select()
                .from(walkInBorrowers)
                .where(eq(walkInBorrowers.id, input.walk_in_borrower_id))
                .limit(1);
              if (!wRow) {
                throw new SyncConflictError("Walk-in Borrower no longer exists.");
              }
              if (wRow.status === "Clearance Freeze") {
                throw new SyncConflictError(
                  `${wRow.full_name} now has an active Clearance Freeze.`
                );
              }
            } else {
              throw new SyncConflictError("No borrower selected for checkout.");
            }

            if (input.reservation_id) {
              const [resRow] = await tx
                .select({ status: reservations.status })
                .from(reservations)
                .where(eq(reservations.id, input.reservation_id))
                .limit(1);
              if (!resRow || resRow.status !== "Approved") {
                throw new SyncConflictError(
                  "Linked reservation is no longer in Approved status."
                );
              }
            }

            if (input.procedure_id) {
              const [procRow] = await tx
                .select({ id: clinicalProcedures.id })
                .from(clinicalProcedures)
                .where(eq(clinicalProcedures.id, input.procedure_id))
                .limit(1);
              if (!procRow) {
                throw new SyncConflictError("Linked clinical procedure not found.");
              }
            }

            const catalogRows = await tx
              .select({
                id: inventoryItems.id,
                item_name: inventoryItems.item_name,
                sku_code: inventoryItems.sku_code,
                available_quantity: inventoryItems.available_quantity,
                condition_status: inventoryItems.condition_status,
              })
              .from(inventoryItems)
              .where(inArray(inventoryItems.id, itemIds));

            const catalogMap = new Map(catalogRows.map((i) => [i.id, i]));
            for (const itemId of itemIds) {
              const qty = qtyByItem.get(itemId) ?? 1;
              const meta = catalogMap.get(itemId);
              if (!meta) {
                throw new SyncConflictError("An apparatus item is no longer in inventory.");
              }

              const [upd] = await tx
                .update(inventoryItems)
                .set({
                  available_quantity: sql`${inventoryItems.available_quantity} - ${qty}`,
                })
                .where(
                  and(
                    eq(inventoryItems.id, itemId),
                    eq(inventoryItems.condition_status, "Available"),
                    gte(inventoryItems.available_quantity, qty)
                  )
                );

              const affected =
                (upd as { affectedRows?: number })?.affectedRows ?? 0;
              if (affected !== 1) {
                throw new SyncConflictError(
                  `Insufficient stock for ${meta.item_name} (${meta.sku_code}): requested ${qty}, available ${meta.available_quantity}.`
                );
              }
            }

            const [insertTxRes] = await tx.insert(borrowingTransactions).values({
              reservation_id: input.reservation_id ?? null,
              borrower_id: input.borrower_id ?? null,
              walk_in_borrower_id: input.walk_in_borrower_id ?? null,
              processed_by_id: auth.user.id,
              procedure_id: input.procedure_id ?? null,
              status: "Borrowed",
              borrowed_at: borrowedAt,
              due_at: dueDate,
              returned_at: null,
            });

            const borrowingId = Number(insertTxRes.insertId);

            await tx.insert(borrowingItems).values(
              itemIds.map((itemId) => ({
                borrowing_id: borrowingId,
                item_id: itemId,
                quantity: qtyByItem.get(itemId) ?? 1,
                return_condition: null,
                damaged_quantity: 0,
                condition_notes: null,
              }))
            );

            if (input.reservation_id) {
              await tx
                .update(reservations)
                .set({ status: "Fulfilled" })
                .where(eq(reservations.id, input.reservation_id));
            }
          });
        } else {
          // RETURN_INSPECTION
          const input = mut.data;
          const inspectionMap = new Map(
            input.items.map((item) => [item.borrowing_item_id, item])
          );
          const returnedAtDate = new Date(mut.created_at);
          const returnedAt = Number.isNaN(returnedAtDate.getTime())
            ? new Date()
            : returnedAtDate;

          await db.transaction(async (tx) => {
            const [txRow] = await tx
              .select()
              .from(borrowingTransactions)
              .where(eq(borrowingTransactions.id, input.borrowing_id))
              .limit(1);

            if (!txRow) {
              throw new SyncConflictError("Borrowing no longer exists.");
            }
            if (txRow.status === "Returned") {
              throw new SyncConflictError(
                "This borrowing was already marked Returned online."
              );
            }

            const dbItems = await tx
              .select({
                id: borrowingItems.id,
                item_id: borrowingItems.item_id,
                quantity: borrowingItems.quantity,
                is_disposable: inventoryItems.is_disposable,
                item_name: inventoryItems.item_name,
              })
              .from(borrowingItems)
              .innerJoin(
                inventoryItems,
                eq(borrowingItems.item_id, inventoryItems.id)
              )
              .where(eq(borrowingItems.borrowing_id, input.borrowing_id));

            let hasDamageOrLoss = false;
            for (const dbItem of dbItems) {
              const grade = inspectionMap.get(dbItem.id);
              if (!grade) {
                throw new SyncConflictError(
                  `Missing condition inspection for ${dbItem.item_name}.`
                );
              }
              const damagedQty =
                grade.return_condition === "Damaged" ||
                grade.return_condition === "Lost"
                  ? grade.damaged_quantity
                  : 0;
              if (damagedQty > dbItem.quantity) {
                throw new SyncConflictError(
                  `Damaged quantity exceeds borrowed count for ${dbItem.item_name}.`
                );
              }

              await tx
                .update(borrowingItems)
                .set({
                  return_condition: grade.return_condition,
                  damaged_quantity: damagedQty,
                  condition_notes: grade.condition_notes?.trim() || null,
                })
                .where(eq(borrowingItems.id, dbItem.id));

              let restockQty = 0;
              if (dbItem.is_disposable) {
                restockQty =
                  grade.return_condition === "Good" ? dbItem.quantity : 0;
              } else if (
                grade.return_condition === "Good" ||
                grade.return_condition === "Minor Wear"
              ) {
                restockQty = dbItem.quantity;
              } else {
                restockQty = Math.max(0, dbItem.quantity - damagedQty);
              }

              if (restockQty > 0) {
                await tx
                  .update(inventoryItems)
                  .set({
                    available_quantity: sql`LEAST(${inventoryItems.total_quantity}, ${inventoryItems.available_quantity} + ${restockQty})`,
                  })
                  .where(eq(inventoryItems.id, dbItem.item_id));
              }

              if (
                grade.return_condition === "Damaged" ||
                grade.return_condition === "Lost"
              ) {
                hasDamageOrLoss = true;
              }
            }

            const isOverdue =
              txRow.status === "Overdue" || returnedAt > txRow.due_at;
            const finalStatus = hasDamageOrLoss ? "Damaged Hold" : "Returned";
            const applyFreeze =
              hasDamageOrLoss || (isOverdue && input.flag_overdue_freeze);

            await tx
              .update(borrowingTransactions)
              .set({
                status: finalStatus,
                returned_at: returnedAt,
              })
              .where(eq(borrowingTransactions.id, input.borrowing_id));

            if (applyFreeze) {
              if (txRow.borrower_id) {
                await tx
                  .update(users)
                  .set({ status: "Clearance Freeze" })
                  .where(eq(users.id, txRow.borrower_id));
              } else if (txRow.walk_in_borrower_id) {
                await tx
                  .update(walkInBorrowers)
                  .set({ status: "Clearance Freeze" })
                  .where(eq(walkInBorrowers.id, txRow.walk_in_borrower_id));
              }
            } else if (
              isOverdue &&
              !hasDamageOrLoss &&
              !input.flag_overdue_freeze &&
              txRow.borrower_id
            ) {
              const [otherHold] = await tx
                .select({ id: borrowingTransactions.id })
                .from(borrowingTransactions)
                .where(
                  and(
                    eq(borrowingTransactions.borrower_id, txRow.borrower_id),
                    ne(borrowingTransactions.id, input.borrowing_id),
                    or(
                      eq(borrowingTransactions.status, "Overdue"),
                      eq(borrowingTransactions.status, "Damaged Hold")
                    )
                  )
                )
                .limit(1);
              if (!otherHold) {
                await tx
                  .update(users)
                  .set({ status: "Active" })
                  .where(
                    and(
                      eq(users.id, txRow.borrower_id),
                      eq(users.status, "Clearance Freeze")
                    )
                  );
              }
            }
          });
        }

        await upsertSyncAuditLog({
          adminId: auth.user.id,
          clientMutationId: mut.client_mutation_id,
          actionType: mut.action_type,
          syncStatus: "Synced",
        });

        syncedCount += 1;
        results.push({
          client_mutation_id: mut.client_mutation_id,
          sync_status: "Synced",
          note: "Synced to Central Supply Room logbook.",
        });
      } catch (err) {
        if (err instanceof SyncConflictError) {
          await upsertSyncAuditLog({
            adminId: auth.user.id,
            clientMutationId: mut.client_mutation_id,
            actionType: mut.action_type,
            syncStatus: "Conflict Flagged",
          });
          conflictCount += 1;
          results.push({
            client_mutation_id: mut.client_mutation_id,
            sync_status: "Conflict Flagged",
            note: err.message,
          });
        } else {
          console.error("Sync mutation failed:", err);
          await upsertSyncAuditLog({
            adminId: auth.user.id,
            clientMutationId: mut.client_mutation_id,
            actionType: mut.action_type,
            syncStatus: "Failed",
          }).catch(() => undefined);
          failedCount += 1;
          results.push({
            client_mutation_id: mut.client_mutation_id,
            sync_status: "Failed",
            note: "Temporary server error during sync.",
          });
        }
      }
    }

    return NextResponse.json({
      results,
      syncedCount,
      conflictCount,
      failedCount,
    });
  } catch (error) {
    console.error("POST /api/admin/sync error:", error);
    return NextResponse.json(
      { error: "Unable to sync offline actions right now." },
      { status: 500 }
    );
  }
}
