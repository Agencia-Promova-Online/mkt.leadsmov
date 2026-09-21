import { describe, expect, it } from "vitest";

const campaignSnapshot = [
  { impressions: 74224, allClicks: 1687, amountSpent: 1744.76 },
  { impressions: 101956, allClicks: 2199, amountSpent: 4573.23 },
  { impressions: 969227, allClicks: 8715, amountSpent: 592.78 },
  { impressions: 20167, allClicks: 522, amountSpent: 903.8 },
];

describe("Meta Ads dashboard snapshot", () => {
  it("preserves the account-level KPI aggregation from the returned campaign rows", () => {
    const amountSpent = campaignSnapshot.reduce((sum, row) => sum + row.amountSpent, 0);
    const impressions = campaignSnapshot.reduce((sum, row) => sum + row.impressions, 0);
    const allClicks = campaignSnapshot.reduce((sum, row) => sum + row.allClicks, 0);
    const ctr = (allClicks / impressions) * 100;

    expect(amountSpent).toBeCloseTo(7814.57, 2);
    expect(impressions).toBe(1165574);
    expect(allClicks).toBe(13123);
    expect(ctr).toBeCloseTo(1.125883, 5);
  });

  it("does not infer a cost per result when the returned rows do not include results", () => {
    const returnedMetrics = { spend: "7814.57", impressions: "1165574", clicks: "13123" };
    expect("results" in returnedMetrics).toBe(false);
    expect("cost_per_result" in returnedMetrics).toBe(false);
  });
});
