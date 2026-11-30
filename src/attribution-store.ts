// Browser storage for the attribution touch. Nothing is written without consent.
import { hasSignal, touchFromUrl, type Touch } from "./attribution.js";
import { hasConsent, onConsent } from "./consent.js";

export const ATTRIBUTION_KEY = "attribution-touch";

/**
 * Capture the landing touch. With consent it is stored at once; without consent it is kept
 * in memory and stored only if the visitor consents on this page. Direct visits (no signal)
 * never overwrite a stored touch. Returns an unsubscribe function.
 */
export function rememberTouch(href: string, referrer: string, now = Date.now()) {
  const touch = touchFromUrl(href, referrer, now);
  if (!hasSignal(touch)) return () => {};
  return onConsent(() => {
    try {
      localStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(touch));
    } catch {}
  });
}

export function readTouch(): Touch | null {
  if (!hasConsent()) return null;
  try {
    const raw = localStorage.getItem(ATTRIBUTION_KEY);
    return raw ? (JSON.parse(raw) as Touch) : null;
  } catch {
    return null;
  }
}
