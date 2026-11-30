// Order pipeline: one order fans out to the order table, a Telegram alert and Meta CAPI.
// The order table is the first-party source of truth: it joins the ad that brought the
// customer with the delivery status set later from Telegram.
import { adLabel, channelFor, type Touch } from "./attribution.js";
import { escapeHtml, statusKeyboard, tg } from "./telegram.js";

export type Result = "ok" | "off" | "fail";

export type OrderRow = {
  orderId: string;
  products: string;
  amount: number;
  channel: string; // where the order was placed: "Website", "Phone", "Instagram DM"...
  source: string; // where the customer came from (attribution channel)
  ad: string; // "campaign · ad set · ad · landing"
  status: string;
  phone: string; // customer key for returning-customer detection (stays in the private sheet)
};

export function buildOrderRow(o: {
  orderId: string;
  lines: { name: string; qty: number }[];
  total: number;
  phone: string;
  touch: Touch | null | undefined;
  now?: number;
}): OrderRow {
  return {
    orderId: o.orderId,
    products: o.lines.map((l) => `${l.qty}× ${l.name}`).join(", "),
    amount: o.total,
    channel: "Website",
    source: channelFor(o.touch, o.now),
    ad: adLabel(o.touch),
    status: "New",
    phone: o.phone,
  };
}

export function orderMessage(row: OrderRow, customer: { name: string; city?: string }) {
  return [
    `🛒 <b>New order ${escapeHtml(row.orderId)}</b>`,
    escapeHtml(row.products),
    `<b>Total: ${row.amount}</b>`,
    "",
    `👤 ${escapeHtml(customer.name)}${customer.city ? `, ${escapeHtml(customer.city)}` : ""}`,
    `Source: ${escapeHtml(row.source)}${row.ad ? ` (${escapeHtml(row.ad)})` : ""}`,
  ].join("\n");
}

/** POST to a Google Apps Script web app (apps-script/OrdersSheet.gs). */
export async function sendToSheet(
  payload: Record<string, unknown>,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<Result> {
  const url = env.SHEETS_WEBHOOK_URL;
  if (!url) return "off";
  try {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret: env.SHEETS_SECRET, ...payload }),
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json().catch(() => null);
    return res.ok && data?.ok ? "ok" : "fail";
  } catch {
    return "fail";
  }
}

export async function notifyTelegram(
  html: string,
  orderId: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<Result> {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return "off";
  try {
    const data = await tg(
      "sendMessage",
      { chat_id: env.TELEGRAM_CHAT_ID, text: html, parse_mode: "HTML", reply_markup: statusKeyboard(orderId) },
      env,
      fetchImpl,
    );
    return data?.ok ? "ok" : "fail";
  } catch {
    return "fail";
  }
}

/**
 * Delivery policy: the order is accepted if at least one configured channel received it.
 * If nothing is configured (local dev), it is only logged. If everything configured failed,
 * the customer gets an error with a phone number instead of a silent loss.
 */
export function deliveryOutcome(results: Result[]): "accepted" | "local-only" | "failed" {
  const configured = results.filter((r) => r !== "off");
  if (configured.length === 0) return "local-only";
  return configured.includes("ok") ? "accepted" : "failed";
}
