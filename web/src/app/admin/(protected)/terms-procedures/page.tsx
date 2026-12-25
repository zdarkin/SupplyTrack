import { remoteApiFetch } from "@/lib/desktop-bridge";
import { isDesktopMode } from "@/lib/desktop-mode";
import {
  listInstructors,
  listInventoryPickerOptions,
  listProceduresWithEquipment,
  listTerms,
} from "@/lib/terms-procedures";
import { DesktopOfflineNotice } from "@/components/admin/desktop-offline-notice";
import { TermsProceduresWorkspace } from "@/components/admin/terms-procedures-workspace";

export const dynamic = "force-dynamic";

export default async function AdminTermsProceduresPage() {
  if (isDesktopMode()) {
    const [termsRes, procsRes, instRes, invRes] = await Promise.all([
      remoteApiFetch("/api/admin/terms", { timeoutMs: 5000 }),
      remoteApiFetch("/api/admin/procedures", { timeoutMs: 5000 }),
      remoteApiFetch("/api/admin/instructors", { timeoutMs: 5000 }),
      remoteApiFetch("/api/admin/inventory", { timeoutMs: 5000 }),
    ]);

    if (
      !termsRes.ok ||
      !termsRes.response.ok ||
      !procsRes.ok ||
      !procsRes.response.ok ||
      !instRes.ok ||
      !instRes.response.ok ||
      !invRes.ok ||
      !invRes.response.ok
    ) {
      return <DesktopOfflineNotice sectionName="Terms & Procedures" />;
    }

    const [termsJson, procsJson, instJson, invJson] = await Promise.all([
      termsRes.response.json().catch(() => null),
      procsRes.response.json().catch(() => null),
      instRes.response.json().catch(() => null),
      invRes.response.json().catch(() => null),
    ]);

    const inventoryOptions = Array.isArray(invJson?.items)
      ? invJson.items.map(
          (i: {
            id: number;
            sku_code: string;
            item_name: string;
            category: string;
            available_quantity: number;
            total_quantity: number;
          }) => ({
            id: i.id,
            sku_code: i.sku_code,
            item_name: i.item_name,
            category: i.category,
            available_quantity: i.available_quantity,
            total_quantity: i.total_quantity,
          })
        )
      : [];

    return (
      <TermsProceduresWorkspace
        initialTerms={termsJson?.terms ?? []}
        initialProcedures={procsJson?.procedures ?? []}
        initialInstructors={instJson?.instructors ?? []}
        inventoryOptions={inventoryOptions}
      />
    );
  }

  const [terms, procedures, instructors, inventoryOptions] = await Promise.all([
    listTerms(),
    listProceduresWithEquipment(),
    listInstructors(),
    listInventoryPickerOptions(),
  ]);

  return (
    <TermsProceduresWorkspace
      initialTerms={terms}
      initialProcedures={procedures}
      initialInstructors={instructors}
      inventoryOptions={inventoryOptions}
    />
  );
}
