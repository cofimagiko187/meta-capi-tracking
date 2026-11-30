import { createHash } from "node:crypto";
import { purchaseEventId } from "./capi-ids";
import { neutralId, safeSourceUrl } from "./privacy";

export const sha256 = (v?: string) =>
  v ? createHash("sha256").update(v.trim().toLowerCase()).digest("hex") : undefined;

/** Serbian phone to E.164 digits without "+": 060 123 4567 -> 381601234567. */
export function normalizePhone(phone: string, countryCode = "381") {
  const d = phone.replace(/\D/g, "");
  if (d.startsWith(countryCode)) return d;
  if (d.startsWith("00")) return d.slice(2);
  if (d.startsWith("0")) return `${countryCode}${d.slice(1)}`;
  return d;
}

/** One ID shared by browser and server so Meta deduplicates the Purchase. */
export { purchaseEventId } from "./capi-ids";

export type Customer = { name: string; phone: string; email?: string; city?: string; zip?: string };
export type Line = { slug: string; qty: number };
export type RequestContext = { ip?: string; userAgent?: string; fbp?: string; fbc?: string; pageUrl?: string };

/** Pure builder for the Conversions API Purchase event. All personal data is SHA-256 hashed. */
export function buildPurchaseEvent(o: {
  orderId: string;
  value: number;
  currency: string;
  lines: Line[];
  customer: Customer;
  ctx: RequestContext;
  country?: string;
  now?: number;
}) {
  const [first, ...rest] = o.customer.name.trim().split(/\s+/);
  const phone = sha256(normalizePhone(o.customer.phone));
  return {
    event_name: "Purchase" as const,
    event_time: Math.floor((o.now ?? Date.now()) / 1000),
    event_id: purchaseEventId(o.orderId),
    action_source: "website" as const,
    event_source_url: safeSourceUrl(o.ctx.pageUrl),
    user_data: {
      ph: [phone],
      em: o.customer.email ? [sha256(o.customer.email)] : undefined,
      fn: first ? [sha256(first)] : undefined,
      ln: rest.length ? [sha256(rest.join(" "))] : undefined,
      ct: o.customer.city ? [sha256(o.customer.city.replace(/\s+/g, ""))] : undefined,
      zp: o.customer.zip ? [sha256(o.customer.zip)] : undefined,
      country: [sha256(o.country ?? "rs")],
      external_id: [phone], // stable customer key: same phone = same person
      client_ip_address: o.ctx.ip,
      client_user_agent: o.ctx.userAgent,
      fbp: o.ctx.fbp,
      fbc: o.ctx.fbc,
    },
    custom_data: {
      currency: o.currency,
      value: o.value,
      content_type: "product",
      content_ids: o.lines.map((l) => neutralId(l.slug)),
      num_items: o.lines.reduce((n, l) => n + l.qty, 0),
      order_id: o.orderId,
    },
  };
}

/** Client IP: Netlify's header first (x-forwarded-for may hold a proxy), then x-forwarded-for. */
export function clientIp(headers: Headers) {
  return headers.get("x-nf-client-connection-ip") ?? headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? undefined;
}

/** Send events to the Conversions API. Returns "off" when not configured, so local dev never calls Meta. */
export async function sendEvents(
  events: object[],
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<"ok" | "off" | "fail"> {
  const pixel = env.NEXT_PUBLIC_META_PIXEL_ID;
  const token = env.META_CAPI_TOKEN;
  if (!pixel || !token) return "off";
  const version = env.META_API_VERSION || "v26.0";
  try {
    const res = await fetchImpl(`https://graph.facebook.com/${version}/${pixel}/events?access_token=${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: events, test_event_code: env.META_TEST_EVENT_CODE || undefined }),
    });
    return res.ok ? "ok" : "fail";
  } catch {
    return "fail";
  }
}
