import { describe, expect, it } from "vitest";
import { getDashboard, listAccounts } from "./metaAds";

describe("meta dashboard backend", () => {
  it("returns different real snapshots for supported periods", () => {
    const last7d = getDashboard("act_619705543361326", "last_7d");
    const last30d = getDashboard("act_619705543361326", "last_30d");
    const last90d = getDashboard("act_619705543361326", "last_90d");

    expect(last7d.hasData).toBe(true);
    expect(last7d.periodLabel).toBe("Últimos 7 dias");
    expect(last7d.campaigns[0]?.amountSpent).toBe(514.4);
    expect(last30d.campaigns[0]?.amountSpent).toBe(1744.76);
    expect(last90d.campaigns[0]?.amountSpent).toBe(3533.48);
    expect(last7d.campaigns[0]?.amountSpent).not.toBe(last30d.campaigns[0]?.amountSpent);
  });

  it("exposes connected accounts and an honest empty state for accounts without returned insights", () => {
    expect(listAccounts().length).toBeGreaterThan(1);
    const empty = getDashboard("act_638681331483144", "last_30d");
    expect(empty.hasData).toBe(false);
    expect(empty.campaigns).toEqual([]);
  });
});
