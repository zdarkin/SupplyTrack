import { NextResponse } from "next/server";
import { and, eq, ne, or, sql } from "drizzle-orm";
import {
  borrowingItems,
  borrowingTransactions,
  db,
  inventoryItems,
  users,
  walkInBorrowers,
} from "@/db";
import { requireRole } from "@/lib/auth/server";
import { formatBorrowingCode, listHydratedBorrowings } from "@/lib/borrowings";
import {
  notifyDesktopQueueUpdated,
  remoteApiFetch,
} from "@/lib/desktop-bridge";
import { isDesktopMode } from "@/lib/desktop-mode";
import {
  DesktopSqliteError,
  countPendingMutationsFromSqlite,
  enqueueReturnInSqlite,
} from "@/lib/desktop-sqlite";
import { pullRemoteSnapshotIntoSqlite } from "@/lib/desktop-sync";
import { createNotification } from "@/lib/notifications";
import {
  getFirstValidationMessage,
  inspectReturnSchema,
} from "@/lib/validations";

class ReturnInspectionError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

interface RouteContext {
  params: { id: string };
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const borrowingId = Number(context.params.id);
  if (
    !Number.isInteger(borrowingId) ||
    borrowingId === 0 ||
    (!isDesktopMode() && borrowingId < 0)
  ) {
    return NextResponse.json(
      { error: "Invalid borrowing transaction ID." },
      { status: 400 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = inspectReturnSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: getFirstValidationMessage(
            parsed.error,
            "Please complete the condition inspection for all borrowed items."
          ),
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const input = parsed.data;

    if (isDesktopMode()) {
      if (borrowingId < 0) {
        return NextResponse.json(
          {
            error:
              "This checkout was recorded offline and has not synced yet. Connect to the internet to sync before recording its return.",
          },
          { status: 409 }
        );
      }

      const pending = countPendingMutationsFromSqlite();
      const returnPayload = {
        items: input.items.map((item) => ({
          borrowing_item_id: item.borrowing_item_id,
          return_condition: item.return_condition,
          damaged_quantity: item.damaged_quantity,
          condition_notes: item.condition_notes ?? null,
        })),
        flag_overdue_freeze: input.flag_overdue_freeze,
      };

      if (pending.queued === 0) {
        const remote = await remoteApiFetch(
          `/api/admin/borrowings/${borrowingId}/return`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(returnPayload),
            timeoutMs: 4000,
          }
        );

        if (remote.ok) {
          const remoteData = (await remote.response
            .json()
            .catch(() => null)) as {
            borrowing?: unknown;
            freezeApplied?: boolean;
            restockedTotal?: number;
            error?: string;
          } | null;

          if (remote.response.ok && remoteData?.borrowing) {
            void pullRemoteSnapshotIntoSqlite().catch(() => undefined);
            return NextResponse.json({
              borrowing: remoteData.borrowing,
              freezeApplied: remoteData.freezeApplied ?? false,
              restockedTotal: remoteData.restockedTotal ?? 0,
              queuedOffline: false,
            });
          }

          if (
            remote.response.status >= 400 &&
            remote.response.status < 500 &&
            remote.response.status !== 401
          ) {
            return NextResponse.json(
              {
                error:
                  remoteData?.error ?? "Unable to record return inspection.",
              },
              { status: remote.response.status }
            );
          }
        }
      }

      try {
        const queued = enqueueReturnInSqlite(borrowingId, returnPayload);
        void notifyDesktopQueueUpdated();
        return NextResponse.json({
          borrowing: queued.borrowing,
          freezeApplied: queued.freezeApplied,
          restockedTotal: queued.restockedTotal,
          queuedOffline: true,
        });
      } catch (err) {
        if (err instanceof DesktopSqliteError) {
          return NextResponse.json({ error: err.message }, { status: err.status });
        }
        throw err;
      }
    }

    const inspectionMap = new Map(
      input.items.map((item) => [item.borrowing_item_id, item])
    );

    const txResult = await db.transaction(async (tx) => {
      const [txRow] = await tx
        .select()
        .from(borrowingTransactions)
        .where(eq(borrowingTransactions.id, borrowingId))
        .limit(1);

      if (!txRow) {
        throw new ReturnInspectionError(
          "Borrowing transaction not found.",
          404
        );
      }

      if (txRow.status === "Returned" || txRow.status === "Damaged Hold") {
        throw new ReturnInspectionError(
          `Transaction ${formatBorrowingCode(borrowingId)} has already been processed (${txRow.status}).`,
          409
        );
      }

      const dbItems = await tx
        .select({
          id: borrowingItems.id,
          item_id: borrowingItems.item_id,
          quantity: borrowingItems.quantity,
          return_condition: borrowingItems.return_condition,
          item_name: inventoryItems.item_name,
          is_disposable: inventoryItems.is_disposable,
        })
        .from(borrowingItems)
        .innerJoin(
          inventoryItems,
          eq(borrowingItems.item_id, inventoryItems.id)
        )
        .where(eq(borrowingItems.borrowing_id, borrowingId));

      if (dbItems.length === 0) {
        throw new ReturnInspectionError(
          "No borrowed items found on this transaction.",
          400
        );
      }

      const itemsToInspect = dbItems.filter(
        (dbItem) => !(dbItem.is_disposable && dbItem.return_condition === "Consumed")
      );

      for (const dbItem of itemsToInspect) {
        if (!inspectionMap.has(dbItem.id)) {
          throw new ReturnInspectionError(
            `Condition inspection is missing for ${dbItem.item_name}.`,
            400
          );
        }
      }

      let hasDamageOrLoss = false;
      let restockedTotal = 0;
      const issueDescriptions: string[] = [];

      for (const dbItem of itemsToInspect) {
        const grade = inspectionMap.get(dbItem.id)!;
        const damagedQty =
          grade.return_condition === "Damaged" ||
          grade.return_condition === "Lost"
            ? grade.damaged_quantity
            : 0;

        if (damagedQty > dbItem.quantity) {
          throw new ReturnInspectionError(
            `Damaged/lost quantity (${damagedQty}) cannot exceed borrowed quantity (${dbItem.quantity}) for ${dbItem.item_name}.`,
            400
          );
        }

        const cleanNotes = grade.condition_notes?.trim()
          ? grade.condition_notes.trim()
          : null;

        await tx
          .update(borrowingItems)
          .set({
            return_condition: grade.return_condition,
            damaged_quantity: damagedQty,
            condition_notes: cleanNotes,
          })
          .where(eq(borrowingItems.id, dbItem.id));

        let restockQty = 0;
        if (dbItem.is_disposable) {
          // Only unopened disposables returned in Good/Available condition restock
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

      const now = new Date();
      const isOverdue = txRow.status === "Overdue" || now > txRow.due_at;
      const finalStatus = hasDamageOrLoss ? "Damaged Hold" : "Returned";
      const applyFreeze =
        hasDamageOrLoss || (isOverdue && input.flag_overdue_freeze);

      await tx
        .update(borrowingTransactions)
        .set({
          status: finalStatus,
          returned_at: now,
        })
        .where(eq(borrowingTransactions.id, borrowingId));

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
      } else if (isOverdue && !hasDamageOrLoss && !input.flag_overdue_freeze) {
        if (txRow.borrower_id) {
          const [otherHold] = await tx
            .select({ id: borrowingTransactions.id })
            .from(borrowingTransactions)
            .where(
              and(
                eq(borrowingTransactions.borrower_id, txRow.borrower_id),
                ne(borrowingTransactions.id, borrowingId),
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
                ne(borrowingTransactions.id, borrowingId),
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
        finalStatus,
        applyFreeze,
        isOverdue,
        restockedTotal,
        issueDescriptions,
      };
    });

    if (txResult.borrowerUserId) {
      const code = formatBorrowingCode(borrowingId);
      if (txResult.applyFreeze) {
        const reasonText =
          txResult.issueDescriptions.length > 0
            ? `Flagged items: ${txResult.issueDescriptions.join(", ")}.`
            : "Returned past the scheduled due time.";
        await createNotification({
          user_id: txResult.borrowerUserId,
          reservation_id: txResult.reservationId,
          notification_type: "CLEARANCE_FREEZE_APPLIED",
          channel: "Both",
          emailSubject: `SupplyTrack: Clearance Freeze Placed (${code})`,
          message: `Borrowing ${code} has been inspected with a Clearance Freeze placed on your account. ${reasonText} Coordinate with the CSR Custodian to settle your clearance hold.`,
        });
      } else {
        await createNotification({
          user_id: txResult.borrowerUserId,
          reservation_id: txResult.reservationId,
          notification_type: "BORROWING_RETURNED",
          channel: "In-App",
          message: `Borrowing ${code} has been returned and cleared by ${auth.user.full_name} (${txResult.restockedTotal} usable unit(s) restocked).`,
        });
      }
    }

    const [hydrated] = await listHydratedBorrowings({ borrowingId });

    return NextResponse.json({
      borrowing: hydrated,
      freezeApplied: txResult.applyFreeze,
      restockedTotal: txResult.restockedTotal,
    });
  } catch (error) {
    if (error instanceof ReturnInspectionError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    console.error("POST /api/admin/borrowings/[id]/return error:", error);
    return NextResponse.json(
      { error: "Unable to record return inspection." },
      { status: 500 }
    );
  }
}
