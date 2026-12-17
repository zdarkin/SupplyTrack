import { unlink } from "node:fs/promises";
import path from "node:path";
import { del } from "@vercel/blob";
import { asc } from "drizzle-orm";
import { db, inventoryItems, type InventoryItem } from "@/db";

export interface InventorySummary {
  totalSkus: number;
  lowStockCount: number;
  calibrationDueCount: number;
  conditionHoldCount: number;
}

export function getTodayPlusDaysIso(days: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function computeInventorySummary(
  items: InventoryItem[]
): InventorySummary {
  const cutoffDate = getTodayPlusDaysIso(30);
  let lowStockCount = 0;
  let calibrationDueCount = 0;
  let conditionHoldCount = 0;

  for (const item of items) {
    if (item.available_quantity <= item.min_stock_threshold) {
      lowStockCount += 1;
    }
    if (item.calibration_due_at && item.calibration_due_at <= cutoffDate) {
      calibrationDueCount += 1;
    }
    if (
      item.condition_status === "Under Calibration" ||
      item.condition_status === "Damaged"
    ) {
      conditionHoldCount += 1;
    }
  }

  return {
    totalSkus: items.length,
    lowStockCount,
    calibrationDueCount,
    conditionHoldCount,
  };
}

export async function listInventoryWithSummary(filters?: {
  q?: string;
  category?: string;
  itemType?: string;
  filter?: string;
}) {
  const allItems = await db
    .select()
    .from(inventoryItems)
    .orderBy(asc(inventoryItems.sku_code));

  const summary = computeInventorySummary(allItems);
  const categories = Array.from(
    new Set(allItems.map((i) => i.category))
  ).sort((a, b) => a.localeCompare(b));

  const cutoffDate = getTodayPlusDaysIso(30);
  const q = filters?.q?.trim().toLowerCase() ?? "";
  const category = filters?.category?.trim() ?? "";
  const itemType = filters?.itemType?.trim() ?? "all";
  const filter = filters?.filter?.trim() ?? "all";

  const filtered = allItems.filter((item) => {
    if (q) {
      const matchesQuery =
        item.sku_code.toLowerCase().includes(q) ||
        item.item_name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      if (!matchesQuery) return false;
    }

    if (category && category !== "all" && item.category !== category) {
      return false;
    }

    if (itemType === "consumable" && !item.is_disposable) {
      return false;
    }
    if (itemType === "non_consumable" && item.is_disposable) {
      return false;
    }

    if (filter === "low_stock") {
      return item.available_quantity <= item.min_stock_threshold;
    }
    if (filter === "calibration_due") {
      return Boolean(
        item.calibration_due_at && item.calibration_due_at <= cutoffDate
      );
    }
    if (filter === "condition_holds") {
      return (
        item.condition_status === "Under Calibration" ||
        item.condition_status === "Damaged"
      );
    }

    return true;
  });

  return {
    items: filtered,
    summary,
    categories,
  };
}

const LOCAL_UPLOAD_PREFIX = "/api/uploads/inventory/";
const PRIVATE_BLOB_PREFIX = "/api/inventory-images/";
const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9_-]+\.(webp|jpe?g)$/;
const SAFE_BLOB_PATH_REGEX = /^inventory\/[a-zA-Z0-9_-]+\.(webp|jpe?g)$/;

export async function cleanupLocalInventoryImage(
  imageUrl: string | null | undefined
): Promise<void> {
  if (!imageUrl) {
    return;
  }

  if (
    imageUrl.includes(".blob.vercel-storage.com") &&
    process.env.BLOB_READ_WRITE_TOKEN
  ) {
    try {
      await del(imageUrl);
    } catch {
      // Ignore missing blob errors
    }
    return;
  }

  if (
    imageUrl.startsWith(PRIVATE_BLOB_PREFIX) &&
    process.env.BLOB_READ_WRITE_TOKEN
  ) {
    const blobPath = imageUrl.slice(PRIVATE_BLOB_PREFIX.length);
    if (SAFE_BLOB_PATH_REGEX.test(blobPath)) {
      try {
        await del(blobPath);
      } catch {
        // Ignore missing blob errors
      }
    }
    return;
  }

  if (!imageUrl.startsWith(LOCAL_UPLOAD_PREFIX)) {
    return;
  }
  const filename = imageUrl.slice(LOCAL_UPLOAD_PREFIX.length);
  if (!SAFE_FILENAME_REGEX.test(filename)) {
    return;
  }
  const fullPath = path.join(
    process.cwd(),
    "public",
    "uploads",
    "inventory",
    filename
  );
  try {
    await unlink(fullPath);
  } catch {
    // Ignore missing file errors
  }
}
