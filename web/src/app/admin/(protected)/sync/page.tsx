import { listSyncAuditLogDtos } from "@/lib/sync-logs";
import { SyncManager } from "@/components/admin/sync-manager";

export const dynamic = "force-dynamic";

export default async function SyncPage() {
  const { logs, counts } = await listSyncAuditLogDtos();

  return <SyncManager initialLogs={logs} initialCounts={counts} />;
}
