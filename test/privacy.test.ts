import { describe, expect, it } from "vitest";
import { neutralId, pixelAllowed, safeSourceUrl } from "../src/privacy.js";

describe("neutralId", () => {
  it("is stable and does not contain the slug", () => {
    expect(neutralId("bladder-kit")).toBe(neutralId("bladder-kit"));
    expect(neutralId("bladder-kit")).not.toContain("bladder");
    expect(neutralId("bladder-kit")).not.toBe(neutralId("stomach-kit"));
  });
});

describe("pixelAllowed (strict allow-list)", () => {
  it.each(["/", "/cart", "/cart/", "/products", "/offer/k1", "/offer/k12"])("allows %s", (p) =>
    expect(pixelAllowed(p)).toBe(true),
  );
  it.each([
    "/products/bladder-kit",
    "/offer/bladder",
    "/offer/k1/extra",
    "/offer/k1234",
    "/cart-bladder",
    "/story",
    "/story/bladder",
    "/Cart",
    "cart",
    "",
  ])("blocks %s", (p) => expect(pixelAllowed(p)).toBe(false));

  it("accepts a custom policy", () => {
    const policy = { exact: ["/story/grandpa"], patterns: [] };
    expect(pixelAllowed("/story/grandpa", policy)).toBe(true);
    expect(pixelAllowed("/", policy)).toBe(false);
  });
});

describe("safeSourceUrl", () => {
  it("strips query parameters and fragments", () => {
    expect(safeSourceUrl("https://shop.example/cart?utm_content=x&name=bladder#top")).toBe("https://shop.example/cart");
  });
  it("replaces disallowed paths with the fallback", () => {
    expect(safeSourceUrl("https://shop.example/products/bladder-kit")).toBe("https://shop.example/cart");
  });
  it("returns undefined for invalid URLs", () => {
    expect(safeSourceUrl("not a url")).toBeUndefined();
  });
});
