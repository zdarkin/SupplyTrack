import { and, asc, eq, gte, inArray, or, sql } from "drizzle-orm";
import {
  academicTerms,
  borrowingItems,
  borrowingTransactions,
  db,
  inventoryItems,
  reservationItems,
  reservations,
  users,
  walkInBorrowers,
} from "@/db";
import { formatReservationCode } from "@/lib/reservations";
import {
  DEFAULT_SES_ALPHA,
  type ForecastRiskLevel,
  accumulateUnscheduledWeeklyDemand,
  clampSesAlpha,
  computeShortageAssessment,
  computeSimpleExponentialSmoothing,
} from "@/lib/ses";

const DAY_MS = 24 * 60 * 60 * 1000;

export type { ForecastRiskLevel };
export type CalibrationAlertStatus =
  | "Overdue"
  | "Due Soon"
  | "Under Calibration"
  | "Damaged"
  | "Scheduled";

export interface WeeklyDemandPoint {
  week_label: string;
  actual: number;
  forecast: number;
}

export interface ShortageForecastRow {
  item_id: number;
  sku_code: string;
  item_name: string;
  category: string;
  is_disposable: boolean;
  total_quantity: number;
  available_quantity: number;
  min_stock_threshold: number;
  condition_status: string;
  total_units_borrowed: number;
  checkout_count: number;
  ses_forecast: number;
  upcoming_reserved: number;
  projected_demand: number;
  projected_shortfall: number;
  recommended_restock: number;
  risk_level: ForecastRiskLevel;
  weekly_series: WeeklyDemandPoint[];
}

export interface DayOfWeekPoint {
  day: string;
  checkouts: number;
  units: number;
}

export interface HourOfDayPoint {
  hour: number;
  label: string;
  checkouts: number;
  units: number;
}

export interface DemandRankRow {
  item_id: number;
  sku_code: string;
  item_name: string;
  category: string;
  is_disposable: boolean;
  total_quantity: number;
  available_quantity: number;
  total_units_borrowed: number;
  checkout_count: number;
  turnover_ratio: number;
}

export interface DamageTrackingRow {
  item_id: number;
  sku_code: string;
  item_name: string;
  category: string;
  condition_status: string;
  total_units_borrowed: number;
  damaged_units: number;
  damage_rate_pct: number;
}

export interface CalibrationTrackingRow {
  item_id: number;
  sku_code: string;
  item_name: string;
  category: string;
  condition_status: string;
  calibration_due_at: string | null;
  calibration_status: CalibrationAlertStatus;
}

export interface TodayBriefingSlot {
  id: number;
  code: string;
  requester_name: string;
  time_slot: string;
  status: string;
  total_units: number;
}

export interface DailyOperationalSummary {
  today_label: string;
  morning_briefing: {
    approved_count: number;
    pending_count: number;
    total_units: number;
    slots: TodayBriefingSlot[];
  };
  end_of_day: {
    released_today_count: number;
    returned_today_count: number;
    units_released_today: number;
    active_out_now_count: number;
  };
  overdue_and_holds: {
    overdue_count: number;
    damaged_hold_count: number;
    clearance_freeze_count: number;
  };
}

export interface StockAnalyticsReport {
  days: number;
  alpha: number;
  active_term_label: string;
  generated_at_iso: string;
  summary: {
    deficit_alert_count: number;
    watch_count: number;
    total_units_borrowed: number;
    total_checkouts: number;
    peak_day_label: string;
    peak_hour_label: string;
    peak_window_label: string;
    overall_damage_rate_pct: number;
    total_damaged_units: number;
    calibration_attention_count: number;
  };
  shortage_forecasts: ShortageForecastRow[];
  by_day_of_week: DayOfWeekPoint[];
  by_hour_of_day: HourOfDayPoint[];
  most_borrowed: DemandRankRow[];
  idle_items: DemandRankRow[];
  damage_tracking: DamageTrackingRow[];
  calibration_tracking: CalibrationTrackingRow[];
  daily_summary: DailyOperationalSummary;
}

const WEEKDAY_ORDER = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

function getManilaParts(date: Date): {
  dateKey: string;
  weekday: string;
  hour: number;
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const map = new Map(parts.map((p) => [p.type, p.value]));
  const year = map.get("year") ?? "2026";
  const month = map.get("month") ?? "01";
  const day = map.get("day") ?? "01";
  const weekday = map.get("weekday") ?? "Mon";
  let hour = Number(map.get("hour") ?? "0");
  if (hour === 24) hour = 0;

  return {
    dateKey: `${year}-${month}-${day}`,
    weekday,
    hour,
  };
}

function dateKeyToUtcMs(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const dt = new Date(dateKeyToUtcMs(dateKey) + deltaDays * DAY_MS);
  return dt.toISOString().slice(0, 10);
}

function formatWeekLabel(utcMs: number): string {
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(utcMs));
}

function formatHourShort(hour24: number): string {
  const period = hour24 >= 12 ? "PM" : "AM";
  const h12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${h12} ${period}`;
}

function formatHourFull(hour24: number): string {
  const period = hour24 >= 12 ? "PM" : "AM";
  const h12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${h12}:00 ${period}`;
}

export async function getStockAnalyticsReport(options?: {
  days?: number;
  alpha?: number;
}): Promise<StockAnalyticsReport> {
  const rawDays = options?.days ?? 60;
  const days = rawDays === 30 || rawDays === 60 || rawDays === 90 ? rawDays : 60;
  const alpha = clampSesAlpha(options?.alpha ?? DEFAULT_SES_ALPHA);

  const now = new Date();
  const todayManila = getManilaParts(now);
  const todayKey = todayManila.dateKey;
  const todayUtcMs = dateKeyToUtcMs(todayKey);
  const plus7Key = addDaysToDateKey(todayKey, 7);
  const plus30Key = addDaysToDateKey(todayKey, 30);

  const numWeeks = Math.ceil(days / 7);
  const windowStartUtcMs = todayUtcMs - (numWeeks * 7 - 1) * DAY_MS;
  const queryStartDate = new Date(windowStartUtcMs - DAY_MS); // 1-day buffer for timezone offset

  const [
    [activeTerm],
    allInventory,
    recentTxRows,
    upcomingResRows,
    todayResRows,
    [activeOutRow],
    [overdueRow],
    [damagedHoldRow],
    [frozenUsersRow],
    [frozenWalkInsRow],
  ] = await Promise.all([
    db
      .select()
      .from(academicTerms)
      .where(eq(academicTerms.is_active, true))
      .limit(1),
    db
      .select()
      .from(inventoryItems)
      .orderBy(asc(inventoryItems.sku_code)),
    db
      .select({
        id: borrowingTransactions.id,
        reservation_id: borrowingTransactions.reservation_id,
        status: borrowingTransactions.status,
        borrowed_at: borrowingTransactions.borrowed_at,
        returned_at: borrowingTransactions.returned_at,
      })
      .from(borrowingTransactions)
      .where(
        or(
          gte(borrowingTransactions.borrowed_at, queryStartDate),
          gte(borrowingTransactions.returned_at, queryStartDate)
        )
      ),
    db
      .select({
        item_id: reservationItems.item_id,
        quantity: reservationItems.quantity,
      })
      .from(reservationItems)
      .innerJoin(
        reservations,
        eq(reservationItems.reservation_id, reservations.id)
      )
      .where(
        and(
          inArray(reservations.status, [
            "Approved",
            "Pending CSR Review",
            "Pending CI Review",
          ]),
          gte(reservations.reserved_date, todayKey),
          sql`${reservations.reserved_date} <= ${plus7Key}`
        )
      ),
    db
      .select({
        id: reservations.id,
        time_slot: reservations.time_slot,
        status: reservations.status,
        requester_name: users.full_name,
      })
      .from(reservations)
      .innerJoin(users, eq(reservations.requester_id, users.id))
      .where(
        and(
          eq(reservations.reserved_date, todayKey),
          inArray(reservations.status, [
            "Approved",
            "Pending CSR Review",
            "Pending CI Review",
          ])
        )
      ),
    db
      .select({ count: sql<number>`COUNT(*)` })
      .from(borrowingTransactions)
      .where(
        or(
          eq(borrowingTransactions.status, "Borrowed"),
          eq(borrowingTransactions.status, "Overdue")
        )
      ),
    db
      .select({ count: sql<number>`COUNT(*)` })
      .from(borrowingTransactions)
      .where(eq(borrowingTransactions.status, "Overdue")),
    db
      .select({ count: sql<number>`COUNT(*)` })
      .from(borrowingTransactions)
      .where(eq(borrowingTransactions.status, "Damaged Hold")),
    db
      .select({ count: sql<number>`COUNT(*)` })
      .from(users)
      .where(eq(users.status, "Clearance Freeze")),
    db
      .select({ count: sql<number>`COUNT(*)` })
      .from(walkInBorrowers)
      .where(eq(walkInBorrowers.status, "Clearance Freeze")),
  ]);

  const txIds = recentTxRows.map((t) => t.id);
  const todayResIds = todayResRows.map((r) => r.id);

  const [recentItems, todayResItemRows, [returnedTodayRow]] = await Promise.all([
    txIds.length > 0
      ? db
          .select({
            borrowing_id: borrowingItems.borrowing_id,
            item_id: borrowingItems.item_id,
            quantity: borrowingItems.quantity,
            return_condition: borrowingItems.return_condition,
            damaged_quantity: borrowingItems.damaged_quantity,
          })
          .from(borrowingItems)
          .where(inArray(borrowingItems.borrowing_id, txIds))
      : Promise.resolve([]),
    todayResIds.length > 0
      ? db
          .select({
            reservation_id: reservationItems.reservation_id,
            quantity: reservationItems.quantity,
          })
          .from(reservationItems)
          .where(inArray(reservationItems.reservation_id, todayResIds))
      : Promise.resolve([]),
    db
      .select({ count: sql<number>`COUNT(*)` })
      .from(borrowingTransactions)
      .where(
        gte(
          borrowingTransactions.returned_at,
          new Date(todayUtcMs - 8 * 60 * 60 * 1000)
        )
      ),
  ]);

  // Precompute transaction metadata inside the exact Manila lookback window
  const txMetaMap = new Map<
    number,
    {
      weekIndex: number;
      weekday: string;
      hour: number;
      isToday: boolean;
      reservation_id: number | null;
    }
  >();

  const dayBucket = new Map<string, { checkouts: number; units: number }>();
  for (const d of WEEKDAY_ORDER) {
    dayBucket.set(d, { checkouts: 0, units: 0 });
  }

  const hourBucket = new Map<number, { checkouts: number; units: number }>();
  for (let h = 7; h <= 18; h += 1) {
    hourBucket.set(h, { checkouts: 0, units: 0 });
  }

  let releasedTodayCount = 0;
  let unitsReleasedToday = 0;
  let totalCheckouts = 0;
  let totalCounterEvents = 0;
  let totalUnitsBorrowed = 0;
  let totalDamagedUnits = 0;

  for (const tx of recentTxRows) {
    const parts = getManilaParts(tx.borrowed_at);
    const txUtcMs = dateKeyToUtcMs(parts.dateKey);
    const diffDays = Math.floor((txUtcMs - windowStartUtcMs) / DAY_MS);
    if (diffDays >= 0 && diffDays < numWeeks * 7) {
      const weekIndex = Math.floor(diffDays / 7);
      const isToday = parts.dateKey === todayKey;

      txMetaMap.set(tx.id, {
        weekIndex,
        weekday: parts.weekday,
        hour: parts.hour,
        isToday,
        reservation_id: tx.reservation_id,
      });

      totalCheckouts += 1;
      totalCounterEvents += 1;
      if (isToday) {
        releasedTodayCount += 1;
      }

      const dayEntry = dayBucket.get(parts.weekday);
      if (dayEntry) {
        dayEntry.checkouts += 1;
      }

      const existingHour = hourBucket.get(parts.hour) ?? {
        checkouts: 0,
        units: 0,
      };
      existingHour.checkouts += 1;
      hourBucket.set(parts.hour, existingHour);
    }

    if (tx.returned_at) {
      const retParts = getManilaParts(tx.returned_at);
      const retUtcMs = dateKeyToUtcMs(retParts.dateKey);
      const retDiffDays = Math.floor((retUtcMs - windowStartUtcMs) / DAY_MS);
      if (retDiffDays >= 0 && retDiffDays < numWeeks * 7) {
        totalCounterEvents += 1;

        const retDayEntry = dayBucket.get(retParts.weekday);
        if (retDayEntry) {
          retDayEntry.checkouts += 1;
        }

        const existingRetHour = hourBucket.get(retParts.hour) ?? {
          checkouts: 0,
          units: 0,
        };
        existingRetHour.checkouts += 1;
        hourBucket.set(retParts.hour, existingRetHour);
      }
    }
  }

  // Per-item weekly buckets (unscheduled only for SES), total units, checkout count, and damage count
  const unscheduledItemRows: Array<{
    item_id: number;
    quantity: number;
    week_index: number;
    reservation_id: number | null;
  }> = [];
  const itemTotalUnitsMap = new Map<number, number>();
  const itemTxSetMap = new Map<number, Set<number>>();
  const itemDamagedMap = new Map<number, number>();

  for (const row of recentItems) {
    const meta = txMetaMap.get(row.borrowing_id);
    if (!meta) continue;

    totalUnitsBorrowed += row.quantity;
    if (meta.isToday) {
      unitsReleasedToday += row.quantity;
    }

    const dayEntry = dayBucket.get(meta.weekday);
    if (dayEntry) {
      dayEntry.units += row.quantity;
    }
    const hourEntry = hourBucket.get(meta.hour);
    if (hourEntry) {
      hourEntry.units += row.quantity;
    }

    unscheduledItemRows.push({
      item_id: row.item_id,
      quantity: row.quantity,
      week_index: meta.weekIndex,
      reservation_id: meta.reservation_id,
    });

    itemTotalUnitsMap.set(
      row.item_id,
      (itemTotalUnitsMap.get(row.item_id) ?? 0) + row.quantity
    );

    const txSet = itemTxSetMap.get(row.item_id) ?? new Set<number>();
    txSet.add(row.borrowing_id);
    itemTxSetMap.set(row.item_id, txSet);

    const damagedQty =
      row.damaged_quantity > 0
        ? row.damaged_quantity
        : row.return_condition === "Damaged" || row.return_condition === "Lost"
          ? row.quantity
          : 0;

    if (damagedQty > 0) {
      totalDamagedUnits += damagedQty;
      itemDamagedMap.set(
        row.item_id,
        (itemDamagedMap.get(row.item_id) ?? 0) + damagedQty
      );
    }
  }

  const itemWeeklyMap = accumulateUnscheduledWeeklyDemand(
    unscheduledItemRows,
    numWeeks
  );

  // Upcoming 7-day deterministic reservations by item_id
  const upcomingReservedMap = new Map<number, number>();
  for (const resRow of upcomingResRows) {
    upcomingReservedMap.set(
      resRow.item_id,
      (upcomingReservedMap.get(resRow.item_id) ?? 0) + resRow.quantity
    );
  }

  const weekLabels = Array.from({ length: numWeeks }, (_, idx) =>
    formatWeekLabel(windowStartUtcMs + idx * 7 * DAY_MS)
  );

  // Build Shortage Forecast (SES + deterministic reservations), Demand Ranking, Damage & Calibration
  const shortageForecasts: ShortageForecastRow[] = [];
  const demandRows: DemandRankRow[] = [];
  const damageTracking: DamageTrackingRow[] = [];
  const calibrationTracking: CalibrationTrackingRow[] = [];

  for (const item of allInventory) {
    const actuals =
      itemWeeklyMap.get(item.id) ?? Array.from({ length: numWeeks }, () => 0);
    const totalBorrowed = itemTotalUnitsMap.get(item.id) ?? 0;
    const checkoutCount = itemTxSetMap.get(item.id)?.size ?? 0;
    const upcomingReserved = upcomingReservedMap.get(item.id) ?? 0;

    // Simple Exponential Smoothing: y_hat_1 = y_1; y_hat_{t+1} = alpha * y_t + (1 - alpha) * y_hat_t
    const sesResult = computeSimpleExponentialSmoothing(actuals, alpha);
    const weeklySeries: WeeklyDemandPoint[] = weekLabels.map((label, t) => ({
      week_label: label,
      actual: actuals[t] ?? 0,
      forecast: sesResult.forecasts[t] ?? 0,
    }));
    const sesForecast = sesResult.nextForecast;
    const assessment = computeShortageAssessment({
      sesForecast,
      upcomingReserved,
      availableQuantity: item.available_quantity,
      minStockThreshold: item.min_stock_threshold,
    });
    const projectedDemand = assessment.projectedDemand;
    const projectedShortfall = assessment.projectedShortfall;
    const riskLevel = assessment.riskLevel;
    const recommendedRestock = assessment.recommendedRestock;

    shortageForecasts.push({
      item_id: item.id,
      sku_code: item.sku_code,
      item_name: item.item_name,
      category: item.category,
      is_disposable: item.is_disposable,
      total_quantity: item.total_quantity,
      available_quantity: item.available_quantity,
      min_stock_threshold: item.min_stock_threshold,
      condition_status: item.condition_status,
      total_units_borrowed: totalBorrowed,
      checkout_count: checkoutCount,
      ses_forecast: sesForecast,
      upcoming_reserved: upcomingReserved,
      projected_demand: projectedDemand,
      projected_shortfall: projectedShortfall,
      recommended_restock: recommendedRestock,
      risk_level: riskLevel,
      weekly_series: weeklySeries,
    });

    const turnoverRatio =
      item.total_quantity > 0
        ? Number((totalBorrowed / item.total_quantity).toFixed(2))
        : 0;

    demandRows.push({
      item_id: item.id,
      sku_code: item.sku_code,
      item_name: item.item_name,
      category: item.category,
      is_disposable: item.is_disposable,
      total_quantity: item.total_quantity,
      available_quantity: item.available_quantity,
      total_units_borrowed: totalBorrowed,
      checkout_count: checkoutCount,
      turnover_ratio: turnoverRatio,
    });

    const damagedUnits = itemDamagedMap.get(item.id) ?? 0;
    if (
      totalBorrowed > 0 ||
      damagedUnits > 0 ||
      item.condition_status === "Damaged"
    ) {
      const damageRate =
        totalBorrowed > 0
          ? Number(((damagedUnits / totalBorrowed) * 100).toFixed(1))
          : 0;
      damageTracking.push({
        item_id: item.id,
        sku_code: item.sku_code,
        item_name: item.item_name,
        category: item.category,
        condition_status: item.condition_status,
        total_units_borrowed: totalBorrowed,
        damaged_units: damagedUnits,
        damage_rate_pct: damageRate,
      });
    }

    if (
      item.calibration_due_at ||
      item.condition_status === "Under Calibration" ||
      item.condition_status === "Damaged"
    ) {
      let calStatus: CalibrationAlertStatus = "Scheduled";
      if (item.condition_status === "Damaged") {
        calStatus = "Damaged";
      } else if (item.condition_status === "Under Calibration") {
        calStatus = "Under Calibration";
      } else if (item.calibration_due_at && item.calibration_due_at < todayKey) {
        calStatus = "Overdue";
      } else if (
        item.calibration_due_at &&
        item.calibration_due_at <= plus30Key
      ) {
        calStatus = "Due Soon";
      }

      calibrationTracking.push({
        item_id: item.id,
        sku_code: item.sku_code,
        item_name: item.item_name,
        category: item.category,
        condition_status: item.condition_status,
        calibration_due_at: item.calibration_due_at,
        calibration_status: calStatus,
      });
    }
  }

  const riskOrder: Record<ForecastRiskLevel, number> = {
    "Deficit Alert": 0,
    Watch: 1,
    Healthy: 2,
  };
  shortageForecasts.sort((a, b) => {
    if (b.projected_shortfall !== a.projected_shortfall) {
      return b.projected_shortfall - a.projected_shortfall;
    }
    if (riskOrder[a.risk_level] !== riskOrder[b.risk_level]) {
      return riskOrder[a.risk_level] - riskOrder[b.risk_level];
    }
    if (b.ses_forecast !== a.ses_forecast) {
      return b.ses_forecast - a.ses_forecast;
    }
    return a.item_name.localeCompare(b.item_name);
  });

  const mostBorrowed = demandRows
    .filter((d) => d.total_units_borrowed > 0)
    .sort((a, b) => {
      if (b.total_units_borrowed !== a.total_units_borrowed) {
        return b.total_units_borrowed - a.total_units_borrowed;
      }
      return b.checkout_count - a.checkout_count;
    })
    .slice(0, 10);

  const idleItems = demandRows
    .filter((d) => d.total_units_borrowed === 0)
    .sort((a, b) => {
      if (a.is_disposable !== b.is_disposable) {
        return Number(a.is_disposable) - Number(b.is_disposable);
      }
      return a.item_name.localeCompare(b.item_name);
    });

  damageTracking.sort((a, b) => {
    if (b.damage_rate_pct !== a.damage_rate_pct) {
      return b.damage_rate_pct - a.damage_rate_pct;
    }
    if (b.damaged_units !== a.damaged_units) {
      return b.damaged_units - a.damaged_units;
    }
    return b.total_units_borrowed - a.total_units_borrowed;
  });

  const calOrder: Record<CalibrationAlertStatus, number> = {
    Overdue: 0,
    Damaged: 1,
    "Under Calibration": 2,
    "Due Soon": 3,
    Scheduled: 4,
  };
  calibrationTracking.sort((a, b) => {
    if (calOrder[a.calibration_status] !== calOrder[b.calibration_status]) {
      return calOrder[a.calibration_status] - calOrder[b.calibration_status];
    }
    return (a.calibration_due_at ?? "9999-12-31").localeCompare(
      b.calibration_due_at ?? "9999-12-31"
    );
  });

  const byDayOfWeek: DayOfWeekPoint[] = WEEKDAY_ORDER.map((day) => {
    const entry = dayBucket.get(day) ?? { checkouts: 0, units: 0 };
    return { day, checkouts: entry.checkouts, units: entry.units };
  });

  const byHourOfDay: HourOfDayPoint[] = Array.from(hourBucket.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([hour, entry]) => ({
      hour,
      label: formatHourShort(hour),
      checkouts: entry.checkouts,
      units: entry.units,
    }));

  let peakDayLabel = "No activity yet";
  let peakHourLabel = "No activity yet";
  if (totalCounterEvents > 0) {
    const topDay = [...byDayOfWeek].sort((a, b) => {
      if (b.checkouts !== a.checkouts) return b.checkouts - a.checkouts;
      return b.units - a.units;
    })[0];
    if (topDay && topDay.checkouts > 0) {
      peakDayLabel = topDay.day;
    }

    const topHour = [...byHourOfDay].sort((a, b) => {
      if (b.checkouts !== a.checkouts) return b.checkouts - a.checkouts;
      return b.units - a.units;
    })[0];
    if (topHour && topHour.checkouts > 0) {
      peakHourLabel = formatHourFull(topHour.hour);
    }
  }

  const peakWindowLabel =
    totalCounterEvents > 0 && peakDayLabel !== "No activity yet"
      ? `${peakDayLabel} · ${peakHourLabel}`
      : "No activity yet";

  // Daily operational summary
  const todayUnitsByRes = new Map<number, number>();
  for (const row of todayResItemRows) {
    todayUnitsByRes.set(
      row.reservation_id,
      (todayUnitsByRes.get(row.reservation_id) ?? 0) + row.quantity
    );
  }

  let approvedToday = 0;
  let pendingToday = 0;
  let totalUnitsTodayRes = 0;
  const slots: TodayBriefingSlot[] = todayResRows.map((r) => {
    const units = todayUnitsByRes.get(r.id) ?? 0;
    totalUnitsTodayRes += units;
    if (r.status === "Approved") approvedToday += 1;
    else pendingToday += 1;
    return {
      id: r.id,
      code: formatReservationCode(r.id),
      requester_name: r.requester_name,
      time_slot: r.time_slot,
      status: r.status,
      total_units: units,
    };
  });

  const deficitAlertCount = shortageForecasts.filter(
    (s) => s.risk_level === "Deficit Alert"
  ).length;
  const watchCount = shortageForecasts.filter(
    (s) => s.risk_level === "Watch"
  ).length;
  const calibrationAttentionCount = calibrationTracking.filter(
    (c) => c.calibration_status !== "Scheduled"
  ).length;

  const overallDamageRatePct =
    totalUnitsBorrowed > 0
      ? Number(((totalDamagedUnits / totalUnitsBorrowed) * 100).toFixed(1))
      : 0;

  return {
    days,
    alpha,
    active_term_label: activeTerm
      ? `AY ${activeTerm.school_year} · Trimester ${activeTerm.trimester}`
      : "No active academic term",
    generated_at_iso: now.toISOString(),
    summary: {
      deficit_alert_count: deficitAlertCount,
      watch_count: watchCount,
      total_units_borrowed: totalUnitsBorrowed,
      total_checkouts: totalCheckouts,
      peak_day_label: peakDayLabel,
      peak_hour_label: peakHourLabel,
      peak_window_label: peakWindowLabel,
      overall_damage_rate_pct: overallDamageRatePct,
      total_damaged_units: totalDamagedUnits,
      calibration_attention_count: calibrationAttentionCount,
    },
    shortage_forecasts: shortageForecasts,
    by_day_of_week: byDayOfWeek,
    by_hour_of_day: byHourOfDay,
    most_borrowed: mostBorrowed,
    idle_items: idleItems,
    damage_tracking: damageTracking,
    calibration_tracking: calibrationTracking,
    daily_summary: {
      today_label: new Intl.DateTimeFormat("en-PH", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "Asia/Manila",
      }).format(now),
      morning_briefing: {
        approved_count: approvedToday,
        pending_count: pendingToday,
        total_units: totalUnitsTodayRes,
        slots,
      },
      end_of_day: {
        released_today_count: releasedTodayCount,
        returned_today_count: Number(returnedTodayRow?.count ?? 0),
        units_released_today: unitsReleasedToday,
        active_out_now_count: Number(activeOutRow?.count ?? 0),
      },
      overdue_and_holds: {
        overdue_count: Number(overdueRow?.count ?? 0),
        damaged_hold_count: Number(damagedHoldRow?.count ?? 0),
        clearance_freeze_count:
          Number(frozenUsersRow?.count ?? 0) +
          Number(frozenWalkInsRow?.count ?? 0),
      },
    },
  };
}
