import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, inventoryItems } from "@/db";
import { requireRole } from "@/lib/auth/server";
import { isDuplicateKeyError } from "@/lib/db-errors";
import { listInventoryWithSummary } from "@/lib/inventory";
import {
  getFirstValidationMessage,
  inventoryItemSchema,
} from "@/lib/validations";

export async function GET(request: Request) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { searchParams } = new URL(request.url);
    const data = await listInventoryWithSummary({
      q: searchParams.get("q") ?? undefined,
      category: searchParams.get("category") ?? undefined,
      itemType: searchParams.get("itemType") ?? undefined,
      filter: searchParams.get("filter") ?? undefined,
    });

    return NextResponse.json(data);
  } catch (error) {
    console.error("GET /api/admin/inventory error:", error);
    return NextResponse.json(
      { error: "Unable to load inventory ledger." },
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
    const parsed = inventoryItemSchema.safeParse(body);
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
    const normalizedSku = input.sku_code.trim().toUpperCase();

    const [insertResult] = await db.insert(inventoryItems).values({
      sku_code: normalizedSku,
      item_name: input.item_name.trim(),
      category: input.category.trim(),
      is_disposable: input.is_disposable,
      total_quantity: input.total_quantity,
      available_quantity: input.available_quantity,
      min_stock_threshold: input.min_stock_threshold,
      condition_status: input.condition_status,
      calibration_due_at: input.calibration_due_at || null,
      image_url: input.image_url || null,
    });

    const [createdItem] = await db
      .select()
      .from(inventoryItems)
      .where(eq(inventoryItems.id, Number(insertResult.insertId)))
      .limit(1);

    return NextResponse.json({ item: createdItem }, { status: 201 });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        { error: "An apparatus with this SKU code already exists." },
        { status: 409 }
      );
    }
    console.error("POST /api/admin/inventory error:", error);
    return NextResponse.json(
      { error: "Unable to create inventory apparatus." },
      { status: 500 }
    );
  }
}
