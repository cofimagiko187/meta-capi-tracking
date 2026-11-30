"use client";
// Mount once in the root layout. The landing touch is stored only after consent.
import { useEffect } from "react";
import { rememberTouch } from "meta-capi-tracking/browser";

export function AttributionTracker() {
  useEffect(() => rememberTouch(location.href, document.referrer), []);
  return null;
}
