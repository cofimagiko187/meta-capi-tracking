// Per-ad metrics from order rows (e.g. exported from the order table).
export type MetricRow = { ad: string; status: string; amount: number };

export type AdMetrics = {
  ad: string;
  orders: number;
  delivered: number;
  cancelled: number;
  open: number; // New or Shipped: outcome not known yet
  /** Delivered / (Delivered + Cancelled). Open orders are excluded; null until one order is resolved. */
  pickupRate: number | null;
  paidRevenue: number; // sum of Delivered amounts
};

/** "campaign: X · ad set: Y · ad: Z · landing: /p" -> "Z" (falls back to "(no ad)"). */
export function adFromLabel(label: string) {
  const part = String(label ?? "")
    .split(" · ")
    .find((p) => p.startsWith("ad: "));
  return part ? part.slice(4) : "(no ad)";
}

export function adMetrics(rows: MetricRow[]): AdMetrics[] {
  const by = new Map<string, AdMetrics>();
  for (const r of rows) {
    const ad = adFromLabel(r.ad);
    const m = by.get(ad) ?? { ad, orders: 0, delivered: 0, cancelled: 0, open: 0, pickupRate: null, paidRevenue: 0 };
    m.orders++;
    if (r.status === "Delivered") {
      m.delivered++;
      m.paidRevenue += Number(r.amount) || 0;
    } else if (r.status === "Cancelled") m.cancelled++;
    else m.open++;
    by.set(ad, m);
  }
  for (const m of by.values()) {
    const resolved = m.delivered + m.cancelled;
    m.pickupRate = resolved ? m.delivered / resolved : null;
  }
  return [...by.values()].sort((a, b) => b.orders - a.orders);
}

/** Spend per ad (from Ads Manager) / delivered orders. null when nothing was delivered. */
export function costPerPaidOrder(spend: number, m: AdMetrics) {
  return m.delivered ? spend / m.delivered : null;
}
