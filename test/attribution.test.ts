import { describe, expect, it } from "vitest";
import { adLabel, channelFor, hasSignal, touchFromUrl, ATTRIBUTION_WINDOW_MS } from "../src/attribution.js";

const AD_URL =
  "https://shop.example/story/sleep?utm_source=fb&utm_medium=paid_social&utm_campaign=Sales-test&utm_term=Broad-45plus&utm_content=friend-water-v1&fbclid=abc";

describe("touchFromUrl", () => {
  it("captures campaign, ad set, ad and landing page", () => {
    const t = touchFromUrl(AD_URL, "https://l.facebook.com/", 1000);
    expect(t).toMatchObject({
      utmCampaign: "Sales-test",
      utmTerm: "Broad-45plus",
      utmContent: "friend-water-v1",
      landing: "/story/sleep",
      referrer: "l.facebook.com",
      fbclid: true,
      at: 1000,
    });
  });

  it("ignores internal referrers", () => {
    expect(touchFromUrl("https://shop.example/cart", "https://shop.example/").referrer).toBeUndefined();
  });

  it("treats a bare direct visit as no signal, so it never overwrites a stored ad touch", () => {
    expect(hasSignal(touchFromUrl("https://shop.example/", ""))).toBe(false);
    expect(hasSignal(touchFromUrl(AD_URL, ""))).toBe(true);
  });
});

describe("channelFor", () => {
  const now = 10_000_000_000;
  it("maps paid mediums and gclid to Paid ad", () => {
    expect(channelFor({ utmMedium: "paid_social", at: now }, now)).toBe("Paid ad");
    expect(channelFor({ gclid: true, at: now }, now)).toBe("Paid ad");
  });
  it("maps organic sources", () => {
    expect(channelFor({ referrer: "www.google.com", at: now }, now)).toBe("Google");
    expect(channelFor({ referrer: "l.instagram.com", at: now }, now)).toBe("Instagram (organic)");
  });
  it("expires after the attribution window", () => {
    expect(channelFor({ utmMedium: "paid_social", at: now - ATTRIBUTION_WINDOW_MS - 1 }, now)).toBe("Unknown");
  });
});

describe("adLabel", () => {
  it("builds a readable label for the order table", () => {
    expect(adLabel(touchFromUrl(AD_URL, ""))).toBe(
      "campaign: Sales-test · ad set: Broad-45plus · ad: friend-water-v1 · landing: /story/sleep",
    );
  });
  it("caps long values", () => {
    expect(adLabel({ utmContent: "x".repeat(500), at: 0 })).toBe(`ad: ${"x".repeat(80)}`);
  });
});
