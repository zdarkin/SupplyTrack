import { asc, eq, inArray, sql } from "drizzle-orm";
import { borrowingTransactions, db, roles, users } from "@/db";
import { requirePageRole } from "@/lib/auth/server";
import { remoteApiFetch } from "@/lib/desktop-bridge";
import { isDesktopMode } from "@/lib/desktop-mode";
import { DesktopOfflineNotice } from "@/components/admin/desktop-offline-notice";
import {
  UsersWorkspace,
  type ManagedUserRow,
} from "@/components/admin/users-workspace";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const user = await requirePageRole(["CSR Custodian"]);

  if (isDesktopMode()) {
    const remote = await remoteApiFetch("/api/admin/users", {
      timeoutMs: 5000,
    });
    if (!remote.ok || !remote.response.ok) {
      return <DesktopOfflineNotice sectionName="Users" />;
    }
    const data = (await remote.response.json().catch(() => null)) as {
      users?: ManagedUserRow[];
    } | null;
    if (!Array.isArray(data?.users)) {
      return <DesktopOfflineNotice sectionName="Users" />;
    }
    return <UsersWorkspace initialUsers={data.users} currentUserId={user.id} />;
  }

  const rows = await db
    .select({
      id: users.id,
      role: roles.role_name,
      id_number: users.id_number,
      full_name: users.full_name,
      email: users.email,
      year_level: users.year_level,
      department: users.department,
      status: users.status,
    })
    .from(users)
    .innerJoin(roles, eq(users.role_id, roles.id))
    .orderBy(asc(roles.role_name), asc(users.full_name));

  const activeBorrowingRows = await db
    .select({
      borrower_id: borrowingTransactions.borrower_id,
      count: sql<number>`COUNT(*)`,
    })
    .from(borrowingTransactions)
    .where(inArray(borrowingTransactions.status, ["Borrowed", "Overdue"]))
    .groupBy(borrowingTransactions.borrower_id);

  const activeBorrowingsMap = new Map<number, number>();
  for (const row of activeBorrowingRows) {
    if (row.borrower_id) {
      activeBorrowingsMap.set(row.borrower_id, Number(row.count));
    }
  }

  const initialUsers: ManagedUserRow[] = rows.map((row) => ({
    ...row,
    active_borrowings: activeBorrowingsMap.get(row.id) ?? 0,
  }));

  return (
    <UsersWorkspace initialUsers={initialUsers} currentUserId={user.id} />
  );
}
