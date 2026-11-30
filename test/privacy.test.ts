import { describe, expect, it } from "vitest";
import { neutralId, pixelAllowed, safeSourceUrl } from "../src/privacy";

describe("neutralId", () => {
  it("is stable and does not leak the product name", () => {
    expect(neutralId("bladder-kit")).toBe(neutralId("bladder-kit"));
    expect(neutralId("bladder-kit")).not.toContain("bladder");
    expect(neutralId("bladder-kit")).not.toBe(neutralId("stomach-kit"));
  });
});

describe("pixelAllowed", () => {
  it("allows neutral pages and blocks product detail URLs", () => {
    expect(pixelAllowed("/")).toBe(true);
    expect(pixelAllowed("/offer/k1")).toBe(true);
    expect(pixelAllowed("/story/sleep")).toBe(true);
    expect(pixelAllowed("/products/bladder-kit")).toBe(false);
  });
});

describe("safeSourceUrl", () => {
  it("strips query parameters", () => {
    expect(safeSourceUrl("https://shop.example/cart?utm_content=x&name=bladder")).toBe("https://shop.example/cart");
  });
  it("replaces disallowed paths with the cart", () => {
    expect(safeSourceUrl("https://shop.example/products/bladder-kit")).toBe("https://shop.example/cart");
  });
});
