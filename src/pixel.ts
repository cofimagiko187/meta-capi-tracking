// Browser side. The Pixel script is injected only after consent, so these helpers are no-ops without it.
import { pixelAllowed } from "./privacy";
import { purchaseEventId } from "./capi-ids";

export const CONSENT_KEY = "tracking-consent";

type Fbq = (...args: unknown[]) => void;
const fbq = () => (globalThis as unknown as { fbq?: Fbq }).fbq;

export function hasConsent() {
  try {
    return localStorage.getItem(CONSENT_KEY) === "yes";
  } catch {
    return false;
  }
}

export function track(event: string, params?: Record<string, unknown>, eventId?: string) {
  const f = fbq();
  if (!f || !pixelAllowed(location.pathname)) return false;
  if (eventId) f("track", event, params, { eventID: eventId });
  else f("track", event, params);
  return true;
}

/** Browser half of the deduplicated Purchase; the server sends the same event_id via CAPI. */
export function trackPurchase(orderId: string, params: Record<string, unknown>) {
  return track("Purchase", params, purchaseEventId(orderId));
}
