// Example Next.js route: one order fans out to the order table, a Telegram alert and Meta CAPI.
import { NextResponse } from "next/server";
import {
  buildOrderRow, buildPurchaseEvent, clientIp, deliveryOutcome, notifyTelegram, orderMessage, sendEvents, sendToSheet,
  type Touch,
} from "meta-capi-tracking";

// Server-side source of truth for prices: browser totals are never trusted.
const PRODUCTS: Record<string, { name: string; price: number }> = {
  "bladder-kit": { name: "Bladder kit", price: 5700 },
  "stomach-kit": { name: "Stomach kit", price: 6800 },
};

export async function POST(req: Request) {
  const body = await req.json();
  const lines = (body.items ?? [])
    .filter((i: { slug: string; qty: number }) => PRODUCTS[i.slug] && i.qty > 0 && i.qty <= 99)
    .map((i: { slug: string; qty: number }) => ({ slug: i.slug, qty: i.qty, ...PRODUCTS[i.slug] }));
  if (!lines.length) return NextResponse.json({ error: "Empty cart" }, { status: 400 });

  const total = lines.reduce((s: number, l: { price: number; qty: number }) => s + l.price * l.qty, 0);
  const orderId = `N${Date.now().toString(36).toUpperCase()}`;
  const touch: Touch | null = body.touch ?? null;
  const row = buildOrderRow({ orderId, lines, total, phone: body.customer.phone, touch });

  const outcome = deliveryOutcome(
    await Promise.all([sendToSheet({ ...row }), notifyTelegram(orderMessage(row, body.customer), orderId)]),
  );
  if (outcome === "failed") {
    return NextResponse.json({ error: "Order not sent. Please call us." }, { status: 502 });
  }
  if (outcome === "local-only") console.log("order (local)", row);

  // Meta Conversions API, only with consent. Same event_id as the browser Pixel.
  if (body.meta?.consent) {
    await sendEvents([
      buildPurchaseEvent({
        orderId, value: total, currency: "RSD", lines, customer: body.customer,
        ctx: {
          ip: clientIp(req.headers), userAgent: req.headers.get("user-agent") ?? undefined,
          fbp: body.meta.fbp, fbc: body.meta.fbc, pageUrl: body.meta.url,
        },
      }),
    ]);
  }
  return NextResponse.json({ orderId, total }); // browser then calls trackPurchase(orderId, ...)
}
