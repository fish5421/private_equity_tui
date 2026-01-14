import { describe, expect, it } from "vitest";
import { calculateScenarioMetrics } from "../../src/services/analysis.js";

describe("calculateScenarioMetrics", () => {
  it("computes scenario metrics for a deterministic fixture", () => {
    const listing = {
      askingPrice: 350000,
      annualProfit: 70000
    };

    const result = calculateScenarioMetrics(listing, {
      leverage: 0.5,
      holdPeriodYears: 5,
      exitMultipleDelta: 0
    });

    expect(result.cashOnCashReturn).toBeCloseTo(0.3, 3);
    expect(result.dscr).toBeCloseTo(4, 3);
    expect(result.moic).toBeCloseTo(2.5, 3);
    expect(result.irr).toBeCloseTo(0.201, 3);
    expect(result.paybackPeriod).toBeCloseTo(3.333, 3);
  });
});
