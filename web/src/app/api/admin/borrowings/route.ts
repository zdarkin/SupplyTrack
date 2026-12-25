import { NextResponse } from "next/server";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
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
import { requireRole } from "@/lib/auth/server";
import {
  formatBorrowingCode,
  getCounterLogbookMetrics,
  listClearanceHoldRecords,
  listHydratedBorrowings,
} from "@/lib/borrowings";
import {
  notifyDesktopQueueUpdated,
  remoteApiFetch,
} from "@/lib/desktop-bridge";
import { isDesktopMode } from "@/lib/desktop-mode";
import {
  DesktopSqliteError,
  countPendingMutationsFromSqlite,
  enqueueCheckoutInSqlite,
  getCounterMetricsFromSqlite,
  listBorrowingsFromSqlite,
  listClearanceHoldsFromSqlite,
} from "@/lib/desktop-sqlite";
import { pullRemoteSnapshotIntoSqlite } from "@/lib/desktop-sync";
import { createNotification } from "@/lib/notifications";
import {
  counterCheckoutSchema,
  getFirstValidationMessage,
} from "@/lib/validations";

class CheckoutError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function GET(request: Request) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    if (isDesktopMode()) {
      const { searchParams } = new URL(request.url);
      if (
        searchParams.get("refresh") === "1" &&
        countPendingMutationsFromSqlite().queued === 0
      ) {
        await pullRemoteSnapshotIntoSqlite({ timeoutMs: 4500 }).catch(
          () => undefined
        );
      }
      const borrowings = listBorrowingsFromSqlite();
      const metrics = getCounterMetricsFromSqlite(borrowings);
      const clearanceHolds = listClearanceHoldsFromSqlite(borrowings);
      return NextResponse.json({
        borrowings,
        metrics,
        clearanceHolds,
      });
    }

    const borrowings = await listHydratedBorrowings();
    const [metrics, clearanceHolds] = await Promise.all([
      getCounterLogbookMetrics(borrowings),
      listClearanceHoldRecords(borrowings),
    ]);

    return NextResponse.json({
      borrowings,
      metrics,
      clearanceHolds,
    });
  } catch (error) {
    console.error("GET /api/admin/borrowings error:", error);
    return NextResponse.json(
      { error: "Unable to load counter borrowing logbook." },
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
    const parsed = counterCheckoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: getFirstValidationMessage(
            parsed.error,
            "Please review the checkout items and return due date and time."
          ),
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const input = parsed.data;

    if (isDesktopMode()) {
      const pending = countPendingMutationsFromSqlite();
      const checkoutPayload = {
        reservation_id: input.reservation_id ?? null,
        borrower_id: input.borrower_id ?? null,
        walk_in_borrower_id: input.walk_in_borrower_id ?? null,
        procedure_id: input.procedure_id ?? null,
        due_at: input.due_at.toISOString(),
        items: input.items.map((i) => ({
          item_id: i.item_id,
          quantity: i.quantity,
        })),
      };

      // If no pending FIFO items exist, try online submission first for real #BR-xxxx receipts
      if (pending.queued === 0) {
        const remote = await remoteApiFetch("/api/admin/borrowings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(checkoutPayload),
          timeoutMs: 4000,
        });

        if (remote.ok) {
          const remoteData = (await remote.response
            .json()
            .catch(() => null)) as {
            borrowing?: unknown;
            error?: string;
          } | null;

          if (remote.response.ok && remoteData?.borrowing) {
            void pullRemoteSnapshotIntoSqlite().catch(() => undefined);
            return NextResponse.json(
              { borrowing: remoteData.borrowing, queuedOffline: false },
              { status: 201 }
            );
          }

          // Relay genuine 4xx validation/conflict errors rather than queueing invalid checkouts
          if (remote.response.status >= 400 && remote.response.status < 500 && remote.response.status !== 401) {
            return NextResponse.json(
              {
                error:
                  remoteData?.error ?? "Unable to complete counter checkout.",
              },
              { status: remote.response.status }
            );
          }
        }
      }

      try {
        const queued = enqueueCheckoutInSqlite(checkoutPayload, auth.user);
        void notifyDesktopQueueUpdated();
        return NextResponse.json(
          { borrowing: queued.borrowing, queuedOffline: true },
          { status: 201 }
        );
      } catch (err) {
        if (err instanceof DesktopSqliteError) {
          return NextResponse.json({ error: err.message }, { status: err.status });
        }
        throw err;
      }
    }

    // Aggregate quantities per item_id
    const qtyByItem = new Map<number, number>();
    for (const entry of input.items) {
      qtyByItem.set(
        entry.item_id,
        (qtyByItem.get(entry.item_id) ?? 0) + entry.quantity
      );
    }
    const itemIds = Array.from(qtyByItem.keys());

    const txResult = await db.transaction(async (tx) => {
      let registeredBorrower: {
        id: number;
        full_name: string;
        status: "Active" | "Clearance Freeze" | "Inactive";
      } | null = null;

      if (input.borrower_id) {
        const [userRow] = await tx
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

        if (!userRow) {
          throw new CheckoutError("Registered borrower not found.", 404);
        }
        if (
          userRow.role_name !== "Nursing Student" &&
          userRow.role_name !== "Clinical Instructor"
        ) {
          throw new CheckoutError(
            "Only Nursing Student or Clinical Instructor accounts can check out equipment as registered borrowers.",
            400
          );
        }
        if (userRow.status === "Clearance Freeze") {
          throw new CheckoutError(
            `Checkout blocked: ${userRow.full_name} has an active Clearance Freeze. Resolve overdue or damaged holds before releasing equipment.`,
            409
          );
        }
        if (userRow.status !== "Active") {
          throw new CheckoutError(
            `Checkout blocked: ${userRow.full_name}'s account is currently ${userRow.status}.`,
            409
          );
        }
        registeredBorrower = userRow;
      } else if (input.walk_in_borrower_id) {
        const [walkInRow] = await tx
          .select()
          .from(walkInBorrowers)
          .where(eq(walkInBorrowers.id, input.walk_in_borrower_id))
          .limit(1);

        if (!walkInRow) {
          throw new CheckoutError("Walk-in Borrower not found.", 404);
        }
        if (walkInRow.status === "Clearance Freeze") {
          throw new CheckoutError(
            `Checkout blocked: ${walkInRow.full_name} has an active Clearance Freeze. Clear their hold before releasing equipment.`,
            409
          );
        }
      }

      if (input.reservation_id) {
        const [resRow] = await tx
          .select()
          .from(reservations)
          .where(eq(reservations.id, input.reservation_id))
          .limit(1);

        if (!resRow) {
          throw new CheckoutError("Linked reservation not found.", 404);
        }
        if (resRow.requester_id !== input.borrower_id) {
          throw new CheckoutError(
            "Linked reservation does not belong to the selected borrower.",
            409
          );
        }
        if (resRow.status !== "Approved") {
          throw new CheckoutError(
            `Only CSR-Approved reservations can be released at the counter (current status: ${resRow.status}).`,
            409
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
          throw new CheckoutError(
            "Selected clinical procedure bundle does not exist.",
            400
          );
        }
      }

      const catalogRows = await tx
        .select({
          id: inventoryItems.id,
          item_name: inventoryItems.item_name,
          sku_code: inventoryItems.sku_code,
          is_disposable: inventoryItems.is_disposable,
          total_quantity: inventoryItems.total_quantity,
          available_quantity: inventoryItems.available_quantity,
          condition_status: inventoryItems.condition_status,
        })
        .from(inventoryItems)
        .where(inArray(inventoryItems.id, itemIds));

      const catalogMap = new Map(catalogRows.map((i) => [i.id, i]));
      if (catalogRows.length !== itemIds.length) {
        throw new CheckoutError(
          "One or more selected equipment items were not found in inventory.",
          400
        );
      }

      // Atomically decrement available_quantity (and total_quantity for disposables)
      let allDisposable = true;
      for (const itemId of itemIds) {
        const qty = qtyByItem.get(itemId) ?? 1;
        const meta = catalogMap.get(itemId)!;
        if (!meta.is_disposable) {
          allDisposable = false;
        }

        const [updateResult] = await tx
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

        const affectedRows =
          (updateResult as { affectedRows?: number })?.affectedRows ?? 0;

        if (affectedRows !== 1) {
          throw new CheckoutError(
            meta.condition_status !== "Available"
              ? `${meta.item_name} (${meta.sku_code}) is currently marked ${meta.condition_status} and cannot be released.`
              : `Insufficient stock for ${meta.item_name} (${meta.sku_code}): requested ${qty}, available ${meta.available_quantity}.`,
            409
          );
        }
      }

      const borrowedAt = new Date();
      const [insertTxRes] = await tx.insert(borrowingTransactions).values({
        reservation_id: input.reservation_id ?? null,
        borrower_id: input.borrower_id ?? null,
        walk_in_borrower_id: input.walk_in_borrower_id ?? null,
        processed_by_id: auth.user.id,
        procedure_id: input.procedure_id ?? null,
        status: allDisposable ? "Returned" : "Borrowed",
        borrowed_at: borrowedAt,
        due_at: input.due_at,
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
        const [fulfillResult] = await tx
          .update(reservations)
          .set({ status: "Fulfilled" })
          .where(
            and(
              eq(reservations.id, input.reservation_id),
              eq(reservations.status, "Approved")
            )
          );
        const fulfilledRows =
          (fulfillResult as { affectedRows?: number })?.affectedRows ?? 0;
        if (fulfilledRows !== 1) {
          throw new CheckoutError(
            "This reservation has already been released and cannot be scanned twice.",
            409
          );
        }
      }

      return {
        borrowingId,
        registeredBorrowerId: registeredBorrower?.id ?? null,
        totalUnits: Array.from(qtyByItem.values()).reduce((a, b) => a + b, 0),
        itemCount: itemIds.length,
        allDisposable,
      };
    });

    if (txResult.registeredBorrowerId) {
      const code = formatBorrowingCode(txResult.borrowingId);
      const dueFormatted = new Intl.DateTimeFormat("en-PH", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "Asia/Manila",
      }).format(input.due_at);

      await createNotification({
        user_id: txResult.registeredBorrowerId,
        reservation_id: input.reservation_id ?? null,
        notification_type: "BORROWING_RELEASED",
        channel: "Both",
        emailSubject: `SupplyTrack: Equipment Released (${code})`,
        message: txResult.allDisposable
          ? `Disposable supplies ${code} (${txResult.itemCount} item type(s), ${txResult.totalUnits} unit(s)) were released and marked Consumed by ${auth.user.full_name}. No counter return is required.`
          : `Borrowing ${code} (${txResult.itemCount} item type(s), ${txResult.totalUnits} unit(s)) has been released by ${auth.user.full_name}. Return reusable equipment to the CSR counter by ${dueFormatted}.`,
      });
    }

    const [hydrated] = await listHydratedBorrowings({
      borrowingId: txResult.borrowingId,
    });

    return NextResponse.json({ borrowing: hydrated }, { status: 201 });
  } catch (error) {
    if (error instanceof CheckoutError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    console.error("POST /api/admin/borrowings error:", error);
    return NextResponse.json(
      { error: "Unable to complete counter checkout." },
      { status: 500 }
    );
  }
}
