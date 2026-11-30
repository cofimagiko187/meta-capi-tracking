import { describe, expect, it } from "vitest";
import { parseOrderRequest, parseTouch } from "../src/validate.js";

const CATALOG = { "bladder-kit": { name: "Bladder kit", price: 5700 }, "stomach-kit": { name: "Stomach kit", price: 6800 } };
const now = 1_800_000_000_000;
const valid = () => ({
  customer: { name: "Ana Petrović", phone: "060 123 4567", city: "Novi Sad", zip: "21000", email: "" },
  items: [{ slug: "bladder-kit", qty: 1 }, { slug: "bladder-kit", qty: 2 }],
  touch: { utmMedium: "paid_social", utmContent: "friend-water-v1", landing: "/offer/k1", at: now - 1000, evil: "x" },
  meta: { consent: true, fbp: "fb.1.1700000000.123456", fbc: "<script>", url: "https://shop.example/cart" },
});

describe("parseOrderRequest", () => {
  it("accepts a valid order, merges duplicate lines and takes prices from the catalog", () => {
    const r = parseOrderRequest(valid(), CATALOG, now);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.lines).toEqual([{ slug: "bladder-kit", qty: 3, name: "Bladder kit", price: 5700 }]);
    expect(r.value.customer.email).toBeUndefined();
  });

  it("drops unknown touch fields and invalid Meta cookies", () => {
    const r = parseOrderRequest(valid(), CATALOG, now);
    if (!r.ok) throw new Error();
    expect(r.value.touch).not.toHaveProperty("evil");
    expect(r.value.meta).toEqual({ consent: true, fbp: "fb.1.1700000000.123456", fbc: undefined, url: "https://shop.example/cart" });
  });

  it("treats anything but consent === true as no consent", () => {
    const b = valid() as Record<string, unknown>;
    b.meta = { consent: "true" };
    const r = parseOrderRequest(b, CATALOG, now);
    expect(r.ok && r.value.meta.consent).toBe(false);
  });

  it.each([
    ["body", null],
    ["customer.name", { ...valid(), customer: { ...valid().customer, name: "A" } }],
    ["customer.phone", { ...valid(), customer: { ...valid().customer, phone: "call me" } }],
    ["customer.phone", { ...valid(), customer: { ...valid().customer, phone: "0601" } }],
    ["customer.email", { ...valid(), customer: { ...valid().customer, email: "not-an-email" } }],
    ["customer.zip", { ...valid(), customer: { ...valid().customer, zip: "21" } }],
    ["items", { ...valid(), items: [] }],
    ["items", { ...valid(), items: [{ slug: "price-hack", qty: 1 }] }],
    ["items", { ...valid(), items: [{ slug: "bladder-kit", qty: 1.5 }] }],
    ["items", { ...valid(), items: [{ slug: "bladder-kit", qty: 0 }] }],
    ["items", { ...valid(), items: [{ slug: "bladder-kit", qty: 60 }, { slug: "bladder-kit", qty: 60 }] }],
    ["items", { ...valid(), items: [{ slug: "toString", qty: 1 }] }],
  ])("rejects invalid %s", (field, body) => {
    const r = parseOrderRequest(body, CATALOG, now);
    expect(r).toMatchObject({ ok: false, field });
  });
});

describe("parseTouch", () => {
  it("drops stale, future or malformed touches", () => {
    expect(parseTouch({ at: now - 40 * 86_400_000 }, now)).toBeNull();
    expect(parseTouch({ at: now + 3_600_000 }, now)).toBeNull();
    expect(parseTouch({ at: "yesterday" }, now)).toBeNull();
    expect(parseTouch({ at: now, landing: "https://evil.example", referrer: "a b" }, now)).toMatchObject({
      landing: undefined,
      referrer: undefined,
    });
  });
});
