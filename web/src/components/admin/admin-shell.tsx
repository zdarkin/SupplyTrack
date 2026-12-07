"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  Boxes,
  CalendarClock,
  CheckSquare,
  ClipboardCheck,
  CloudOff,
  LayoutDashboard,
  Loader2,
  LogOut,
  QrCode,
  RefreshCw,
} from "lucide-react";
import type { AuthenticatedUser } from "@/lib/auth/server";
import {
  OfflineSyncProvider,
  useOfflineSync,
} from "@/components/admin/offline-sync-provider";
import { HtuSeal } from "@/components/brand/seals";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { Badge } from "@/components/ui/badge";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";

export interface AdminShellTermSummary {
  school_year: string;
  trimester: number;
  reservation_intake_open: boolean;
}

interface AdminShellProps {
  user: AuthenticatedUser;
  activeTerm: AdminShellTermSummary | null;
  lowStockCount: number;
  pendingReservationsCount: number;
  pendingReturnsCount: number;
  children: React.ReactNode;
}

interface NavItem {
  title: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

function getInitials(fullName: string): string {
  const parts = fullName
    .replace(/,.*$/, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "CR";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const ROUTE_TITLES: Record<string, string> = {
  "/admin": "Counter Logbook",
  "/admin/checkout": "Scan & Checkout",
  "/admin/returns": "Return Inspection",
  "/admin/reservations": "Reservations Review",
  "/admin/inventory": "Master Inventory & Clearance Manager",
  "/admin/terms-procedures":
    "Academic Terms, Clinical Procedures & CI Accounts",
  "/admin/analytics": "Stock Data Analytics & Shortage Forecasting",
  "/admin/sync": "Offline Mode & Sync Queue",
};

export function AdminShell(props: AdminShellProps) {
  return (
    <OfflineSyncProvider>
      <AdminShellInner {...props} />
    </OfflineSyncProvider>
  );
}

function AdminShellInner({
  user,
  activeTerm,
  lowStockCount,
  pendingReservationsCount,
  pendingReturnsCount,
  children,
}: AdminShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = React.useState(false);
  const { isOnline, isSyncing, pendingCount } = useOfflineSync();

  const operationsNav: NavItem[] = [
    { title: "Counter Logbook", href: "/admin", icon: LayoutDashboard },
    { title: "Scan & Checkout", href: "/admin/checkout", icon: QrCode },
    {
      title: "Return Inspection",
      href: "/admin/returns",
      icon: ClipboardCheck,
      badge: pendingReturnsCount > 0 ? pendingReturnsCount : undefined,
    },
    {
      title: "Reservations",
      href: "/admin/reservations",
      icon: CheckSquare,
      badge:
        pendingReservationsCount > 0 ? pendingReservationsCount : undefined,
    },
  ];

  const managementNav: NavItem[] = [
    {
      title: "Master Inventory",
      href: "/admin/inventory",
      icon: Boxes,
      badge: lowStockCount > 0 ? lowStockCount : undefined,
    },
    {
      title: "Terms & Procedures",
      href: "/admin/terms-procedures",
      icon: CalendarClock,
    },
  ];

  const insightsNav: NavItem[] = [
    { title: "Stock Analytics", href: "/admin/analytics", icon: BarChart3 },
    {
      title: "Sync Queue",
      href: "/admin/sync",
      icon: RefreshCw,
      badge: pendingCount > 0 ? pendingCount : undefined,
    },
  ];

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/admin/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  const pageTitle = ROUTE_TITLES[pathname] ?? "CSR Custodian Workstation";

  const renderGroup = (label: string, items: NavItem[]) => (
    <SidebarGroup>
      <SidebarGroupLabel className="px-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8EC5EA]">
        {label}
      </SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu className="gap-1 px-1">
          {items.map((item) => {
            const isActive =
              item.href === "/admin"
                ? pathname === "/admin"
                : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <SidebarMenuItem key={item.href}>
                <SidebarMenuButton
                  asChild
                  isActive={isActive}
                  tooltip={item.title}
                  className={
                    isActive
                      ? "bg-white font-semibold text-[#006CA7] shadow-sm hover:bg-white hover:text-[#006CA7]"
                      : "text-[#E0F2FE] hover:bg-[#005A8C] hover:text-white"
                  }
                >
                  <Link href={item.href}>
                    <Icon className="h-4 w-4" />
                    <span>{item.title}</span>
                  </Link>
                </SidebarMenuButton>
                {item.badge !== undefined ? (
                  <SidebarMenuBadge
                    className={
                      isActive
                        ? "bg-[#006CA7] text-white"
                        : "bg-[#005A8C] text-[#E0F2FE]"
                    }
                  >
                    {item.badge}
                  </SidebarMenuBadge>
                ) : null}
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );

  return (
    <SidebarProvider>
      <Sidebar
        collapsible="icon"
        className="border-r border-[#005A8C] bg-[#006CA7] text-[#E0F2FE] print:hidden"
      >
        <SidebarHeader className="border-b border-[#005A8C] px-3 py-4">
          <Link
            href="/admin"
            className="flex items-center gap-3 rounded-lg px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8EC5EA]"
          >
            <HtuSeal className="h-9 w-9 shrink-0" />
            <div className="min-w-0 group-data-[collapsible=icon]:hidden">
              <p className="truncate font-serif text-lg font-bold leading-tight text-white">
                SupplyTrack
              </p>
              <p className="truncate text-[11px] font-medium text-[#8EC5EA]">
                HTU CNHS &bull; CSR Desk
              </p>
            </div>
          </Link>
        </SidebarHeader>

        <SidebarContent className="py-2">
          {renderGroup("Operations", operationsNav)}
          {renderGroup("Management", managementNav)}
          {renderGroup("Insights", insightsNav)}
        </SidebarContent>

        <SidebarFooter className="border-t border-[#005A8C] p-3">
          <div className="flex items-center justify-between gap-2.5 rounded-xl bg-[#005A8C] p-2.5 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-1.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-[#006CA7]">
                {getInitials(user.full_name)}
              </div>
              <div className="min-w-0 group-data-[collapsible=icon]:hidden">
                <p className="truncate text-xs font-semibold text-white">
                  {user.full_name}
                </p>
                <p className="truncate text-[11px] text-[#8EC5EA]">
                  {user.role}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              title="Sign Out"
              aria-label="Sign Out"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#E0F2FE] transition-colors hover:bg-[#004C78] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50 group-data-[collapsible=icon]:hidden"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset className="min-w-0 bg-[#DCDFE4] print:bg-white">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[#CBD5E1] bg-white px-4 sm:px-6 print:hidden">
          <div className="flex min-w-0 items-center gap-3">
            <SidebarTrigger className="text-[#3F4756] hover:bg-[#F4F4F5] hover:text-[#18181B]" />
            <div className="h-5 w-px bg-[#E2E8F0]" aria-hidden="true" />
            <p className="truncate text-sm font-semibold text-[#18181B]">
              {pageTitle}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {activeTerm ? (
              <Link href="/admin/terms-procedures">
                <Badge
                  className={
                    activeTerm.reservation_intake_open
                      ? "border border-[#BBF7D0] bg-[#DCFCE7] text-[#166534] tabular-nums hover:bg-[#DCFCE7]"
                      : "border border-[#FDE68A] bg-[#FEF3C7] text-[#92400E] tabular-nums hover:bg-[#FEF3C7]"
                  }
                >
                  AY {activeTerm.school_year} &bull; Tri {activeTerm.trimester}{" "}
                  &bull;{" "}
                  {activeTerm.reservation_intake_open
                    ? "Intake Open"
                    : "Intake Closed"}
                </Badge>
              </Link>
            ) : (
              <Link href="/admin/terms-procedures">
                <Badge className="bg-[#FEF3C7] text-[#92400E] hover:bg-[#FEF3C7]">
                  No Active Term
                </Badge>
              </Link>
            )}
            {!isOnline ? (
              <Link href="/admin/sync">
                <Badge className="inline-flex items-center gap-1 border border-[#FDE68A] bg-[#FEF3C7] text-[#92400E] hover:bg-[#FEF3C7]">
                  <CloudOff className="h-3 w-3" />
                  <span>
                    {pendingCount > 0
                      ? `Offline · ${pendingCount} Queued`
                      : "Offline Mode"}
                  </span>
                </Badge>
              </Link>
            ) : isSyncing ? (
              <Link href="/admin/sync">
                <Badge className="inline-flex items-center gap-1 border border-[#BAE6FD] bg-[#E7F2F8] text-[#005C8A] hover:bg-[#E7F2F8]">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  <span>Syncing...</span>
                </Badge>
              </Link>
            ) : pendingCount > 0 ? (
              <Link href="/admin/sync">
                <Badge className="inline-flex items-center gap-1 border border-[#FDE68A] bg-[#FEF3C7] text-[#92400E] tabular-nums hover:bg-[#FEF3C7]">
                  <RefreshCw className="h-3 w-3" />
                  <span>{pendingCount} Queued for Sync</span>
                </Badge>
              </Link>
            ) : (
              <Badge className="hidden items-center gap-1 border border-[#CBD5E1] bg-[#F8FAFC] text-[#3F4756] sm:inline-flex">
                <Activity className="h-3 w-3 text-[#166534]" />
                <span>Online</span>
              </Badge>
            )}
            <NotificationBell variant="on-white" />
          </div>
        </header>

        <div className="flex-1 p-4 sm:p-6 print:p-0">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
