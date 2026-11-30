// Input validation for the order route. Everything from the browser is untrusted:
// unknown fields are dropped, strings are length-capped, prices come only from the catalog.
import type { Touch } from "./attribution.js";
import { normalizePhone } from "./phone.js";

export type Catalog = Record<string, { name: string; price: number }>;

export type OrderInput = {
  customer: { name: string; phone: string; email?: string; address?: string; city?: string; zip?: string; note?: string };
  lines: { slug: string; name: string; price: number; qty: number }[];
  touch: Touch | null;
  meta: { consent: boolean; fbp?: string; fbc?: string; url?: string };
};

export type ParseResult = { ok: true; value: OrderInput } | { ok: false; error: string; field: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : undefined);
const fail = (field: string, error: string): ParseResult => ({ ok: false, field, error });

const MAX_TOUCH_AGE_MS = 31 * 24 * 60 * 60 * 1000;

export function parseOrderRequest(body: unknown, catalog: Catalog, now = Date.now()): ParseResult {
  if (!isObj(body)) return fail("body", "Body must be a JSON object");

  // Customer
  const c = isObj(body.customer) ? body.customer : {};
  const name = str(c.name, 100);
  if (!name || name.length < 2) return fail("customer.name", "Name is required (2-100 characters)");
  const rawPhone = str(c.phone, 30);
  if (!rawPhone || !/^[0-9+()\s./-]+$/.test(rawPhone)) return fail("customer.phone", "Phone is required");
  const digits = normalizePhone(rawPhone);
  if (digits.length < 9 || digits.length > 15) return fail("customer.phone", "Phone number has the wrong length");
  let email: string | undefined;
  if (c.email !== undefined && c.email !== "") {
    email = str(c.email, 254);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("customer.email", "Email is not valid");
  }
  let zip: string | undefined;
  if (c.zip !== undefined && c.zip !== "") {
    zip = str(c.zip, 10);
    if (!zip || !/^\d{5}$/.test(zip)) return fail("customer.zip", "ZIP must have 5 digits");
  }
  const customer = {
    name,
    phone: rawPhone,
    email,
    address: str(c.address, 200),
    city: str(c.city, 80),
    zip,
    note: str(c.note, 500),
  };

  // Items: known slugs only, integer quantities 1-99, duplicates merged, at most 20 lines.
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 20) {
    return fail("items", "Cart must have 1-20 items");
  }
  const qty = new Map<string, number>();
  for (const it of body.items) {
    if (!isObj(it) || typeof it.slug !== "string" || !Object.prototype.hasOwnProperty.call(catalog, it.slug)) {
      return fail("items", "Unknown product");
    }
    if (!Number.isInteger(it.qty) || (it.qty as number) < 1 || (it.qty as number) > 99) {
      return fail("items", "Quantity must be a whole number from 1 to 99");
    }
    qty.set(it.slug, (qty.get(it.slug) ?? 0) + (it.qty as number));
  }
  for (const q of qty.values()) if (q > 99) return fail("items", "Quantity must be a whole number from 1 to 99");
  const lines = [...qty].map(([slug, q]) => ({ slug, qty: q, name: catalog[slug].name, price: catalog[slug].price }));

  return { ok: true, value: { customer, lines, touch: parseTouch(body.touch, now), meta: parseMeta(body.meta) } };
}

/** Attribution is optional: a malformed or stale touch is dropped (null), it never rejects the order. */
export function parseTouch(v: unknown, now = Date.now()): Touch | null {
  if (!isObj(v) || typeof v.at !== "number" || !Number.isFinite(v.at)) return null;
  if (v.at > now + 60_000 || now - v.at > MAX_TOUCH_AGE_MS) return null;
  const s = (x: unknown) => str(x, 200);
  return {
    utmSource: s(v.utmSource),
    utmMedium: s(v.utmMedium),
    utmCampaign: s(v.utmCampaign),
    utmTerm: s(v.utmTerm),
    utmContent: s(v.utmContent),
    landing: typeof v.landing === "string" && v.landing.startsWith("/") ? s(v.landing) : undefined,
    referrer: typeof v.referrer === "string" && /^[a-z0-9.-]{1,253}$/i.test(v.referrer) ? v.referrer : undefined,
    fbclid: v.fbclid === true || undefined,
    gclid: v.gclid === true || undefined,
    at: v.at,
  };
}

function parseMeta(v: unknown): OrderInput["meta"] {
  if (!isObj(v)) return { consent: false };
  const cookie = (x: unknown) => (typeof x === "string" && /^fb\.\d\.\d+\.[\w.-]{1,200}$/.test(x) ? x : undefined);
  const url = typeof v.url === "string" && v.url.length <= 500 && /^https?:\/\//.test(v.url) ? v.url : undefined;
  return { consent: v.consent === true, fbp: cookie(v.fbp), fbc: cookie(v.fbc), url };
}
