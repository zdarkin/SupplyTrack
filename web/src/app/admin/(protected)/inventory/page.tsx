import { listInventoryWithSummary } from "@/lib/inventory";
import { InventoryManager } from "@/components/admin/inventory-manager";

export const dynamic = "force-dynamic";

export default async function AdminInventoryPage() {
  const { items, summary, categories } = await listInventoryWithSummary();

  return (
    <InventoryManager
      initialItems={items}
      initialSummary={summary}
      initialCategories={categories}
    />
  );
}
