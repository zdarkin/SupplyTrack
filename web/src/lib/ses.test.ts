import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SES_ALPHA,
  clampSesAlpha,
  computeShortageAssessment,
  computeSimpleExponentialSmoothing,
} from "./ses";

describe("Simple Exponential Smoothing (SES)", () => {
  it("defaults alpha to 0.30 and clamps out-of-range values", () => {
    assert.equal(DEFAULT_SES_ALPHA, 0.3);
    assert.equal(clampSesAlpha(undefined), 0.3);
    assert.equal(clampSesAlpha(Number.NaN), 0.3);
    assert.equal(clampSesAlpha(0.01), 0.1);
    assert.equal(clampSesAlpha(1.5), 0.9);
  });

  it("handles empty and single-point series cleanly", () => {
    const empty = computeSimpleExponentialSmoothing([], 0.3);
    assert.deepEqual(empty.forecasts, []);
    assert.equal(empty.nextForecast, 0);

    const single = computeSimpleExponentialSmoothing([7], 0.3);
    assert.deepEqual(single.forecasts, [7]);
    assert.equal(single.nextForecast, 7);
  });

  it("stays exact on a constant demand series", () => {
    const result = computeSimpleExponentialSmoothing([10, 10, 10, 10], 0.3);
    assert.deepEqual(result.forecasts, [10, 10, 10, 10]);
    assert.equal(result.nextForecast, 10);
  });

  it("matches hand-calculated SES recurrence for alpha = 0.30", () => {
    // y = [10, 14, 12, 18], alpha = 0.30
    // y_hat_1 = 10
    // y_hat_2 = 0.3*10 + 0.7*10 = 10.0
    // y_hat_3 = 0.3*14 + 0.7*10 = 11.2
    // y_hat_4 = 0.3*12 + 0.7*11.2 = 11.44 -> 11.4
    // y_hat_5 = 0.3*18 + 0.7*11.44 = 13.408 -> 13.4
    const result = computeSimpleExponentialSmoothing([10, 14, 12, 18], 0.3);
    assert.deepEqual(result.forecasts, [10, 10, 11.2, 11.4]);
    assert.equal(result.nextForecast, 13.4);
  });

  it("matches hand-calculated SES recurrence for alpha = 0.50", () => {
    // y = [4, 8, 12], alpha = 0.50
    // y_hat_1 = 4, y_hat_2 = 4, y_hat_3 = 6, y_hat_4 = 9.0
    const result = computeSimpleExponentialSmoothing([4, 8, 12], 0.5);
    assert.deepEqual(result.forecasts, [4, 4, 6]);
    assert.equal(result.nextForecast, 9);
  });
});

describe("Shortage & Restock Assessment", () => {
  it("flags Deficit Alert when projected demand exceeds available stock", () => {
    const res = computeShortageAssessment({
      sesForecast: 13.4,
      upcomingReserved: 10,
      availableQuantity: 10,
      minStockThreshold: 5,
    });
    assert.equal(res.projectedDemand, 14);
    assert.equal(res.projectedShortfall, 4);
    assert.equal(res.recommendedRestock, 9);
    assert.equal(res.riskLevel, "Deficit Alert");
  });

  it("uses deterministic upcoming reservations when higher than SES forecast", () => {
    const res = computeShortageAssessment({
      sesForecast: 4.2,
      upcomingReserved: 18,
      availableQuantity: 15,
      minStockThreshold: 6,
    });
    assert.equal(res.projectedDemand, 18);
    assert.equal(res.projectedShortfall, 3);
    assert.equal(res.recommendedRestock, 9);
    assert.equal(res.riskLevel, "Deficit Alert");
  });

  it("flags Watch when post-demand stock falls at or below min threshold", () => {
    const res = computeShortageAssessment({
      sesForecast: 10,
      upcomingReserved: 5,
      availableQuantity: 14,
      minStockThreshold: 5,
    });
    assert.equal(res.projectedShortfall, 0);
    assert.equal(res.recommendedRestock, 1);
    assert.equal(res.riskLevel, "Watch");
  });

  it("marks Healthy when available stock comfortably covers projected demand and threshold", () => {
    const res = computeShortageAssessment({
      sesForecast: 6.5,
      upcomingReserved: 4,
      availableQuantity: 30,
      minStockThreshold: 5,
    });
    assert.equal(res.projectedDemand, 7);
    assert.equal(res.projectedShortfall, 0);
    assert.equal(res.recommendedRestock, 0);
    assert.equal(res.riskLevel, "Healthy");
  });
});
