import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import {
  borrowingItems,
  db,
  inventoryItems,
  procedureEquipment,
  reservationItems,
} from "@/db";
import { requireRole } from "@/lib/auth/server";
import { isDuplicateKeyError } from "@/lib/db-errors";
import { cleanupLocalInventoryImage } from "@/lib/inventory";
import {
  getFirstValidationMessage,
  updateInventoryItemSchema,
} from "@/lib/validations";

function parsePositiveId(raw: string): number | null {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    return null;
  }
  return num;
}

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const itemId = parsePositiveId(context.params.id);
  if (!itemId) {
    return NextResponse.json(
      { error: "Invalid inventory item ID." },
      { status: 400 }
    );
  }

  try {
    const [existing] = await db
      .select()
      .from(inventoryItems)
      .where(eq(inventoryItems.id, itemId))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Inventory item not found." },
        { status: 404 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = updateInventoryItemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: getFirstValidationMessage(
            parsed.error,
            "Please review the apparatus details."
          ),
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const nextImageUrl = input.image_url || null;

    await db
      .update(inventoryItems)
      .set({
        sku_code: input.sku_code.trim().toUpperCase(),
        item_name: input.item_name.trim(),
        category: input.category.trim(),
        is_disposable: input.is_disposable,
        total_quantity: input.total_quantity,
        available_quantity: input.available_quantity,
        min_stock_threshold: input.min_stock_threshold,
        condition_status: input.condition_status,
        calibration_due_at: input.calibration_due_at || null,
        image_url: nextImageUrl,
      })
      .where(eq(inventoryItems.id, itemId));

    if (existing.image_url && existing.image_url !== nextImageUrl) {
      await cleanupLocalInventoryImage(existing.image_url);
    }

    const [updatedItem] = await db
      .select()
      .from(inventoryItems)
      .where(eq(inventoryItems.id, itemId))
      .limit(1);

    return NextResponse.json({ item: updatedItem });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        { error: "An apparatus with this SKU code already exists." },
        { status: 409 }
      );
    }
    console.error("PATCH /api/admin/inventory/[id] error:", error);
    return NextResponse.json(
      { error: "Unable to update inventory apparatus." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: { id: string } }
) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const itemId = parsePositiveId(context.params.id);
  if (!itemId) {
    return NextResponse.json(
      { error: "Invalid inventory item ID." },
      { status: 400 }
    );
  }

  try {
    const [existing] = await db
      .select()
      .from(inventoryItems)
      .where(eq(inventoryItems.id, itemId))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Inventory item not found." },
        { status: 404 }
      );
    }

    const [[procRef], [resRef], [borRef]] = await Promise.all([
      db
        .select({ count: sql<number>`COUNT(*)` })
        .from(procedureEquipment)
        .where(eq(procedureEquipment.item_id, itemId)),
      db
        .select({ count: sql<number>`COUNT(*)` })
        .from(reservationItems)
        .where(eq(reservationItems.item_id, itemId)),
      db
        .select({ count: sql<number>`COUNT(*)` })
        .from(borrowingItems)
        .where(eq(borrowingItems.item_id, itemId)),
    ]);

    const procCount = Number(procRef?.count ?? 0);
    const resCount = Number(resRef?.count ?? 0);
    const borCount = Number(borRef?.count ?? 0);

    if (procCount > 0 || resCount > 0 || borCount > 0) {
      const reasons: string[] = [];
      if (procCount > 0) {
        reasons.push(`${procCount} clinical procedure bundle(s)`);
      }
      if (resCount > 0) {
        reasons.push(`${resCount} reservation(s)`);
      }
      if (borCount > 0) {
        reasons.push(`${borCount} borrowing transaction(s)`);
      }
      return NextResponse.json(
        {
          error: `Cannot delete ${existing.sku_code} because it is used in ${reasons.join(", ")}.`,
        },
        { status: 409 }
      );
    }

    await db.delete(inventoryItems).where(eq(inventoryItems.id, itemId));
    await cleanupLocalInventoryImage(existing.image_url);

    return NextResponse.json({ deletedId: itemId });
  } catch (error) {
    console.error("DELETE /api/admin/inventory/[id] error:", error);
    return NextResponse.json(
      { error: "Unable to delete inventory apparatus." },
      { status: 500 }
    );
  }
}
