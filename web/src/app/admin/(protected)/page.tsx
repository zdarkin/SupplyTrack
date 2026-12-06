import Link from "next/link";
import { and, eq, lte, sql } from "drizzle-orm";
import {
  ArrowRight,
  Boxes,
  CalendarClock,
  CheckSquare,
  QrCode,
  BarChart3,
} from "lucide-react";
import {
  academicTerms,
  clinicalProcedures,
  db,
  inventoryItems,
  reservations,
  roles,
  users,
} from "@/db";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function AdminCounterOverviewPage() {
  const [skuStats] = await db
    .select({
      totalSkus: sql<number>`COUNT(*)`,
      totalUnits: sql<number>`COALESCE(SUM(${inventoryItems.total_quantity}), 0)`,
      availableUnits: sql<number>`COALESCE(SUM(${inventoryItems.available_quantity}), 0)`,
    })
    .from(inventoryItems);

  const [lowStockStats] = await db
    .select({
      lowStockCount: sql<number>`COUNT(*)`,
    })
    .from(inventoryItems)
    .where(
      lte(inventoryItems.available_quantity, inventoryItems.min_stock_threshold)
    );

  const [procStats] = await db
    .select({
      procedureCount: sql<number>`COUNT(*)`,
    })
    .from(clinicalProcedures);

  const [ciRole] = await db
    .select({ id: roles.id })
    .from(roles)
    .where(eq(roles.role_name, "Clinical Instructor"))
    .limit(1);

  let verifiedCiCount = 0;
  if (ciRole) {
    const [ciStats] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(users)
      .where(and(eq(users.role_id, ciRole.id), eq(users.status, "Active")));
    verifiedCiCount = Number(ciStats?.count ?? 0);
  }

  const [activeTerm] = await db
    .select()
    .from(academicTerms)
    .where(eq(academicTerms.is_active, true))
    .limit(1);

  const [pendingCsrRow] = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(reservations)
    .where(eq(reservations.status, "Pending CSR Review"));

  const pendingCsrCount = Number(pendingCsrRow?.count ?? 0);

  const totalSkus = Number(skuStats?.totalSkus ?? 0);
  const lowStockCount = Number(lowStockStats?.lowStockCount ?? 0);
  const procedureCount = Number(procStats?.procedureCount ?? 0);

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#18181B]">
            Counter Logbook &amp; Master Data Overview
          </h1>
          <p className="mt-0.5 text-sm text-[#52525B]">
            Central Supply Room master catalog, active term controls, and
            curriculum readiness.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/inventory"
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0070A8] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[#005C8A]"
          >
            <Boxes className="h-4 w-4" />
            <span>Manage Inventory</span>
          </Link>
          <Link
            href="/admin/terms-procedures"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-sm font-medium text-[#18181B] transition-colors hover:bg-[#F4F4F5]"
          >
            <CalendarClock className="h-4 w-4" />
            <span>Terms &amp; Procedures</span>
          </Link>
        </div>
      </div>

      {/* Inline hairline-divided metric strip (no floating 4-card KPI grid) */}
      <Card className="border-[#CBD5E1] bg-white shadow-sm">
        <div className="grid grid-cols-2 divide-y divide-[#E2E8F0] sm:grid-cols-5 sm:divide-x sm:divide-y-0">
          <div className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-[#52525B]">
              Tracked SKUs
            </p>
            <p className="mt-1 text-2xl font-bold text-[#18181B] tabular-nums">
              {totalSkus}
            </p>
            <p className="mt-0.5 text-xs text-[#52525B] tabular-nums">
              {Number(skuStats?.availableUnits ?? 0)} /{" "}
              {Number(skuStats?.totalUnits ?? 0)} units ready
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-[#52525B]">
              Low Stock Alerts
            </p>
            <p
              className={`mt-1 text-2xl font-bold tabular-nums ${
                lowStockCount > 0 ? "text-[#991B1B]" : "text-[#166534]"
              }`}
            >
              {lowStockCount}
            </p>
            <p className="mt-0.5 text-xs text-[#52525B]">
              At or below threshold
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-[#52525B]">
              Active Term
            </p>
            <p className="mt-1 text-lg font-bold text-[#18181B] tabular-nums">
              {activeTerm
                ? `AY ${activeTerm.school_year} · T${activeTerm.trimester}`
                : "Unset"}
            </p>
            <p className="mt-0.5 text-xs text-[#52525B]">
              {activeTerm?.reservation_intake_open
                ? "Reservation intake open"
                : "Reservation intake closed"}
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-[#52525B]">
              Procedure Bundles
            </p>
            <p className="mt-1 text-2xl font-bold text-[#18181B] tabular-nums">
              {procedureCount}
            </p>
            <p className="mt-0.5 text-xs text-[#52525B]">
              CNHS curriculum kits
            </p>
          </div>

          <div className="col-span-2 p-4 sm:col-span-1">
            <p className="text-xs font-medium uppercase tracking-wide text-[#52525B]">
              Verified Faculty
            </p>
            <p className="mt-1 text-2xl font-bold text-[#18181B] tabular-nums">
              {verifiedCiCount}
            </p>
            <p className="mt-0.5 text-xs text-[#52525B]">
              Active Clinical Instructors
            </p>
          </div>
        </div>
      </Card>

      {/* Master Data Workspaces + Upcoming Operational Modules */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="border-[#CBD5E1] bg-white shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base font-semibold text-[#18181B]">
                Master Inventory &amp; Calibration Ledger
              </CardTitle>
              <Badge className="bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]">
                Active
              </Badge>
            </div>
            <CardDescription className="text-sm text-[#52525B]">
              Add, edit, or retire reusable apparatus and disposable nursing
              supplies, upload compressed reference photos, and monitor
              calibration deadlines.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link
              href="/admin/inventory"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#005C8A] hover:underline"
            >
              <span>Open Master Inventory</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </CardContent>
        </Card>

        <Card className="border-[#CBD5E1] bg-white shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base font-semibold text-[#18181B]">
                Academic Terms, Procedures &amp; CI Verification
              </CardTitle>
              <Badge className="bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]">
                Active
              </Badge>
            </div>
            <CardDescription className="text-sm text-[#52525B]">
              Configure the active trimester and operating hours, manage
              year-level clinical procedure kits, and verify Clinical Instructor
              accounts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link
              href="/admin/terms-procedures"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#005C8A] hover:underline"
            >
              <span>Open Terms &amp; Procedures</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </CardContent>
        </Card>

        <Card className="border-[#CBD5E1] bg-white shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base font-semibold text-[#18181B]">
                <CheckSquare className="h-4 w-4 text-[#006CA7]" />
                <span>Reservations Review &amp; Two-Tier Approval</span>
              </CardTitle>
              <Badge className="bg-[#DCFCE7] text-[#166534] tabular-nums hover:bg-[#DCFCE7]">
                {pendingCsrCount} Pending CSR
              </Badge>
            </div>
            <CardDescription className="text-sm text-[#52525B]">
              Inspect Clinical Instructor endorsements and direct faculty class
              requests, verify same-day stock sufficiency, and approve or
              decline requests.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link
              href="/admin/reservations"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#005C8A] hover:underline"
            >
              <span>Open Reservations Review</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </CardContent>
        </Card>

        <Card className="border-[#CBD5E1] bg-white shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base font-semibold text-[#18181B]">
                <QrCode className="h-4 w-4 text-[#006CA7]" />
                <span>Counter Checkout &amp; Return Inspection</span>
              </CardTitle>
              <Badge className="bg-[#E7F2F8] text-[#005C8A] hover:bg-[#E7F2F8]">
                Upcoming Slice
              </Badge>
            </div>
            <CardDescription className="text-sm text-[#52525B]">
              Borrower QR scanning, walk-in releases, and return condition
              inspection will connect to this desk workflow.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card className="border-[#CBD5E1] bg-white shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base font-semibold text-[#18181B]">
                <BarChart3 className="h-4 w-4 text-[#006CA7]" />
                <span>Stock Analytics &amp; Offline IndexedDB Sync</span>
              </CardTitle>
              <Badge className="bg-[#E7F2F8] text-[#005C8A] hover:bg-[#E7F2F8]">
                Upcoming Slice
              </Badge>
            </div>
            <CardDescription className="text-sm text-[#52525B]">
              Simple Exponential Smoothing (SES) deficit forecasting, daily
              reconciliation exports, and offline FIFO mutation queue monitoring.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    </div>
  );
}
