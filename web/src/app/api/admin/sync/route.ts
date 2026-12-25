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
import { formatBorrowingCode } from "@/lib/borrowings";
import { notifyDesktopQueueUpdated } from "@/lib/desktop-bridge";
import { isDesktopMode } from "@/lib/desktop-mode";
import {
  getSyncPageDataFromSqlite,
  removeQueuedMutationFromSqlite,
} from "@/lib/desktop-sqlite";
import { runDesktopSyncCycle } from "@/lib/desktop-sync";
import { createNotification } from "@/lib/notifications";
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
    if (isDesktopMode()) {
      return NextResponse.json(getSyncPageDataFromSqlite());
    }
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

  if (isDesktopMode()) {
    const outcome = await runDesktopSyncCycle({
      pullSnapshotEvenIfEmpty: false,
    });
    void notifyDesktopQueueUpdated();
    if (outcome.requiresReauth) {
      return NextResponse.json(
        { error: "Session expired. Sign in again." },
        { status: 401 }
      );
    }
    if (!outcome.ok && outcome.offline) {
      return NextResponse.json(
        { error: "Cannot sync while offline." },
        { status: 503 }
      );
    }
    return NextResponse.json(outcome);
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
              if (
                uRow.role_name !== "Nursing Student" &&
                uRow.role_name !== "Clinical Instructor"
              ) {
                throw new SyncConflictError(
                  "Only Nursing Student or Clinical Instructor accounts can check out equipment as registered borrowers."
                );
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
                .select({
                  status: reservations.status,
                  requester_id: reservations.requester_id,
                })
                .from(reservations)
                .where(eq(reservations.id, input.reservation_id))
                .limit(1);
              if (!resRow || resRow.status !== "Approved") {
                throw new SyncConflictError(
                  "Linked reservation is no longer in Approved status."
                );
              }
              if (resRow.requester_id !== input.borrower_id) {
                throw new SyncConflictError(
                  "Linked reservation does not belong to the selected borrower."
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
                is_disposable: inventoryItems.is_disposable,
                available_quantity: inventoryItems.available_quantity,
                condition_status: inventoryItems.condition_status,
              })
              .from(inventoryItems)
              .where(inArray(inventoryItems.id, itemIds));

            const catalogMap = new Map(catalogRows.map((i) => [i.id, i]));
            let allDisposable = true;
            for (const itemId of itemIds) {
              const qty = qtyByItem.get(itemId) ?? 1;
              const meta = catalogMap.get(itemId);
              if (!meta) {
                throw new SyncConflictError("An apparatus item is no longer in inventory.");
              }
              if (!meta.is_disposable) {
                allDisposable = false;
              }

              const [upd] = await tx
                .update(inventoryItems)
                .set(
                  meta.is_disposable
                    ? {
                        available_quantity: sql`${inventoryItems.available_quantity} - ${qty}`,
                        total_quantity: sql`GREATEST(0, ${inventoryItems.total_quantity} - ${qty})`,
                      }
                    : {
                        available_quantity: sql`${inventoryItems.available_quantity} - ${qty}`,
                      }
                )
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
              status: allDisposable ? "Returned" : "Borrowed",
              borrowed_at: borrowedAt,
              due_at: dueDate,
              returned_at: allDisposable ? borrowedAt : null,
            });

            const borrowingId = Number(insertTxRes.insertId);

            await tx.insert(borrowingItems).values(
              itemIds.map((itemId) => {
                const meta = catalogMap.get(itemId)!;
                return {
                  borrowing_id: borrowingId,
                  item_id: itemId,
                  quantity: qtyByItem.get(itemId) ?? 1,
                  return_condition: meta.is_disposable
                    ? ("Consumed" as const)
                    : null,
                  damaged_quantity: 0,
                  condition_notes: null,
                };
              })
            );

            if (input.reservation_id) {
              const [fulfillRes] = await tx
                .update(reservations)
                .set({ status: "Fulfilled" })
                .where(
                  and(
                    eq(reservations.id, input.reservation_id),
                    eq(reservations.status, "Approved")
                  )
                );
              const fulfilledRows =
                (fulfillRes as { affectedRows?: number })?.affectedRows ?? 0;
              if (fulfilledRows !== 1) {
                throw new SyncConflictError(
                  "Linked reservation was already fulfilled and cannot be double-released."
                );
              }
            }

            return {
              borrowingId,
              allDisposable,
              totalUnits: Array.from(qtyByItem.values()).reduce(
                (a, b) => a + b,
                0
              ),
              itemCount: itemIds.length,
            };
          }).then(async (txMeta) => {
            if (input.borrower_id) {
              const code = formatBorrowingCode(txMeta.borrowingId);
              const dueFormatted = new Intl.DateTimeFormat("en-PH", {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
                timeZone: "Asia/Manila",
              }).format(dueDate);

              await createNotification({
                user_id: input.borrower_id,
                reservation_id: input.reservation_id ?? null,
                notification_type: "BORROWING_RELEASED",
                channel: "Both",
                emailSubject: `SupplyTrack: Equipment Released (${code})`,
                message: txMeta.allDisposable
                  ? `Disposable supplies ${code} (${txMeta.itemCount} item type(s), ${txMeta.totalUnits} unit(s)) were released and marked Consumed by ${auth.user.full_name}. No counter return is required.`
                  : `Borrowing ${code} (${txMeta.itemCount} item type(s), ${txMeta.totalUnits} unit(s)) has been released by ${auth.user.full_name}. Return reusable equipment to the CSR counter by ${dueFormatted}.`,
              });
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
            if (
              txRow.status === "Returned" ||
              txRow.status === "Damaged Hold"
            ) {
              throw new SyncConflictError(
                `This borrowing was already marked ${txRow.status} online.`
              );
            }

            const dbItems = await tx
              .select({
                id: borrowingItems.id,
                item_id: borrowingItems.item_id,
                quantity: borrowingItems.quantity,
                return_condition: borrowingItems.return_condition,
                is_disposable: inventoryItems.is_disposable,
                item_name: inventoryItems.item_name,
              })
              .from(borrowingItems)
              .innerJoin(
                inventoryItems,
                eq(borrowingItems.item_id, inventoryItems.id)
              )
              .where(eq(borrowingItems.borrowing_id, input.borrowing_id));

            const itemsToInspect = dbItems.filter(
              (dbItem) =>
                !(dbItem.is_disposable && dbItem.return_condition === "Consumed")
            );

            let hasDamageOrLoss = false;
            let restockedTotal = 0;
            const issueDescriptions: string[] = [];

            for (const dbItem of itemsToInspect) {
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
                  grade.return_condition === "Good" ||
                  grade.return_condition === "Available"
                    ? dbItem.quantity
                    : 0;
              } else if (
                grade.return_condition === "Good" ||
                grade.return_condition === "Minor Wear" ||
                grade.return_condition === "Available"
              ) {
                restockQty = dbItem.quantity;
              } else if (grade.return_condition === "Under Calibration") {
                restockQty = 0;
              } else {
                restockQty = Math.max(0, dbItem.quantity - damagedQty);
              }

              const nextConditionStatus =
                grade.return_condition === "Damaged"
                  ? ("Damaged" as const)
                  : grade.return_condition === "Under Calibration"
                    ? ("Under Calibration" as const)
                    : grade.return_condition === "Good" ||
                        grade.return_condition === "Minor Wear" ||
                        grade.return_condition === "Available"
                      ? ("Available" as const)
                      : null;

              if (restockQty > 0 || nextConditionStatus) {
                await tx
                  .update(inventoryItems)
                  .set({
                    ...(restockQty > 0
                      ? {
                          available_quantity: sql`LEAST(${inventoryItems.total_quantity}, ${inventoryItems.available_quantity} + ${restockQty})`,
                        }
                      : {}),
                    ...(nextConditionStatus
                      ? { condition_status: nextConditionStatus }
                      : {}),
                  })
                  .where(eq(inventoryItems.id, dbItem.item_id));
                restockedTotal += restockQty;
              }

              if (
                grade.return_condition === "Damaged" ||
                grade.return_condition === "Lost"
              ) {
                hasDamageOrLoss = true;
                issueDescriptions.push(
                  `${dbItem.item_name} (${grade.return_condition} x${damagedQty})`
                );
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
              !input.flag_overdue_freeze
            ) {
              if (txRow.borrower_id) {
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
              } else if (txRow.walk_in_borrower_id) {
                const [otherHold] = await tx
                  .select({ id: borrowingTransactions.id })
                  .from(borrowingTransactions)
                  .where(
                    and(
                      eq(
                        borrowingTransactions.walk_in_borrower_id,
                        txRow.walk_in_borrower_id
                      ),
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
                    .update(walkInBorrowers)
                    .set({ status: "Active" })
                    .where(
                      and(
                        eq(walkInBorrowers.id, txRow.walk_in_borrower_id),
                        eq(walkInBorrowers.status, "Clearance Freeze")
                      )
                    );
                }
              }
            }

            return {
              borrowerUserId: txRow.borrower_id,
              reservationId: txRow.reservation_id,
              applyFreeze,
              restockedTotal,
              issueDescriptions,
            };
          }).then(async (txMeta) => {
            if (txMeta.borrowerUserId) {
              const code = formatBorrowingCode(input.borrowing_id);
              if (txMeta.applyFreeze) {
                const reasonText =
                  txMeta.issueDescriptions.length > 0
                    ? `Flagged items: ${txMeta.issueDescriptions.join(", ")}.`
                    : "Returned past the scheduled due time.";
                await createNotification({
                  user_id: txMeta.borrowerUserId,
                  reservation_id: txMeta.reservationId,
                  notification_type: "CLEARANCE_FREEZE_APPLIED",
                  channel: "Both",
                  emailSubject: `SupplyTrack: Clearance Freeze Placed (${code})`,
                  message: `Borrowing ${code} has been inspected with a Clearance Freeze placed on your account. ${reasonText} Coordinate with the CSR Custodian to settle your clearance hold.`,
                });
              } else {
                await createNotification({
                  user_id: txMeta.borrowerUserId,
                  reservation_id: txMeta.reservationId,
                  notification_type: "BORROWING_RETURNED",
                  channel: "In-App",
                  message: `Borrowing ${code} has been returned and cleared by ${auth.user.full_name} (${txMeta.restockedTotal} usable unit(s) restocked).`,
                });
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

export async function DELETE(request: Request) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  if (!isDesktopMode()) {
    return NextResponse.json({ error: "Not available in browser mode." }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json(
      { error: "Select a queued action to remove." },
      { status: 400 }
    );
  }

  removeQueuedMutationFromSqlite(id);
  void notifyDesktopQueueUpdated();
  return NextResponse.json({ ok: true });
}
