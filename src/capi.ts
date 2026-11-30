import { createHash } from "node:crypto";
import { purchaseEventId } from "./capi-ids.js";
import { normalizePhone } from "./phone.js";
import { neutralId, safeSourceUrl } from "./privacy.js";

export const sha256 = (v?: string) =>
  v ? createHash("sha256").update(v.trim().toLowerCase()).digest("hex") : undefined;


/** One ID shared by browser and server so Meta deduplicates the Purchase. */
export { purchaseEventId } from "./capi-ids.js";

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

export type SendOptions = {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  log?: (message: string, details: Record<string, unknown>) => void;
};

/**
 * Send events to the Conversions API.
 * - Returns "off" when the pixel ID or token is missing, so local runs never call Meta.
 * - Aborts after `timeoutMs` (default 8000 ms) so a slow Meta response cannot hold the order route.
 * - Logs failures with HTTP status, Meta's error message and fbtrace_id. The access token is never logged.
 * - Adds `test_event_code` only when META_TEST_EVENT_CODE is set.
 */
export async function sendEvents(events: object[], opts: SendOptions = {}): Promise<"ok" | "off" | "fail"> {
  const env = opts.env ?? process.env;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const log = opts.log ?? ((m, d) => console.error(m, d));
  const pixel = env.NEXT_PUBLIC_META_PIXEL_ID;
  const token = env.META_CAPI_TOKEN;
  if (!pixel || !token) return "off";
  const version = env.META_API_VERSION || "v26.0";
  const endpoint = `https://graph.facebook.com/${version}/${pixel}/events`;
  try {
    const res = await fetchImpl(`${endpoint}?access_token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: events, test_event_code: env.META_TEST_EVENT_CODE || undefined }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 8000),
    });
    if (res.ok) return "ok";
    const body = (await res.json().catch(() => null)) as { error?: { message?: string; fbtrace_id?: string } } | null;
    log("[capi] Meta rejected events", {
      endpoint,
      status: res.status,
      error: body?.error?.message,
      fbtrace_id: body?.error?.fbtrace_id,
    });
    return "fail";
  } catch (err) {
    const name = (err as Error)?.name;
    log("[capi] request failed", {
      endpoint,
      reason: name === "TimeoutError" || name === "AbortError" ? "timeout" : (err as Error)?.message,
    });
    return "fail";
  }
}
