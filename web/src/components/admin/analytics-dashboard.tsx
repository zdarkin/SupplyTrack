"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  Download,
  Loader2,
  Printer,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  Wrench,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import type {
  CalibrationAlertStatus,
  ForecastRiskLevel,
  StockAnalyticsReport,
} from "@/lib/analytics";
import {
  UserFacingError,
  formatDateTimeLabel,
  formatShortDate,
  getSafeErrorMessage,
} from "@/lib/format";
import {
  getStatusTabTriggerClass,
  getStatusTextClass,
  type SemanticTone,
} from "@/lib/status-colors";
import { pluralize } from "@/lib/format";
import { CnhsSeal, HtuSeal } from "@/components/brand/seals";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SearchableCombobox } from "@/components/ui/searchable-combobox";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface AnalyticsDashboardProps {
  initialReport: StockAnalyticsReport;
}

type AnalyticsTab = "forecast" | "demand" | "condition" | "daily";
type RiskFilter = "all" | ForecastRiskLevel;

function getRiskBadgeClass(risk: ForecastRiskLevel): string {
  switch (risk) {
    case "Deficit Alert":
      return "bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]";
    case "Watch":
      return "bg-[#FEF3C7] text-[#92400E] hover:bg-[#FEF3C7]";
    case "Healthy":
    default:
      return "bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]";
  }
}

function getCalibrationBadgeClass(status: CalibrationAlertStatus): string {
  switch (status) {
    case "Overdue":
    case "Damaged":
      return "bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]";
    case "Due Soon":
    case "Under Calibration":
      return "bg-[#FEF3C7] text-[#92400E] hover:bg-[#FEF3C7]";
    case "Scheduled":
    default:
      return "bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]";
  }
}

export function AnalyticsDashboard({ initialReport }: AnalyticsDashboardProps) {
  const [report, setReport] = useState<StockAnalyticsReport>(initialReport);
  const [days, setDays] = useState<number>(initialReport.days);
  const [alpha, setAlpha] = useState<number>(initialReport.alpha);
  const [activeTab, setActiveTab] = useState<AnalyticsTab>("forecast");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  const [selectedItemId, setSelectedItemId] = useState<number>(
    initialReport.shortage_forecasts[0]?.item_id ?? 0
  );
  const [riskFilter, setRiskFilter] = useState<RiskFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    setMounted(true);
  }, []);

  async function refreshReport(nextDays: number, nextAlpha: number) {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetch(
        `/api/admin/analytics?days=${nextDays}&alpha=${nextAlpha}`,
        { cache: "no-store" }
      );
      const data = (await response.json()) as {
        report?: StockAnalyticsReport;
        error?: string;
      };
      if (!response.ok || !data.report) {
        throw new UserFacingError(
          data.error ?? "Unable to load stock analytics right now."
        );
      }
      setReport(data.report);
      if (
        !data.report.shortage_forecasts.some(
          (row) => row.item_id === selectedItemId
        )
      ) {
        setSelectedItemId(data.report.shortage_forecasts[0]?.item_id ?? 0);
      }
    } catch (error) {
      const message = getSafeErrorMessage(
        error,
        "Unable to load stock analytics right now. Please try again."
      );
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  function handleDaysChange(nextDays: number) {
    setDays(nextDays);
    void refreshReport(nextDays, alpha);
  }

  function handleAlphaChange(nextAlpha: number) {
    setAlpha(nextAlpha);
    void refreshReport(days, nextAlpha);
  }

  function handleExportCsv() {
    window.location.assign(
      `/api/admin/analytics/export?days=${days}&alpha=${alpha}`
    );
  }

  const sortedForecastComboboxOptions = useMemo(
    () =>
      [...report.shortage_forecasts].sort((a, b) =>
        a.item_name.localeCompare(b.item_name, undefined, {
          numeric: true,
          sensitivity: "base",
        })
      ),
    [report.shortage_forecasts]
  );

  const selectedForecastItem = useMemo(() => {
    return (
      report.shortage_forecasts.find((row) => row.item_id === selectedItemId) ??
      report.shortage_forecasts[0] ??
      null
    );
  }, [report.shortage_forecasts, selectedItemId]);

  const filteredForecastRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return report.shortage_forecasts.filter((row) => {
      if (riskFilter !== "all" && row.risk_level !== riskFilter) {
        return false;
      }
      if (!q) return true;
      return (
        row.item_name.toLowerCase().includes(q) ||
        row.sku_code.toLowerCase().includes(q) ||
        row.category.toLowerCase().includes(q)
      );
    });
  }, [report.shortage_forecasts, riskFilter, searchQuery]);

  const procurementAttentionRows = useMemo(
    () =>
      report.shortage_forecasts.filter(
        (row) => row.risk_level !== "Healthy" || row.recommended_restock > 0
      ),
    [report.shortage_forecasts]
  );

  const exportCsvUrl = `/api/admin/analytics/export?days=${days}&alpha=${alpha}`;

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Interactive Screen Content (hidden when printing formal report) */}
      <div className="space-y-5 print:hidden">
        {/* Page Header & Controls */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[#18181B]">Analytics</h1>
            <p className="mt-0.5 text-sm text-[#52525B] tabular-nums">
              {report.active_term_label}. Updated{" "}
              {formatDateTimeLabel(report.generated_at_iso)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="analytics-window"
              className="flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#3F4756]"
            >
              <span>Window</span>
              <select
                id="analytics-window"
                name="analytics_window"
                aria-label="Lookback window"
                value={days}
                disabled={loading}
                onChange={(e) => handleDaysChange(Number(e.target.value))}
                className="bg-transparent font-semibold text-[#18181B] focus:outline-none"
              >
                <option value={30}>Last 30 Days</option>
                <option value={60}>Last 60 Days</option>
                <option value={90}>Last 90 Days</option>
              </select>
            </label>

            <label
              htmlFor="analytics-alpha"
              className="flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#3F4756]"
            >
              <span>Sensitivity</span>
              <select
                id="analytics-alpha"
                name="analytics_alpha"
                aria-label="Forecast sensitivity"
                value={alpha}
                disabled={loading}
                onChange={(e) => handleAlphaChange(Number(e.target.value))}
                className="bg-transparent font-semibold text-[#18181B] focus:outline-none"
              >
                <option value={0.2}>Stable (0.20)</option>
                <option value={0.3}>Balanced (0.30)</option>
                <option value={0.5}>Responsive (0.50)</option>
                <option value={0.7}>High Sensitivity (0.70)</option>
              </select>
            </label>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => void refreshReport(days, alpha)}
              className="h-9 border-[#CBD5E1] bg-white text-xs font-semibold text-[#18181B]"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Refresh</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-9 border-[#CBD5E1] bg-white text-xs font-semibold text-[#18181B]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export</span>
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={() => window.print()}
              className="h-9 bg-[#0070A8] text-xs font-semibold text-white hover:bg-[#005C8A]"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print</span>
            </Button>
          </div>
        </div>

        {loadError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-200 bg-[#FEE2E2] p-3.5 text-sm font-medium text-[#991B1B]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{loadError}</span>
          </div>
        ) : null}

        {/* Inline Hairline-Divided 4-Metric Strip */}
        <Card className="border-[#CBD5E1] bg-white shadow-sm">
          <div className="grid grid-cols-2 divide-y divide-[#E2E8F0] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            {(() => {
              const shortageTone: SemanticTone =
                report.summary.deficit_alert_count > 0 ? "danger" : "approved";
              const damageTone: SemanticTone =
                report.summary.overall_damage_rate_pct > 5
                  ? "danger"
                  : report.summary.overall_damage_rate_pct > 0
                    ? "pending"
                    : "approved";
              return (
                <>
                  <div className="p-4">
                    <p
                      className={`text-xs font-semibold ${getStatusTextClass(shortageTone)}`}
                    >
                      Shortages
                    </p>
                    <p
                      className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass(shortageTone)}`}
                    >
                      {report.summary.deficit_alert_count}
                    </p>
                    <p className="mt-0.5 text-xs text-[#52525B] tabular-nums">
                      {report.summary.watch_count} on watch list
                    </p>
                  </div>

                  <div className="p-4">
                    <p
                      className={`text-xs font-semibold ${getStatusTextClass("active")}`}
                    >
                      Borrowed
                    </p>
                    <p
                      className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass("active")}`}
                    >
                      {report.summary.total_units_borrowed}
                    </p>
                    <p className="mt-0.5 text-xs text-[#52525B] tabular-nums">
                      {report.summary.total_checkouts} checkouts
                    </p>
                  </div>

                  <div className="p-4">
                    <p
                      className={`text-xs font-semibold ${getStatusTextClass("active")}`}
                    >
                      Peak
                    </p>
                    <p
                      className={`mt-1 text-xl font-bold tabular-nums ${getStatusTextClass("active")}`}
                    >
                      {report.summary.peak_window_label}
                    </p>
                    <p className="mt-0.5 text-xs text-[#52525B]">
                      Highest counter traffic
                    </p>
                  </div>

                  <div className="p-4">
                    <p
                      className={`text-xs font-semibold ${getStatusTextClass(damageTone)}`}
                    >
                      Damage
                    </p>
                    <p
                      className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass(damageTone)}`}
                    >
                      {report.summary.overall_damage_rate_pct}%
                    </p>
                    <p className="mt-0.5 text-xs text-[#52525B] tabular-nums">
                      {report.summary.calibration_attention_count} calibration alerts
                    </p>
                  </div>
                </>
              );
            })()}
          </div>
        </Card>

        {/* Main 4-Tab Analytics Workspace */}
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as AnalyticsTab)}
        >
          <TabsList className="h-auto flex-wrap gap-1 bg-[#F4F4F5] p-1">
            <TabsTrigger
              value="forecast"
              className={`px-3 py-1.5 text-xs ${getStatusTabTriggerClass("danger")}`}
            >
              Forecast
            </TabsTrigger>
            <TabsTrigger
              value="demand"
              className={`px-3 py-1.5 text-xs ${getStatusTabTriggerClass("active")}`}
            >
              Demand
            </TabsTrigger>
            <TabsTrigger
              value="condition"
              className={`px-3 py-1.5 text-xs ${getStatusTabTriggerClass("pending")}`}
            >
              Condition
            </TabsTrigger>
            <TabsTrigger
              value="daily"
              className={`px-3 py-1.5 text-xs ${getStatusTabTriggerClass("approved")}`}
            >
              Daily
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: SHORTAGE FORECAST (SES + UPCOMING RESERVATIONS) */}
          <TabsContent value="forecast" className="mt-4 space-y-5">
            <Card className="border-[#CBD5E1] bg-white shadow-sm">
              <CardHeader className="flex flex-col gap-3 border-b border-[#E2E8F0] pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2 text-lg font-bold text-[#18181B]">
                    <TrendingUp
                      className="h-4 w-4 text-[#006CA7]"
                      aria-hidden="true"
                    />
                    <span>Weekly Demand vs. Simple Exponential Smoothing Forecast</span>
                  </CardTitle>
                  <CardDescription className="text-xs text-[#52525B]">
                    Tracks weekly borrowed units against smoothed demand forecasts
                    (&alpha; = {report.alpha.toFixed(2)}) to detect shortfalls
                    before clinical return demonstrations.
                  </CardDescription>
                </div>

                {report.shortage_forecasts.length > 0 ? (
                  <div className="w-full max-w-sm">
                    <SearchableCombobox
                      id="analytics-apparatus-select"
                      name="analytics_apparatus"
                      ariaLabel="Select apparatus for demand trend chart"
                      value={String(selectedForecastItem?.item_id ?? "")}
                      onChange={(val) => setSelectedItemId(Number(val))}
                      placeholder="Select apparatus..."
                      searchPlaceholder="Search apparatus or SKU..."
                      emptyMessage="No matching apparatus."
                      triggerClassName="min-h-9 py-1.5 text-xs"
                      options={sortedForecastComboboxOptions.map((row) => ({
                        value: String(row.item_id),
                        label: row.item_name,
                        meta: row.sku_code,
                        keywords: `${row.sku_code} ${row.risk_level}`,
                        tone:
                          row.risk_level === "Deficit Alert"
                            ? "danger"
                            : row.risk_level === "Watch"
                              ? "warning"
                              : "default",
                      }))}
                    />
                  </div>
                ) : null}
              </CardHeader>

              <CardContent className="pt-5">
                {selectedForecastItem && mounted ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#3F4756] tabular-nums">
                      <span>
                        Next-week forecast:{" "}
                        <strong className="text-[#005C8A]">
                          {pluralize(selectedForecastItem.ses_forecast, "unit")}
                        </strong>{" "}
                        <span className="ml-3 border-l border-[#CBD5E1] pl-3">Reserved for the next 7 days:</span>{" "}
                        <strong className="text-[#18181B]">
                          {pluralize(selectedForecastItem.upcoming_reserved, "unit")}
                        </strong>{" "}
                        <span className="ml-3 border-l border-[#CBD5E1] pl-3">In stock:</span>{" "}
                        <strong className="text-[#18181B]">
                          {selectedForecastItem.available_quantity}
                        </strong>
                      </span>
                      <Badge
                        className={getRiskBadgeClass(
                          selectedForecastItem.risk_level
                        )}
                      >
                        {selectedForecastItem.risk_level}
                      </Badge>
                    </div>

                    <div className="h-72 w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart
                          data={selectedForecastItem.weekly_series}
                          margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="#E2E8F0"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="week_label"
                            tick={{ fill: "#52525B", fontSize: 12 }}
                            axisLine={{ stroke: "#CBD5E1" }}
                            tickLine={false}
                          />
                          <YAxis
                            allowDecimals={false}
                            tick={{ fill: "#52525B", fontSize: 12 }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "#FFFFFF",
                              borderColor: "#CBD5E1",
                              borderRadius: "8px",
                              fontSize: "12px",
                            }}
                          />
                          <Legend wrapperStyle={{ fontSize: "12px" }} />
                          <Bar
                            dataKey="actual"
                            name="Actual Borrowed Units"
                            fill="#93C5FD"
                            stroke="#006CA7"
                            radius={[4, 4, 0, 0]}
                            maxBarSize={42}
                          />
                          <Line
                            type="monotone"
                            dataKey="forecast"
                            name="Smoothed Forecast"
                            stroke="#005C8A"
                            strokeWidth={2.5}
                            dot={{ r: 3.5, fill: "#005C8A" }}
                          />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                ) : (
                  <div className="flex h-64 items-center justify-center text-sm text-[#52525B]">
                    Loading forecast chart...
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Shortage & Procurement Table */}
            <Card className="border-[#CBD5E1] bg-white shadow-sm">
              <CardHeader className="flex flex-col gap-3 border-b border-[#E2E8F0] pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-lg font-bold text-[#18181B]">
                    Shortage Forecast &amp; Procurement Recommendations
                  </CardTitle>
                  <CardDescription className="text-xs text-[#52525B]">
                    Combines smoothed weekly demand with upcoming approved and
                    pending reservations against live CSR stock.
                  </CardDescription>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    id="analytics-shortage-search"
                    name="analytics_shortage_search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter apparatus or SKU..."
                    aria-label="Filter shortage forecast table"
                    className="h-9 w-52 border-[#CBD5E1] bg-white text-xs"
                  />
                  <select
                    id="analytics-risk-filter"
                    name="analytics_risk_filter"
                    aria-label="Filter by forecast status"
                    value={riskFilter}
                    onChange={(e) =>
                      setRiskFilter(e.target.value as RiskFilter)
                    }
                    className="h-9 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#18181B]"
                  >
                    <option value="all">All Statuses</option>
                    <option value="Deficit Alert">Deficit Alert</option>
                    <option value="Watch">Watch</option>
                    <option value="Healthy">Healthy</option>
                  </select>
                </div>
              </CardHeader>

              <div
                role="region"
                aria-label="Shortage forecast and procurement table"
                tabIndex={0}
                className="overflow-x-auto"
              >
                <Table>
                  <TableHeader className="bg-[#F8FAFC]">
                    <TableRow>
                      <TableHead className="text-xs font-semibold text-[#3F4756]">
                        SKU
                      </TableHead>
                      <TableHead className="text-xs font-semibold text-[#3F4756]">
                        Item
                      </TableHead>
                      <TableHead className="text-right text-xs font-semibold text-[#3F4756]">
                        Stock
                      </TableHead>
                      <TableHead className="text-right text-xs font-semibold text-[#3F4756]">
                        Forecast
                      </TableHead>
                      <TableHead className="text-right text-xs font-semibold text-[#3F4756]">
                        Reserved
                      </TableHead>
                      <TableHead className="text-right text-xs font-semibold text-[#3F4756]">
                        Deficit
                      </TableHead>
                      <TableHead className="text-right text-xs font-semibold text-[#3F4756]">
                        Restock
                      </TableHead>
                      <TableHead className="text-xs font-semibold text-[#3F4756]">
                        Status
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredForecastRows.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={8}
                          className="py-10 text-center text-sm text-[#52525B]"
                        >
                          No apparatus match the current filter.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredForecastRows.map((row) => (
                        <TableRow
                          key={row.item_id}
                          className="cursor-pointer hover:bg-[#F8FAFC]"
                          onClick={() => setSelectedItemId(row.item_id)}
                        >
                          <TableCell className="font-mono text-xs font-semibold text-[#005C8A] tabular-nums whitespace-nowrap">
                            {row.sku_code}
                          </TableCell>
                          <TableCell>
                            <p className="text-sm font-semibold text-[#18181B]">
                              {row.item_name}
                            </p>
                            <p className="text-xs text-[#52525B]">
                              {row.category},{" "}
                              {row.is_disposable ? "Disposable" : "Reusable"}
                            </p>
                          </TableCell>
                          <TableCell className="text-right text-sm font-semibold text-[#18181B] tabular-nums">
                            {row.available_quantity} / {row.total_quantity}
                          </TableCell>
                          <TableCell className="text-right text-sm font-medium text-[#3F4756] tabular-nums">
                            {row.ses_forecast}
                          </TableCell>
                          <TableCell className="text-right text-sm font-medium text-[#3F4756] tabular-nums">
                            {row.upcoming_reserved}
                          </TableCell>
                          <TableCell
                            className={`text-right text-sm font-bold tabular-nums ${
                              row.projected_shortfall > 0
                                ? "text-[#991B1B]"
                                : "text-[#52525B]"
                            }`}
                          >
                            {row.projected_shortfall}
                          </TableCell>
                          <TableCell className="text-right text-sm font-semibold text-[#005C8A] tabular-nums">
                            {row.recommended_restock > 0
                              ? `+${row.recommended_restock}`
                              : "-"}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge className={getRiskBadgeClass(row.risk_level)}>
                              {row.risk_level}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </Card>
          </TabsContent>

          {/* TAB 2: DEMAND RANKING & PEAK HOURS */}
          <TabsContent value="demand" className="mt-4 space-y-5">
            <div className="grid gap-5 lg:grid-cols-2">
              <Card className="border-[#CBD5E1] bg-white shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-lg font-bold text-[#18181B]">
                    Counter Activity by Day of Week
                  </CardTitle>
                  <CardDescription className="text-xs text-[#52525B]">
                    Combined checkouts and returns across the selected {report.days}-day
                    window.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {mounted ? (
                    <div className="h-64 w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={report.by_day_of_week}
                          margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="#E2E8F0"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="day"
                            tick={{ fill: "#52525B", fontSize: 12 }}
                            axisLine={{ stroke: "#CBD5E1" }}
                            tickLine={false}
                          />
                          <YAxis
                            allowDecimals={false}
                            tick={{ fill: "#52525B", fontSize: 12 }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "#FFFFFF",
                              borderColor: "#CBD5E1",
                              borderRadius: "8px",
                              fontSize: "12px",
                            }}
                          />
                          <Bar
                            dataKey="checkouts"
                            name="Checkouts & Returns"
                            fill="#006CA7"
                            radius={[4, 4, 0, 0]}
                            maxBarSize={40}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="h-64" />
                  )}
                </CardContent>
              </Card>

              <Card className="border-[#CBD5E1] bg-white shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-lg font-bold text-[#18181B]">
                    Peak Operational Hours
                  </CardTitle>
                  <CardDescription className="text-xs text-[#52525B]">
                    Hourly distribution of CSR counter checkouts and returns (Manila time).
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {mounted ? (
                    <div className="h-64 w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={report.by_hour_of_day}
                          margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="#E2E8F0"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="label"
                            tick={{ fill: "#52525B", fontSize: 11 }}
                            axisLine={{ stroke: "#CBD5E1" }}
                            tickLine={false}
                          />
                          <YAxis
                            allowDecimals={false}
                            tick={{ fill: "#52525B", fontSize: 12 }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "#FFFFFF",
                              borderColor: "#CBD5E1",
                              borderRadius: "8px",
                              fontSize: "12px",
                            }}
                          />
                          <Bar
                            dataKey="checkouts"
                            name="Checkouts & Returns"
                            fill="#005C8A"
                            radius={[4, 4, 0, 0]}
                            maxBarSize={28}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="h-64" />
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <Card className="border-[#CBD5E1] bg-white shadow-sm">
                <CardHeader className="border-b border-[#E2E8F0] pb-3">
                  <CardTitle className="text-lg font-bold text-[#18181B]">
                    Most Borrowed Apparatus
                  </CardTitle>
                  <CardDescription className="text-xs text-[#52525B]">
                    Top 10 equipment items ranked by total borrowed units.
                  </CardDescription>
                </CardHeader>
                <div
                  role="region"
                  aria-label="Most borrowed apparatus table"
                  tabIndex={0}
                  className="overflow-x-auto"
                >
                  <Table>
                    <TableHeader className="bg-[#F8FAFC]">
                      <TableRow>
                        <TableHead className="w-12 text-xs font-semibold text-[#3F4756]">
                          Rank
                        </TableHead>
                        <TableHead className="text-xs font-semibold text-[#3F4756]">
                          Apparatus
                        </TableHead>
                        <TableHead className="text-right text-xs font-semibold text-[#3F4756]">
                          Units
                        </TableHead>
                        <TableHead className="text-right text-xs font-semibold text-[#3F4756]">
                          Checkouts
                        </TableHead>
                        <TableHead className="text-right text-xs font-semibold text-[#3F4756]">
                          Turnover
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.most_borrowed.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={5}
                            className="py-8 text-center text-sm text-[#52525B]"
                          >
                            No borrowing activity in this window yet.
                          </TableCell>
                        </TableRow>
                      ) : (
                        report.most_borrowed.map((item, idx) => (
                          <TableRow key={item.item_id}>
                            <TableCell className="font-bold text-[#005C8A] tabular-nums">
                              #{idx + 1}
                            </TableCell>
                            <TableCell>
                              <p className="text-sm font-semibold text-[#18181B]">
                                {item.item_name}
                              </p>
                              <p className="text-xs text-[#52525B] tabular-nums">
                                {item.sku_code}, {item.available_quantity}{" "}
                                available
                              </p>
                            </TableCell>
                            <TableCell className="text-right text-sm font-bold text-[#18181B] tabular-nums">
                              {item.total_units_borrowed}
                            </TableCell>
                            <TableCell className="text-right text-sm text-[#52525B] tabular-nums">
                              {item.checkout_count}
                            </TableCell>
                            <TableCell className="text-right text-sm font-semibold text-[#005C8A] tabular-nums">
                              {item.turnover_ratio.toFixed(2)}x
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </Card>

              <Card className="border-[#CBD5E1] bg-white shadow-sm">
                <CardHeader className="border-b border-[#E2E8F0] pb-3">
                  <CardTitle className="text-lg font-bold text-[#18181B]">
                    Idle &amp; Underutilized Apparatus
                  </CardTitle>
                  <CardDescription className="text-xs text-[#52525B]">
                    Equipment with zero checkouts during the last {report.days}{" "}
                    days.
                  </CardDescription>
                </CardHeader>
                <div
                  role="region"
                  aria-label="Idle apparatus table"
                  tabIndex={0}
                  className="max-h-[420px] overflow-auto"
                >
                  <Table>
                    <TableHeader className="bg-[#F8FAFC]">
                      <TableRow>
                        <TableHead className="text-xs font-semibold text-[#3F4756]">
                          SKU
                        </TableHead>
                        <TableHead className="text-xs font-semibold text-[#3F4756]">
                          Apparatus
                        </TableHead>
                        <TableHead className="text-right text-xs font-semibold text-[#3F4756]">
                          Stock
                        </TableHead>
                        <TableHead className="text-right text-xs font-semibold text-[#3F4756]">
                          Turnover
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.idle_items.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={4}
                            className="py-8 text-center text-sm text-[#52525B]"
                          >
                            All tracked apparatus were borrowed in this window.
                          </TableCell>
                        </TableRow>
                      ) : (
                        report.idle_items.map((item) => (
                          <TableRow key={item.item_id}>
                            <TableCell className="font-mono text-xs font-semibold text-[#3F4756] tabular-nums whitespace-nowrap">
                              {item.sku_code}
                            </TableCell>
                            <TableCell>
                              <p className="text-sm font-semibold text-[#18181B]">
                                {item.item_name}
                              </p>
                              <p className="text-xs text-[#52525B]">
                                {item.category}
                              </p>
                            </TableCell>
                            <TableCell className="text-right text-sm font-medium text-[#3F4756] tabular-nums">
                              {item.available_quantity} / {item.total_quantity}
                            </TableCell>
                            <TableCell className="text-right text-sm text-[#52525B] tabular-nums">
                              {item.turnover_ratio.toFixed(2)}x
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 3: DAMAGE & CALIBRATION TRACKING */}
          <TabsContent value="condition" className="mt-4 space-y-5">
            <div className="grid gap-5 lg:grid-cols-2">
              <Card className="border-[#CBD5E1] bg-white shadow-sm">
                <CardHeader className="border-b border-[#E2E8F0] pb-3">
                  <CardTitle className="flex items-center gap-2 text-lg font-bold text-[#18181B]">
                    <ShieldAlert
                      className="h-4 w-4 text-[#991B1B]"
                      aria-hidden="true"
                    />
                    <span>Apparatus Wear-and-Tear &amp; Damage Rate</span>
                  </CardTitle>
                  <CardDescription className="text-xs text-[#52525B]">
                    Tracks damaged or lost units relative to total borrowed
                    volume.
                  </CardDescription>
                </CardHeader>
                <div
                  role="region"
                  aria-label="Apparatus damage rate table"
                  tabIndex={0}
                  className="max-h-[460px] overflow-auto"
                >
                  <Table>
                    <TableHeader className="bg-[#F8FAFC]">
                      <TableRow>
                        <TableHead className="text-xs font-semibold text-[#3F4756]">
                          Apparatus
                        </TableHead>
                        <TableHead className="text-right text-xs font-semibold text-[#3F4756]">
                          Borrowed
                        </TableHead>
                        <TableHead className="text-right text-xs font-semibold text-[#3F4756]">
                          Damaged
                        </TableHead>
                        <TableHead className="text-right text-xs font-semibold text-[#3F4756]">
                          Rate
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.damage_tracking.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={4}
                            className="py-8 text-center text-sm text-[#52525B]"
                          >
                            No borrowing or damage incidents in this window yet.
                          </TableCell>
                        </TableRow>
                      ) : (
                        report.damage_tracking.map((row) => (
                          <TableRow key={row.item_id}>
                            <TableCell>
                              <p className="text-sm font-semibold text-[#18181B]">
                                {row.item_name}
                              </p>
                              <p className="text-xs text-[#52525B] tabular-nums">
                                {row.sku_code}, {row.condition_status}
                              </p>
                            </TableCell>
                            <TableCell className="text-right text-sm text-[#3F4756] tabular-nums">
                              {row.total_units_borrowed}
                            </TableCell>
                            <TableCell
                              className={`text-right text-sm font-bold tabular-nums ${
                                row.damaged_units > 0
                                  ? "text-[#991B1B]"
                                  : "text-[#52525B]"
                              }`}
                            >
                              {row.damaged_units}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap">
                              <Badge
                                className={
                                  row.damage_rate_pct > 5
                                    ? "bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]"
                                    : row.damage_rate_pct > 0
                                      ? "bg-[#FEF3C7] text-[#92400E] hover:bg-[#FEF3C7]"
                                      : "bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]"
                                }
                              >
                                {row.damage_rate_pct}%
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </Card>

              <Card className="border-[#CBD5E1] bg-white shadow-sm">
                <CardHeader className="border-b border-[#E2E8F0] pb-3">
                  <CardTitle className="flex items-center gap-2 text-lg font-bold text-[#18181B]">
                    <Wrench
                      className="h-4 w-4 text-[#006CA7]"
                      aria-hidden="true"
                    />
                    <span>Calibration Schedule &amp; Condition Holds</span>
                  </CardTitle>
                  <CardDescription className="text-xs text-[#52525B]">
                    Diagnostic apparatus requiring scheduled calibration or
                    repair.
                  </CardDescription>
                </CardHeader>
                <div
                  role="region"
                  aria-label="Calibration schedule table"
                  tabIndex={0}
                  className="max-h-[460px] overflow-auto"
                >
                  <Table>
                    <TableHeader className="bg-[#F8FAFC]">
                      <TableRow>
                        <TableHead className="text-xs font-semibold text-[#3F4756]">
                          Apparatus
                        </TableHead>
                        <TableHead className="text-xs font-semibold text-[#3F4756]">
                          Due Date
                        </TableHead>
                        <TableHead className="text-xs font-semibold text-[#3F4756]">
                          Status
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.calibration_tracking.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={3}
                            className="py-8 text-center text-sm text-[#52525B]"
                          >
                            No calibration schedules or condition holds set.
                          </TableCell>
                        </TableRow>
                      ) : (
                        report.calibration_tracking.map((row) => (
                          <TableRow key={row.item_id}>
                            <TableCell>
                              <p className="text-sm font-semibold text-[#18181B]">
                                {row.item_name}
                              </p>
                              <p className="text-xs text-[#52525B] tabular-nums">
                                {row.sku_code}, {row.category}
                              </p>
                            </TableCell>
                            <TableCell className="text-sm text-[#3F4756] tabular-nums whitespace-nowrap">
                              {formatShortDate(row.calibration_due_at, "Not set")}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              <Badge
                                className={getCalibrationBadgeClass(
                                  row.calibration_status
                                )}
                              >
                                {row.calibration_status}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 4: DAILY OPERATIONAL SUMMARY */}
          <TabsContent value="daily" className="mt-4 space-y-5">
            <div className="grid gap-4 md:grid-cols-3">
              <Card className="border-[#CBD5E1] bg-white shadow-sm">
                <CardHeader className="pb-2.5">
                  <CardTitle className="flex items-center gap-2 text-base font-semibold text-[#18181B]">
                    <CalendarClock
                      className="h-4 w-4 text-[#006CA7]"
                      aria-hidden="true"
                    />
                    <span>Morning Reservation Briefing</span>
                  </CardTitle>
                  <CardDescription className="text-xs text-[#52525B]">
                    Scheduled pickups for {report.daily_summary.today_label}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-3 gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-center tabular-nums">
                    <div>
                      <p className="text-[11px] font-medium text-[#52525B]">
                        Approved
                      </p>
                      <p className="text-lg font-bold text-[#166534]">
                        {report.daily_summary.morning_briefing.approved_count}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-[#52525B]">
                        Pending
                      </p>
                      <p className="text-lg font-bold text-[#92400E]">
                        {report.daily_summary.morning_briefing.pending_count}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-[#52525B]">
                        Units
                      </p>
                      <p className="text-lg font-bold text-[#005C8A]">
                        {report.daily_summary.morning_briefing.total_units}
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/admin/reservations"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#005C8A] hover:underline"
                  >
                    <span>Open Reservations Review</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </CardContent>
              </Card>

              <Card className="border-[#CBD5E1] bg-white shadow-sm">
                <CardHeader className="pb-2.5">
                  <CardTitle className="text-base font-semibold text-[#18181B]">
                    End-of-Day Reconciliation
                  </CardTitle>
                  <CardDescription className="text-xs text-[#52525B]">
                    Counter releases and returns on{" "}
                    {report.daily_summary.today_label}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-3 gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-center tabular-nums">
                    <div>
                      <p className="text-[11px] font-medium text-[#52525B]">
                        Released
                      </p>
                      <p className="text-lg font-bold text-[#005C8A]">
                        {report.daily_summary.end_of_day.released_today_count}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-[#52525B]">
                        Returned
                      </p>
                      <p className="text-lg font-bold text-[#166534]">
                        {report.daily_summary.end_of_day.returned_today_count}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-[#52525B]">
                        Still Out
                      </p>
                      <p className="text-lg font-bold text-[#18181B]">
                        {report.daily_summary.end_of_day.active_out_now_count}
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/admin"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#005C8A] hover:underline"
                  >
                    <span>Open Counter Logbook</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </CardContent>
              </Card>

              <Card className="border-[#CBD5E1] bg-white shadow-sm">
                <CardHeader className="pb-2.5">
                  <CardTitle className="text-base font-semibold text-[#18181B]">
                    Overdue &amp; Clearance Digest
                  </CardTitle>
                  <CardDescription className="text-xs text-[#52525B]">
                    Accounts and kits needing immediate follow-up
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-3 gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-center tabular-nums">
                    <div>
                      <p className="text-[11px] font-medium text-[#52525B]">
                        Overdue
                      </p>
                      <p
                        className={`text-lg font-bold ${
                          report.daily_summary.overdue_and_holds.overdue_count >
                          0
                            ? "text-[#991B1B]"
                            : "text-[#166534]"
                        }`}
                      >
                        {report.daily_summary.overdue_and_holds.overdue_count}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-[#52525B]">
                        Damaged Hold
                      </p>
                      <p className="text-lg font-bold text-[#92400E]">
                        {
                          report.daily_summary.overdue_and_holds
                            .damaged_hold_count
                        }
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-[#52525B]">
                        Freezes
                      </p>
                      <p className="text-lg font-bold text-[#991B1B]">
                        {
                          report.daily_summary.overdue_and_holds
                            .clearance_freeze_count
                        }
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/admin/returns"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#005C8A] hover:underline"
                  >
                    <span>Open Return Inspection</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </CardContent>
              </Card>
            </div>

            {report.daily_summary.morning_briefing.slots.length > 0 ? (
              <Card className="border-[#CBD5E1] bg-white shadow-sm">
                <CardHeader className="border-b border-[#E2E8F0] pb-3">
                  <CardTitle className="text-lg font-bold text-[#18181B]">
                    Today&apos;s Scheduled Pickups (
                    {report.daily_summary.today_label})
                  </CardTitle>
                </CardHeader>
                <div
                  role="region"
                  aria-label="Today's scheduled pickups"
                  tabIndex={0}
                  className="overflow-x-auto"
                >
                  <Table>
                    <TableHeader className="bg-[#F8FAFC]">
                      <TableRow>
                        <TableHead className="text-xs font-semibold text-[#3F4756]">
                          Code
                        </TableHead>
                        <TableHead className="text-xs font-semibold text-[#3F4756]">
                          Borrower
                        </TableHead>
                        <TableHead className="text-xs font-semibold text-[#3F4756]">
                          Time Slot
                        </TableHead>
                        <TableHead className="text-right text-xs font-semibold text-[#3F4756]">
                          Units
                        </TableHead>
                        <TableHead className="text-xs font-semibold text-[#3F4756]">
                          Status
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.daily_summary.morning_briefing.slots.map(
                        (slot) => (
                          <TableRow key={slot.id}>
                            <TableCell className="font-mono text-xs font-bold text-[#005C8A] tabular-nums">
                              {slot.code}
                            </TableCell>
                            <TableCell className="text-sm font-semibold text-[#18181B]">
                              {slot.requester_name}
                            </TableCell>
                            <TableCell className="text-sm text-[#3F4756] tabular-nums">
                              {slot.time_slot}
                            </TableCell>
                            <TableCell className="text-right text-sm font-semibold tabular-nums">
                              {slot.total_units}
                            </TableCell>
                            <TableCell>
                              <Badge className="bg-[#E7F2F8] text-[#005C8A] hover:bg-[#E7F2F8]">
                                {slot.status}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        )
                      )}
                    </TableBody>
                  </Table>
                </div>
              </Card>
            ) : (
              <Card className="border-[#CBD5E1] bg-white p-6 text-center text-sm text-[#52525B] shadow-sm">
                No pickups scheduled for today ({report.daily_summary.today_label}
                ).{" "}
                <a
                  href={exportCsvUrl}
                  className="font-semibold text-[#005C8A] underline"
                >
                  Download CSV summary
                </a>
                .
              </Card>
            )}
          </TabsContent>
        </Tabs>
      </div>

      {/* Formal Printable Dean Procurement Report */}
      <section className="hidden space-y-6 bg-white p-6 text-[#18181B] print:block">
        <header className="flex items-center justify-between border-b-2 border-[#18181B] pb-4">
          <HtuSeal className="h-16 w-16" />
          <div className="text-center">
            <p className="text-xs font-semibold text-[#52525B]">
              Holy Trinity University &bull; College of Nursing and Health Sciences
            </p>
            <h1 className="text-xl font-bold text-[#18181B]">
              Central Supply Room Stock Analysis &amp; Procurement Report
            </h1>
            <p className="text-xs text-[#52525B] tabular-nums">
              {report.active_term_label} &bull; Prepared{" "}
              {formatDateTimeLabel(report.generated_at_iso)} &bull; Window:
              Last {report.days} Days (&alpha; = {report.alpha.toFixed(2)})
            </p>
          </div>
          <CnhsSeal className="h-16 w-16" />
        </header>

        <div className="grid grid-cols-4 gap-3 border border-[#CBD5E1] p-3 text-center text-xs tabular-nums">
          <div>
            <p className="text-[#52525B]">Shortage Alerts</p>
            <p className="text-base font-bold">
              {report.summary.deficit_alert_count}
            </p>
          </div>
          <div>
            <p className="text-[#52525B]">Units Borrowed</p>
            <p className="text-base font-bold">
              {report.summary.total_units_borrowed}
            </p>
          </div>
          <div>
            <p className="text-[#52525B]">Peak Window</p>
            <p className="text-base font-bold">
              {report.summary.peak_window_label}
            </p>
          </div>
          <div>
            <p className="text-[#52525B]">Damage Rate</p>
            <p className="text-base font-bold">
              {report.summary.overall_damage_rate_pct}%
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="text-base font-bold">
            1. Shortage Forecast &amp; Restock Recommendations
          </h2>
          <table className="w-full border-collapse border border-[#CBD5E1] text-left text-xs tabular-nums">
            <thead>
              <tr className="bg-[#F4F4F5]">
                <th className="border border-[#CBD5E1] px-2 py-1.5">SKU</th>
                <th className="border border-[#CBD5E1] px-2 py-1.5">
                  Apparatus
                </th>
                <th className="border border-[#CBD5E1] px-2 py-1.5 text-right">
                  Available
                </th>
                <th className="border border-[#CBD5E1] px-2 py-1.5 text-right">
                  Weekly Forecast
                </th>
                <th className="border border-[#CBD5E1] px-2 py-1.5 text-right">
                  Reserved (7d)
                </th>
                <th className="border border-[#CBD5E1] px-2 py-1.5 text-right">
                  Suggested Restock
                </th>
                <th className="border border-[#CBD5E1] px-2 py-1.5">Status</th>
              </tr>
            </thead>
            <tbody>
              {(procurementAttentionRows.length > 0
                ? procurementAttentionRows
                : report.shortage_forecasts.slice(0, 10)
              ).map((row) => (
                <tr key={row.item_id}>
                  <td className="border border-[#CBD5E1] px-2 py-1">
                    {row.sku_code}
                  </td>
                  <td className="border border-[#CBD5E1] px-2 py-1">
                    {row.item_name}
                  </td>
                  <td className="border border-[#CBD5E1] px-2 py-1 text-right">
                    {row.available_quantity} / {row.total_quantity}
                  </td>
                  <td className="border border-[#CBD5E1] px-2 py-1 text-right">
                    {row.ses_forecast}
                  </td>
                  <td className="border border-[#CBD5E1] px-2 py-1 text-right">
                    {row.upcoming_reserved}
                  </td>
                  <td className="border border-[#CBD5E1] px-2 py-1 text-right font-semibold">
                    {row.recommended_restock > 0
                      ? row.recommended_restock
                      : "-"}
                  </td>
                  <td className="border border-[#CBD5E1] px-2 py-1">
                    {row.risk_level}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="space-y-2">
          <h2 className="text-base font-bold">
            2. Calibration &amp; Condition Summary
          </h2>
          <table className="w-full border-collapse border border-[#CBD5E1] text-left text-xs tabular-nums">
            <thead>
              <tr className="bg-[#F4F4F5]">
                <th className="border border-[#CBD5E1] px-2 py-1.5">SKU</th>
                <th className="border border-[#CBD5E1] px-2 py-1.5">
                  Apparatus
                </th>
                <th className="border border-[#CBD5E1] px-2 py-1.5">
                  Condition
                </th>
                <th className="border border-[#CBD5E1] px-2 py-1.5">
                  Calibration Due
                </th>
                <th className="border border-[#CBD5E1] px-2 py-1.5">Status</th>
              </tr>
            </thead>
            <tbody>
              {report.calibration_tracking.map((row) => (
                <tr key={row.item_id}>
                  <td className="border border-[#CBD5E1] px-2 py-1">
                    {row.sku_code}
                  </td>
                  <td className="border border-[#CBD5E1] px-2 py-1">
                    {row.item_name}
                  </td>
                  <td className="border border-[#CBD5E1] px-2 py-1">
                    {row.condition_status}
                  </td>
                  <td className="border border-[#CBD5E1] px-2 py-1">
                    {formatShortDate(row.calibration_due_at, "Not set")}
                  </td>
                  <td className="border border-[#CBD5E1] px-2 py-1">
                    {row.calibration_status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <footer className="grid grid-cols-2 gap-12 pt-10 text-xs">
          <div className="border-t border-[#18181B] pt-2">
            <p className="font-semibold">Prepared by:</p>
            <p className="mt-4 font-bold">CSR Custodian</p>
            <p className="text-[#52525B]">
              CNHS Central Supply Room, Holy Trinity University
            </p>
          </div>
          <div className="border-t border-[#18181B] pt-2">
            <p className="font-semibold">Reviewed &amp; Noted by:</p>
            <p className="mt-4 font-bold">
              Dean, College of Nursing and Health Sciences
            </p>
            <p className="text-[#52525B]">Holy Trinity University</p>
          </div>
        </footer>
      </section>
    </div>
  );
}
