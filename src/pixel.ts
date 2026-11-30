// Browser side of Meta Pixel. Every function checks consent first: without it the Pixel
// script is never injected and no event is sent.
import { purchaseEventId } from "./capi-ids.js";
import { hasConsent } from "./consent.js";
import { DEFAULT_POLICY, pixelAllowed, type PathPolicy } from "./privacy.js";

type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: Fbq;
  queue?: unknown[];
  loaded?: boolean;
  version?: string;
  push?: Fbq;
  disablePushState?: boolean;
};
const g = globalThis as unknown as { fbq?: Fbq; _fbq?: Fbq; location?: Location; document?: Document };

let policy: PathPolicy = DEFAULT_POLICY;
export function setPathPolicy(p: PathPolicy) {
  policy = p;
}

/**
 * Inject the Pixel base code. Returns false (and touches nothing) without consent.
 * - disablePushState: the Pixel must not send its own PageView on client-side navigation
 *   (that would bypass the path allow-list); send PageView with trackPageView() instead.
 * - autoConfig off: no automatic button-click or page-metadata events.
 */
export function loadPixel(pixelId: string) {
  if (!pixelId || !hasConsent() || !g.document) return false;
  if (g.fbq) return true;
  const fbq: Fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue!.push(args);
  } as Fbq;
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.queue = [];
  fbq.disablePushState = true;
  g.fbq = g._fbq = fbq;
  const s = g.document.createElement("script");
  s.async = true;
  s.src = "https://connect.facebook.net/en_US/fbevents.js";
  g.document.head.appendChild(s);
  fbq("set", "autoConfig", false, pixelId);
  fbq("init", pixelId);
  return true;
}

export function track(event: string, params?: Record<string, unknown>, eventId?: string) {
  const f = g.fbq;
  if (!f || !hasConsent() || !g.location || !pixelAllowed(g.location.pathname, policy)) return false;
  if (eventId) f("track", event, params, { eventID: eventId });
  else f("track", event, params);
  return true;
}

let lastPageView: string | null = null;

/**
 * PageView for the current route, at most once per pathname in a row (React strict mode and
 * re-renders do not duplicate it). Not sent on paths outside the allow-list.
 */
export function trackPageView(pathname: string) {
  if (pathname === lastPageView) return false;
  if (!g.location || g.location.pathname !== pathname) return false;
  const sent = track("PageView");
  if (sent) lastPageView = pathname;
  return sent;
}

/** Test helper: forget the last tracked route. */
export function resetPageViewState() {
  lastPageView = null;
}

/** Browser half of the deduplicated Purchase; the server sends the same event_id via CAPI. */
export function trackPurchase(orderId: string, params: Record<string, unknown>) {
  return track("Purchase", params, purchaseEventId(orderId));
}
