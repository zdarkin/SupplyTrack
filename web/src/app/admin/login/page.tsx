import { isDesktopMode } from "@/lib/desktop-mode";
import { AdminLoginForm } from "@/components/admin/admin-login-form";

export const dynamic = "force-dynamic";

export default function AdminLoginPage() {
  return <AdminLoginForm isDesktop={isDesktopMode()} />;
}
