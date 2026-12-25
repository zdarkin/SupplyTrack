import { eq } from "drizzle-orm";
import { db, roles, users } from "@/db";
import { requirePageRole } from "@/lib/auth/server";
import { getRoleHomePath } from "@/lib/auth/session";
import { remoteApiFetch } from "@/lib/desktop-bridge";
import { isDesktopMode } from "@/lib/desktop-mode";
import { SettingsWorkspace } from "@/components/settings/settings-workspace";

export const dynamic = "force-dynamic";

function getPermissionsSummary(role: string): string {
  switch (role) {
    case "CSR Custodian":
      return "Counter checkout & returns, final request approval, inventory, analytics, terms & procedures, and user management.";
    case "Clinical Instructor":
      return "Class equipment reservations, student request review, and personal identity QR checkout.";
    default:
      return "Catalog browsing, equipment reservations, decline appeals, and personal identity QR checkout.";
  }
}

export default async function SettingsPage() {
  const authUser = await requirePageRole([
    "CSR Custodian",
    "Clinical Instructor",
    "Nursing Student",
  ]);

  if (isDesktopMode()) {
    const remote = await remoteApiFetch("/api/account/settings", {
      timeoutMs: 3500,
    });
    if (remote.ok && remote.response.ok) {
      const data = (await remote.response.json().catch(() => null)) as {
        profile?: {
          id: number;
          role: "CSR Custodian" | "Clinical Instructor" | "Nursing Student";
          id_number: string;
          full_name: string;
          email: string;
          year_level: number | null;
          department: string | null;
          status: "Active" | "Clearance Freeze" | "Inactive";
          theme_preference: "classic" | "dark" | "modern";
          push_notifications_enabled: boolean;
          email_notifications_enabled: boolean;
          permissions_summary: string;
        };
      } | null;
      if (data?.profile) {
        return (
          <SettingsWorkspace
            initialProfile={data.profile}
            backHref={getRoleHomePath(data.profile.role)}
          />
        );
      }
    }

    return (
      <SettingsWorkspace
        initialProfile={{
          ...authUser,
          theme_preference: "classic",
          push_notifications_enabled: false,
          email_notifications_enabled: true,
          permissions_summary: getPermissionsSummary(authUser.role),
        }}
        backHref={getRoleHomePath(authUser.role)}
      />
    );
  }

  const [row] = await db
    .select({
      id: users.id,
      role: roles.role_name,
      id_number: users.id_number,
      full_name: users.full_name,
      email: users.email,
      year_level: users.year_level,
      department: users.department,
      status: users.status,
      theme_preference: users.theme_preference,
      push_notifications_enabled: users.push_notifications_enabled,
      email_notifications_enabled: users.email_notifications_enabled,
    })
    .from(users)
    .innerJoin(roles, eq(users.role_id, roles.id))
    .where(eq(users.id, authUser.id))
    .limit(1);

  const initialProfile = {
    id: row?.id ?? authUser.id,
    role: row?.role ?? authUser.role,
    id_number: row?.id_number ?? authUser.id_number,
    full_name: row?.full_name ?? authUser.full_name,
    email: row?.email ?? authUser.email,
    year_level: row?.year_level ?? authUser.year_level,
    department: row?.department ?? authUser.department,
    status: row?.status ?? authUser.status,
    theme_preference: row?.theme_preference ?? "classic",
    push_notifications_enabled: row?.push_notifications_enabled ?? true,
    email_notifications_enabled: row?.email_notifications_enabled ?? true,
    permissions_summary: getPermissionsSummary(row?.role ?? authUser.role),
  };

  return (
    <SettingsWorkspace
      initialProfile={initialProfile}
      backHref={getRoleHomePath(initialProfile.role)}
    />
  );
}
