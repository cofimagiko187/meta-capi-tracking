import { describe, expect, it, vi } from "vitest";
import { buildPurchaseEvent, clientIp, normalizePhone, purchaseEventId, sendEvents, sha256 } from "../src/capi";

const order = {
  orderId: "N123",
  value: 5700,
  currency: "RSD",
  lines: [{ slug: "bladder-kit", qty: 1 }],
  customer: { name: "Ana Petrović Ilić", phone: "060 123 4567", email: "Ana@Example.com ", city: "Novi Sad", zip: "21000" },
  ctx: { ip: "1.2.3.4", userAgent: "UA", fbp: "fb.1.1.1", pageUrl: "https://shop.example/cart?x=1" },
  now: 1_700_000_000_000,
};

describe("normalizePhone", () => {
  it.each([
    ["060 123 4567", "381601234567"],
    ["+381 60 123 4567", "381601234567"],
    ["00381601234567", "381601234567"],
  ])("%s -> %s", (input, out) => expect(normalizePhone(input)).toBe(out));
});

describe("buildPurchaseEvent", () => {
  const e = buildPurchaseEvent(order);

  it("uses the same event_id as the browser Pixel (deduplication)", () => {
    expect(e.event_id).toBe(purchaseEventId("N123"));
    expect(e.event_name).toBe("Purchase");
  });

  it("never contains unhashed personal data or product names", () => {
    const json = JSON.stringify(e);
    for (const raw of ["Ana", "Petrović", "0601234567", "381601234567", "ana@example.com", "Novi", "21000", "bladder"]) {
      expect(json.toLowerCase()).not.toContain(raw.toLowerCase());
    }
  });

  it("hashes normalised values the way Meta expects", () => {
    expect(e.user_data.em).toEqual([sha256("ana@example.com")]);
    expect(e.user_data.ph).toEqual([sha256("381601234567")]);
    expect(e.user_data.external_id).toEqual(e.user_data.ph);
    expect(e.user_data.ln).toEqual([sha256("Petrović Ilić")]);
    expect(e.user_data.ct).toEqual([sha256("NoviSad")]);
  });

  it("sends a clean source URL and order totals", () => {
    expect(e.event_source_url).toBe("https://shop.example/cart");
    expect(e.custom_data).toMatchObject({ value: 5700, currency: "RSD", num_items: 1, order_id: "N123" });
    expect(e.event_time).toBe(1_700_000_000);
  });
});

describe("clientIp", () => {
  it("prefers the Netlify client header over x-forwarded-for", () => {
    const h = new Headers({ "x-nf-client-connection-ip": "9.9.9.9", "x-forwarded-for": "1.1.1.1, 2.2.2.2" });
    expect(clientIp(h)).toBe("9.9.9.9");
    expect(clientIp(new Headers({ "x-forwarded-for": "1.1.1.1, 2.2.2.2" }))).toBe("1.1.1.1");
  });
});

describe("sendEvents", () => {
  it("does nothing when not configured", async () => {
    const f = vi.fn();
    expect(await sendEvents([{}], {}, f as unknown as typeof fetch)).toBe("off");
    expect(f).not.toHaveBeenCalled();
  });

  it("adds test_event_code only when set", async () => {
    const f = vi.fn().mockResolvedValue({ ok: true });
    const env = { NEXT_PUBLIC_META_PIXEL_ID: "1", META_CAPI_TOKEN: "t" };
    await sendEvents([{}], env, f as unknown as typeof fetch);
    expect(JSON.parse(f.mock.calls[0][1].body).test_event_code).toBeUndefined();
    await sendEvents([{}], { ...env, META_TEST_EVENT_CODE: "TEST123" }, f as unknown as typeof fetch);
    expect(JSON.parse(f.mock.calls[1][1].body).test_event_code).toBe("TEST123");
  });
});
