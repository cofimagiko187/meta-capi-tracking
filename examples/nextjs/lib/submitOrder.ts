"use client";
// Checkout: send the order with the stored touch and Meta cookies, then fire the browser
// half of the Purchase with the same event_id the server uses.
import { hasConsent, readTouch, trackPurchase } from "meta-capi-tracking/browser";

const cookie = (name: string) => document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))?.[1];

export async function submitOrder(customer: Record<string, string>, items: { slug: string; qty: number }[]) {
  const consent = hasConsent();
  const res = await fetch("/api/order", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      customer,
      items,
      touch: readTouch(),
      meta: consent ? { consent: true, fbp: cookie("_fbp"), fbc: cookie("_fbc"), url: location.origin + location.pathname } : null,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Order failed");
  trackPurchase(data.orderId, { value: data.total, currency: "RSD" });
  return data as { orderId: string; total: number };
}
