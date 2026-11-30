"use client";
// Mount once in the root layout. Stores the last non-direct touch for 30 days.
import { useEffect } from "react";
import { hasSignal, touchFromUrl } from "meta-capi-tracking";

export const ATTRIBUTION_KEY = "attribution-touch";

export function AttributionTracker() {
  useEffect(() => {
    try {
      const touch = touchFromUrl(location.href, document.referrer);
      if (hasSignal(touch)) localStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(touch));
    } catch {}
  }, []);
  return null;
}
