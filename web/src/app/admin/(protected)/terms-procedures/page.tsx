import {
  listInstructors,
  listInventoryPickerOptions,
  listProceduresWithEquipment,
  listTerms,
} from "@/lib/terms-procedures";
import { TermsProceduresWorkspace } from "@/components/admin/terms-procedures-workspace";

export const dynamic = "force-dynamic";

export default async function AdminTermsProceduresPage() {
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
