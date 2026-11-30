import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ATTRIBUTION_KEY, readTouch, rememberTouch } from "../src/attribution-store.js";
import { CONSENT_KEY, hasConsent, setConsent } from "../src/consent.js";
import { loadPixel, resetPageViewState, track, trackPageView, trackPurchase } from "../src/pixel.js";

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: vi.fn((k: string, v: string) => void m.set(k, String(v))),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    },
  };
}

const AD_URL = "https://shop.example/offer/k1?utm_medium=paid_social&utm_content=friend-water-v1";
let storage: ReturnType<typeof memoryStorage>;
let appended: { src?: string }[];
const subs: (() => void)[] = [];
const remember = (href: string) => void subs.push(rememberTouch(href, ""));

beforeEach(() => {
  storage = memoryStorage();
  appended = [];
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("location", { pathname: "/cart" });
  vi.stubGlobal("document", {
    createElement: () => ({}),
    head: { appendChild: (el: { src?: string }) => appended.push(el) },
  });
});
afterEach(() => {
  subs.splice(0).forEach((off) => off());
  resetPageViewState();
  vi.unstubAllGlobals();
  delete (globalThis as { fbq?: unknown }).fbq;
  delete (globalThis as { _fbq?: unknown })._fbq;
});

const writes = () => storage.setItem.mock.calls.map((c) => c[0]);

describe("consent gate: attribution storage", () => {
  it("writes nothing before consent", () => {
    remember(AD_URL);
    expect(writes()).toEqual([]);
    expect(readTouch()).toBeNull();
  });

  it("stores the landing touch once the visitor consents on the same page", () => {
    remember(AD_URL);
    setConsent("yes");
    expect(writes()).toEqual([CONSENT_KEY, ATTRIBUTION_KEY]);
    expect(readTouch()).toMatchObject({ utmContent: "friend-water-v1", landing: "/offer/k1" });
  });

  it("does not store anything when the visitor declines", () => {
    remember(AD_URL);
    setConsent("no");
    expect(writes()).toEqual([CONSENT_KEY]);
    expect(hasConsent()).toBe(false);
  });

  it("does not let a direct visit overwrite a stored ad touch", () => {
    setConsent("yes");
    remember(AD_URL);
    remember("https://shop.example/");
    expect(readTouch()?.utmContent).toBe("friend-water-v1");
  });
});

describe("consent gate: Pixel", () => {
  it("does not inject the script or send events without consent", () => {
    expect(loadPixel("123")).toBe(false);
    expect(appended).toHaveLength(0);
    (globalThis as { fbq?: unknown }).fbq = vi.fn();
    expect(track("PageView")).toBe(false);
    expect((globalThis as unknown as { fbq: ReturnType<typeof vi.fn> }).fbq).not.toHaveBeenCalled();
  });

  it("injects the script with history tracking and autoConfig off, before init", () => {
    setConsent("yes");
    expect(loadPixel("123")).toBe(true);
    expect(appended[0].src).toBe("https://connect.facebook.net/en_US/fbevents.js");
    const fbq = (globalThis as unknown as { fbq: { queue: unknown[][]; disablePushState?: boolean } }).fbq;
    expect(fbq.disablePushState).toBe(true);
    expect(fbq.queue).toEqual([
      ["set", "autoConfig", false, "123"],
      ["init", "123"],
    ]);
    expect(fbq.queue.some((c) => c[1] === "PageView")).toBe(false); // no automatic PageView
  });

  it("sends Purchase with the shared event_id only on allowed paths", () => {
    setConsent("yes");
    const fbq = vi.fn();
    (globalThis as { fbq?: unknown }).fbq = fbq;
    expect(trackPurchase("N1", { value: 1 })).toBe(true);
    expect(fbq).toHaveBeenCalledWith("track", "Purchase", { value: 1 }, { eventID: "purchase-N1" });
    vi.stubGlobal("location", { pathname: "/products/bladder-kit" });
    expect(track("ViewContent")).toBe(false);
    expect(fbq).toHaveBeenCalledTimes(1);
  });
});

describe("trackPageView", () => {
  const fbq = vi.fn();
  beforeEach(() => {
    fbq.mockClear();
    (globalThis as { fbq?: unknown }).fbq = fbq;
    setConsent("yes");
  });
  const go = (pathname: string) => {
    vi.stubGlobal("location", { pathname });
    return trackPageView(pathname);
  };

  it("sends exactly one PageView per route, also when the effect runs twice", () => {
    expect(go("/cart")).toBe(true);
    expect(go("/cart")).toBe(false);
    expect(go("/offer/k1")).toBe(true);
    expect(fbq.mock.calls).toEqual([
      ["track", "PageView", undefined],
      ["track", "PageView", undefined],
    ]);
  });

  it("sends nothing on paths outside the allow-list", () => {
    expect(go("/products/bladder-kit")).toBe(false);
    expect(fbq).not.toHaveBeenCalled();
  });

  it("sends nothing without consent", () => {
    setConsent("no");
    expect(go("/cart")).toBe(false);
    expect(fbq).not.toHaveBeenCalled();
  });
});
