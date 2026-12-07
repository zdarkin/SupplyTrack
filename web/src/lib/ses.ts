export const DEFAULT_SES_ALPHA = 0.3;

export type ForecastRiskLevel = "Deficit Alert" | "Watch" | "Healthy";

export interface SesResult {
  alpha: number;
  forecasts: number[];
  nextForecast: number;
}

export function clampSesAlpha(rawAlpha?: number): number {
  const value =
    rawAlpha !== undefined && Number.isFinite(rawAlpha)
      ? rawAlpha
      : DEFAULT_SES_ALPHA;
  return Number(Math.min(0.9, Math.max(0.1, value)).toFixed(2));
}

/**
 * Simple Exponential Smoothing (SES):
 *   y_hat_1 = y_1
 *   y_hat_{t+1} = alpha * y_t + (1 - alpha) * y_hat_t
 */
export function computeSimpleExponentialSmoothing(
  series: number[],
  rawAlpha: number = DEFAULT_SES_ALPHA
): SesResult {
  const alpha = clampSesAlpha(rawAlpha);
  if (series.length === 0) {
    return { alpha, forecasts: [], nextForecast: 0 };
  }

  let yhat = series[0] ?? 0;
  const forecasts: number[] = [];

  for (let t = 0; t < series.length; t += 1) {
    forecasts.push(Number(yhat.toFixed(1)));
    yhat = alpha * (series[t] ?? 0) + (1 - alpha) * yhat;
  }

  return {
    alpha,
    forecasts,
    nextForecast: Number(yhat.toFixed(1)),
  };
}

export interface ShortageAssessment {
  projectedDemand: number;
  projectedShortfall: number;
  recommendedRestock: number;
  riskLevel: ForecastRiskLevel;
}

export function computeShortageAssessment(params: {
  sesForecast: number;
  upcomingReserved: number;
  availableQuantity: number;
  minStockThreshold: number;
}): ShortageAssessment {
  const projectedDemand = Math.ceil(
    params.sesForecast + params.upcomingReserved
  );
  const projectedShortfall = Math.max(
    0,
    projectedDemand - params.availableQuantity
  );
  const remainingAfterProjected = params.availableQuantity - projectedDemand;

  if (projectedShortfall > 0) {
    return {
      projectedDemand,
      projectedShortfall,
      recommendedRestock: projectedShortfall + params.minStockThreshold,
      riskLevel: "Deficit Alert",
    };
  }

  if (remainingAfterProjected <= params.minStockThreshold) {
    return {
      projectedDemand,
      projectedShortfall: 0,
      recommendedRestock: Math.max(
        0,
        params.minStockThreshold - remainingAfterProjected
      ),
      riskLevel: "Watch",
    };
  }

  return {
    projectedDemand,
    projectedShortfall: 0,
    recommendedRestock: 0,
    riskLevel: "Healthy",
  };
}

/**
 * Aggregates historical weekly demand y(t) strictly from unscheduled counter
 * borrowings (reservation_id IS NULL) so scheduled reservations are not double-counted.
 */
export function accumulateUnscheduledWeeklyDemand(
  rows: Array<{
    item_id: number;
    quantity: number;
    week_index: number;
    reservation_id: number | null;
  }>,
  numWeeks: number
): Map<number, number[]> {
  const itemWeeklyMap = new Map<number, number[]>();
  for (const row of rows) {
    if (row.reservation_id !== null) {
      continue;
    }
    if (row.week_index < 0 || row.week_index >= numWeeks) {
      continue;
    }
    const weeklyArr =
      itemWeeklyMap.get(row.item_id) ??
      Array.from({ length: numWeeks }, () => 0);
    weeklyArr[row.week_index] = (weeklyArr[row.week_index] ?? 0) + row.quantity;
    itemWeeklyMap.set(row.item_id, weeklyArr);
  }
  return itemWeeklyMap;
}
