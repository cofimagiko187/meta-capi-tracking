import { describe, expect, it } from "vitest";
import { adFromLabel, adMetrics, costPerPaidOrder, type AdMetrics } from "../src/metrics.js";

const label = (ad: string) => `campaign: Sales · ad set: Broad · ad: ${ad} · landing: /offer/k1`;

describe("adMetrics", () => {
  const rows = [
    { ad: label("A"), status: "Delivered", amount: 5700 },
    { ad: label("A"), status: "Delivered", amount: 6800 },
    { ad: label("A"), status: "Cancelled", amount: 5700 },
    { ad: label("A"), status: "Shipped", amount: 5700 },
    { ad: label("A"), status: "New", amount: 5700 },
    { ad: label("B"), status: "New", amount: 5700 },
    { ad: "", status: "Delivered", amount: 1000 },
  ];
  const m = adMetrics(rows);
  const a = m.find((x: AdMetrics) => x.ad === "A")!;

  it("pickup rate = Delivered / (Delivered + Cancelled); open orders are excluded", () => {
    expect(a).toMatchObject({ orders: 5, delivered: 2, cancelled: 1, open: 2, paidRevenue: 12500 });
    expect(a.pickupRate).toBeCloseTo(2 / 3);
  });

  it("is null until at least one order is resolved", () => {
    expect(m.find((x: AdMetrics) => x.ad === "B")!.pickupRate).toBeNull();
  });

  it("groups rows without an ad label", () => {
    expect(m.find((x: AdMetrics) => x.ad === "(no ad)")).toMatchObject({ orders: 1, delivered: 1 });
  });

  it("cost per paid order uses delivered orders only", () => {
    expect(costPerPaidOrder(50, a)).toBe(25);
    expect(costPerPaidOrder(50, m.find((x: AdMetrics) => x.ad === "B")!)).toBeNull();
  });
});

describe("adFromLabel", () => {
  it("extracts the ad name", () => {
    expect(adFromLabel(label("friend-water-v1"))).toBe("friend-water-v1");
    expect(adFromLabel("campaign: X")).toBe("(no ad)");
  });
});
