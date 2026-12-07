import { desc, eq } from "drizzle-orm";
import { db, syncAuditLogs, users } from "@/db";

export interface SyncAuditLogDto {
  id: number;
  admin_id: number;
  admin_name: string;
  client_mutation_id: string;
  action_type: string;
  processed_at: string;
  sync_status: "Synced" | "Conflict Flagged" | "Failed";
}

export async function listSyncAuditLogDtos(): Promise<{
  logs: SyncAuditLogDto[];
  counts: { synced: number; conflict: number; failed: number };
}> {
  const rows = await db
    .select({
      id: syncAuditLogs.id,
      admin_id: syncAuditLogs.admin_id,
      admin_name: users.full_name,
      client_mutation_id: syncAuditLogs.client_mutation_id,
      action_type: syncAuditLogs.action_type,
      processed_at: syncAuditLogs.processed_at,
      sync_status: syncAuditLogs.sync_status,
    })
    .from(syncAuditLogs)
    .innerJoin(users, eq(syncAuditLogs.admin_id, users.id))
    .orderBy(desc(syncAuditLogs.processed_at), desc(syncAuditLogs.id))
    .limit(50);

  let synced = 0;
  let conflict = 0;
  let failed = 0;

  const logs: SyncAuditLogDto[] = rows.map((r) => {
    if (r.sync_status === "Synced") synced += 1;
    else if (r.sync_status === "Conflict Flagged") conflict += 1;
    else failed += 1;

    return {
      id: r.id,
      admin_id: r.admin_id,
      admin_name: r.admin_name,
      client_mutation_id: r.client_mutation_id,
      action_type: r.action_type,
      processed_at:
        r.processed_at instanceof Date
          ? r.processed_at.toISOString()
          : new Date(r.processed_at).toISOString(),
      sync_status: r.sync_status,
    };
  });

  return {
    logs,
    counts: { synced, conflict, failed },
  };
}
