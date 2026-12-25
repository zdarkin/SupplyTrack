import { isDesktopMode } from "@/lib/desktop-mode";
import { getSyncPageDataFromSqlite } from "@/lib/desktop-sqlite";
import { listSyncAuditLogDtos } from "@/lib/sync-logs";
import { SyncManager } from "@/components/admin/sync-manager";

export const dynamic = "force-dynamic";

export default async function SyncPage() {
  if (isDesktopMode()) {
    const { logs, counts } = getSyncPageDataFromSqlite();
    return <SyncManager initialLogs={logs} initialCounts={counts} />;
  }

  const { logs, counts } = await listSyncAuditLogDtos();

  return <SyncManager initialLogs={logs} initialCounts={counts} />;
}
