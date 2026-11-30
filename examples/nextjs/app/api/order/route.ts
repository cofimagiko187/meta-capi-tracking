// Example Next.js route: accept an order, store it with first-party attribution,
// and send a deduplicated, hashed Purchase to the Conversions API (only with consent).
import { NextResponse } from "next/server";
import { adLabel, buildPurchaseEvent, channelFor, clientIp, sendEvents, type Touch } from "meta-capi-tracking";

const PRICES: Record<string, number> = { "bladder-kit": 5700, "stomach-kit": 6800 }; // server-side source of truth

export async function POST(req: Request) {
  const body = await req.json();
  const lines = (body.items ?? []).filter((i: { slug: string; qty: number }) => PRICES[i.slug] && i.qty > 0);
  if (!lines.length) return NextResponse.json({ error: "Empty cart" }, { status: 400 });

  const value = lines.reduce((s: number, l: { slug: string; qty: number }) => s + PRICES[l.slug] * l.qty, 0);
  const orderId = `N${Date.now().toString(36).toUpperCase()}`;
  const touch: Touch | null = body.touch ?? null;

  // Order row for your own table (Sheets, DB...): the ad that brought the customer travels with the order.
  const row = { orderId, value, channel: channelFor(touch), ad: adLabel(touch), phone: body.customer.phone, status: "new" };
  await saveOrder(row);

  if (body.meta?.consent) {
    const event = buildPurchaseEvent({
      orderId,
      value,
      currency: "RSD",
      lines,
      customer: body.customer,
      ctx: {
        ip: clientIp(req.headers),
        userAgent: req.headers.get("user-agent") ?? undefined,
        fbp: body.meta.fbp,
        fbc: body.meta.fbc,
        pageUrl: body.meta.url,
      },
    });
    await sendEvents([event]);
  }
  return NextResponse.json({ orderId, value }); // the browser then calls trackPurchase(orderId, ...)
}

async function saveOrder(row: object) {
  console.log("order", row);
}
