import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { borrowingTransactions, db, users, walkInBorrowers } from "@/db";
import { requireRole } from "@/lib/auth/server";
import { listClearanceHoldRecords } from "@/lib/borrowings";
import { createNotification } from "@/lib/notifications";
import {
  getFirstValidationMessage,
  updateClearanceSchema,
} from "@/lib/validations";

export async function GET() {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const holds = await listClearanceHoldRecords();
    return NextResponse.json({ holds });
  } catch (error) {
    console.error("GET /api/admin/clearance error:", error);
    return NextResponse.json(
      { error: "Unable to load clearance holds." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = updateClearanceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: getFirstValidationMessage(
            parsed.error,
            "Please review the clearance update details."
          ),
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const remarksNote = input.remarks?.trim()
      ? ` Remarks: "${input.remarks.trim()}"`
      : "";

    if (input.target_type === "user") {
      const [userRow] = await db
        .select({
          id: users.id,
          full_name: users.full_name,
          status: users.status,
        })
        .from(users)
        .where(eq(users.id, input.target_id))
        .limit(1);

      if (!userRow) {
        return NextResponse.json(
          { error: "Registered borrower not found." },
          { status: 404 }
        );
      }

      if (input.status === "Active") {
        // Check if borrower still has unreturned Overdue items
        const [activeOverdue] = await db
          .select({ id: borrowingTransactions.id })
          .from(borrowingTransactions)
          .where(
            and(
              eq(borrowingTransactions.borrower_id, input.target_id),
              eq(borrowingTransactions.status, "Overdue")
            )
          )
          .limit(1);

        if (activeOverdue) {
          return NextResponse.json(
            {
              error:
                "Cannot lift Clearance Freeze while the borrower still has unreturned Overdue equipment. Inspect and return the overdue items first.",
            },
            { status: 409 }
          );
        }
      }

      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({ status: input.status })
          .where(eq(users.id, input.target_id));

        if (input.status === "Active" && input.settle_holds) {
          await tx
            .update(borrowingTransactions)
            .set({ status: "Returned" })
            .where(
              and(
                eq(borrowingTransactions.borrower_id, input.target_id),
                eq(borrowingTransactions.status, "Damaged Hold")
              )
            );
        }
      });

      await createNotification({
        user_id: input.target_id,
        reservation_id: null,
        notification_type:
          input.status === "Active"
            ? "CLEARANCE_FREEZE_LIFTED"
            : "CLEARANCE_FREEZE_APPLIED",
        channel: "Both",
        emailSubject:
          input.status === "Active"
            ? "SupplyTrack: Clearance Freeze Lifted"
            : "SupplyTrack: Clearance Freeze Placed",
        message:
          input.status === "Active"
            ? `Your CSR Clearance Freeze has been lifted by ${auth.user.full_name}. You may now reserve and borrow equipment again.${remarksNote}`
            : `A Clearance Freeze has been placed on your account by ${auth.user.full_name}.${remarksNote}`,
      });
    } else {
      const [walkInRow] = await db
        .select()
        .from(walkInBorrowers)
        .where(eq(walkInBorrowers.id, input.target_id))
        .limit(1);

      if (!walkInRow) {
        return NextResponse.json(
          { error: "Walk-in borrower not found." },
          { status: 404 }
        );
      }

      if (input.status === "Active") {
        const [activeOverdue] = await db
          .select({ id: borrowingTransactions.id })
          .from(borrowingTransactions)
          .where(
            and(
              eq(borrowingTransactions.walk_in_borrower_id, input.target_id),
              eq(borrowingTransactions.status, "Overdue")
            )
          )
          .limit(1);

        if (activeOverdue) {
          return NextResponse.json(
            {
              error:
                "Cannot lift Clearance Freeze while this walk-in borrower still has unreturned Overdue equipment.",
            },
            { status: 409 }
          );
        }
      }

      await db.transaction(async (tx) => {
        await tx
          .update(walkInBorrowers)
          .set({ status: input.status })
          .where(eq(walkInBorrowers.id, input.target_id));

        if (input.status === "Active" && input.settle_holds) {
          await tx
            .update(borrowingTransactions)
            .set({ status: "Returned" })
            .where(
              and(
                eq(borrowingTransactions.walk_in_borrower_id, input.target_id),
                eq(borrowingTransactions.status, "Damaged Hold")
              )
            );
        }
      });
    }

    const holds = await listClearanceHoldRecords();
    return NextResponse.json({ holds });
  } catch (error) {
    console.error("PATCH /api/admin/clearance error:", error);
    return NextResponse.json(
      { error: "Unable to update clearance freeze status." },
      { status: 500 }
    );
  }
}
