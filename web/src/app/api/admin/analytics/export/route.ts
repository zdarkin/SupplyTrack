import { NextResponse } from "next/server";
import { getStockAnalyticsReport } from "@/lib/analytics";
import { requireRole } from "@/lib/auth/server";
import { formatDateTimeLabel, formatShortDate } from "@/lib/format";

function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function csvRow(values: Array<string | number | boolean | null | undefined>): string {
  return values.map(csvCell).join(",");
}

export async function GET(request: Request) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { searchParams } = new URL(request.url);
    const daysParam = Number(searchParams.get("days") ?? "60");
    const alphaParam = Number(searchParams.get("alpha") ?? "0.3");

    const report = await getStockAnalyticsReport({
      days: Number.isFinite(daysParam) ? daysParam : 60,
      alpha: Number.isFinite(alphaParam) ? alphaParam : 0.3,
    });

    const lines: string[] = [];

    lines.push(
      csvRow([
        "SupplyTrack - HTU CNHS Central Supply Room Stock Data Analysis & Procurement Report",
      ])
    );
    lines.push(csvRow(["Academic Term", report.active_term_label]));
    lines.push(
      csvRow(["Generated", formatDateTimeLabel(report.generated_at_iso)])
    );
    lines.push(
      csvRow(["Lookback Window", `Last ${report.days} Days`])
    );
    lines.push(
      csvRow(["Forecast Sensitivity (Alpha)", report.alpha.toFixed(2)])
    );
    lines.push(
      csvRow([
        "Summary",
        `${report.summary.deficit_alert_count} Shortage Alerts`,
        `${report.summary.watch_count} Watch Items`,
        `${report.summary.total_units_borrowed} Units Borrowed`,
        `Peak Window: ${report.summary.peak_window_label}`,
        `Damage Rate: ${report.summary.overall_damage_rate_pct}%`,
      ])
    );
    lines.push("");

    // Section 1: Shortage Forecast & Procurement
    lines.push(csvRow(["SECTION 1: SHORTAGE FORECAST & PROCUREMENT RECOMMENDATIONS"]));
    lines.push(
      csvRow([
        "SKU",
        "Apparatus",
        "Category",
        "Type",
        "Available Stock",
        "Total Stock",
        "Low-Stock Threshold",
        "Weekly Forecast",
        "Upcoming Reserved (7 Days)",
        "Projected Deficit",
        "Suggested Restock Qty",
        "Forecast Status",
      ])
    );
    for (const row of report.shortage_forecasts) {
      lines.push(
        csvRow([
          row.sku_code,
          row.item_name,
          row.category,
          row.is_disposable ? "Disposable" : "Reusable",
          row.available_quantity,
          row.total_quantity,
          row.min_stock_threshold,
          row.ses_forecast,
          row.upcoming_reserved,
          row.projected_shortfall,
          row.recommended_restock,
          row.risk_level,
        ])
      );
    }
    lines.push("");

    // Section 2: Demand Ranking
    lines.push(csvRow(["SECTION 2: EQUIPMENT DEMAND RANKING (MOST BORROWED)"]));
    lines.push(
      csvRow([
        "Rank",
        "SKU",
        "Apparatus",
        "Category",
        "Units Borrowed",
        "Counter Checkouts",
        "Turnover Ratio",
        "Available Stock",
      ])
    );
    report.most_borrowed.forEach((row, idx) => {
      lines.push(
        csvRow([
          idx + 1,
          row.sku_code,
          row.item_name,
          row.category,
          row.total_units_borrowed,
          row.checkout_count,
          row.turnover_ratio.toFixed(2),
          row.available_quantity,
        ])
      );
    });
    lines.push("");

    // Section 3: Damage & Calibration Status
    lines.push(csvRow(["SECTION 3: WEAR-AND-TEAR & CALIBRATION SCHEDULE"]));
    lines.push(
      csvRow([
        "SKU",
        "Apparatus",
        "Category",
        "Condition",
        "Calibration Due Date",
        "Schedule Status",
        "Damaged Units (Window)",
        "Damage Rate (%)",
      ])
    );
    const damageMap = new Map(
      report.damage_tracking.map((d) => [d.item_id, d])
    );
    const seenIds = new Set<number>();

    for (const cal of report.calibration_tracking) {
      seenIds.add(cal.item_id);
      const dmg = damageMap.get(cal.item_id);
      lines.push(
        csvRow([
          cal.sku_code,
          cal.item_name,
          cal.category,
          cal.condition_status,
          formatShortDate(cal.calibration_due_at, "Not set"),
          cal.calibration_status,
          dmg?.damaged_units ?? 0,
          dmg?.damage_rate_pct ?? 0,
        ])
      );
    }
    for (const dmg of report.damage_tracking) {
      if (seenIds.has(dmg.item_id)) continue;
      lines.push(
        csvRow([
          dmg.sku_code,
          dmg.item_name,
          dmg.category,
          dmg.condition_status,
          "Not set",
          "-",
          dmg.damaged_units,
          dmg.damage_rate_pct,
        ])
      );
    }

    const csvBody = `\uFEFF${lines.join("\r\n")}`;
    const todaySlug = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila",
    }).format(new Date());

    return new NextResponse(csvBody, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="supplytrack-stock-report-${todaySlug}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("GET /api/admin/analytics/export error:", error);
    return NextResponse.json(
      { error: "Unable to export stock report right now." },
      { status: 500 }
    );
  }
}
