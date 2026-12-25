import {
  computeInventorySummary,
  listInventoryWithSummary,
} from "@/lib/inventory";
import { remoteApiFetch } from "@/lib/desktop-bridge";
import { isDesktopMode } from "@/lib/desktop-mode";
import { listInventoryFromSqlite } from "@/lib/desktop-sqlite";
import { InventoryManager } from "@/components/admin/inventory-manager";

export const dynamic = "force-dynamic";

export default async function AdminInventoryPage() {
  if (isDesktopMode()) {
    const remote = await remoteApiFetch("/api/admin/inventory", {
      timeoutMs: 4500,
    });
    if (remote.ok && remote.response.ok) {
      const data = (await remote.response.json().catch(() => null)) as Awaited<
        ReturnType<typeof listInventoryWithSummary>
      > | null;
      if (data?.items && data?.summary && data?.categories) {
        return (
          <InventoryManager
            initialItems={data.items}
            initialSummary={data.summary}
            initialCategories={data.categories}
          />
        );
      }
    }

    // Offline fallback: read-only cached stock from SQLite
    const cachedItems = listInventoryFromSqlite();
    const categories = Array.from(new Set(cachedItems.map((i) => i.category))).sort();
    const summary = computeInventorySummary(cachedItems);

    return (
      <div className="space-y-4">
        <div
          role="status"
          className="rounded-xl border border-[#FDE68A] bg-[#FEF3C7] px-4 py-2.5 text-xs font-medium text-[#92400E]"
        >
          Offline mode: showing saved inventory levels. Connect to the internet to add or edit items.
        </div>
        <InventoryManager
          initialItems={cachedItems}
          initialSummary={summary}
          initialCategories={categories}
        />
      </div>
    );
  }

  const { items, summary, categories } = await listInventoryWithSummary();

  return (
    <InventoryManager
      initialItems={items}
      initialSummary={summary}
      initialCategories={categories}
    />
  );
}
