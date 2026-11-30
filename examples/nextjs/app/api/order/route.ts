// POST /api/order: validate, fan out to the order table and Telegram, then send a
// deduplicated Purchase to the Conversions API (only with consent).
import { NextResponse } from "next/server";
import {
  buildOrderRow,
  buildPurchaseEvent,
  clientIp,
  deliveryOutcome,
  notifyTelegram,
  orderMessage,
  parseOrderRequest,
  sendEvents,
  sendToSheet,
  type Catalog,
} from "meta-capi-tracking";

// Server-side source of truth for products and prices.
const CATALOG: Catalog = {
  "bladder-kit": { name: "Bladder kit", price: 5700 },
  "stomach-kit": { name: "Stomach kit", price: 6800 },
};

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = parseOrderRequest(body, CATALOG);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error, field: parsed.field }, { status: 400 });
  const { customer, lines, touch, meta } = parsed.value;

  const total = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const orderId = `N${Date.now().toString(36).toUpperCase()}`;
  const row = buildOrderRow({ orderId, lines, total, phone: customer.phone, touch });

  const outcome = deliveryOutcome(
    await Promise.all([sendToSheet({ ...row }), notifyTelegram(orderMessage(row, customer), orderId)]),
  );
  if (outcome === "failed") return NextResponse.json({ error: "Order not sent. Please call us." }, { status: 502 });
  if (outcome === "local-only") console.log("order (local only)", row);

  if (meta.consent) {
    await sendEvents([
      buildPurchaseEvent({
        orderId,
        value: total,
        currency: "RSD",
        lines,
        customer,
        ctx: {
          ip: clientIp(req.headers),
          userAgent: req.headers.get("user-agent") ?? undefined,
          fbp: meta.fbp,
          fbc: meta.fbc,
          pageUrl: meta.url,
        },
      }),
    ]);
  }
  return NextResponse.json({ orderId, total });
}
