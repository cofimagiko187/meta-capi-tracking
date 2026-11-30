"use client";
// Cookie banner + Pixel. The Pixel script is injected only after "Accept", without its own
// history-based PageViews; PageView is sent here once per route, only on allow-listed paths.
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CONSENT_KEY, loadPixel, onConsent, setConsent, trackPageView } from "meta-capi-tracking/browser";

const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID ?? "";

export function ConsentBanner() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      setOpen(localStorage.getItem(CONSENT_KEY) === null);
    } catch {}
  }, []);

  useEffect(
    () =>
      onConsent(() => {
        if (loadPixel(PIXEL_ID)) trackPageView(pathname);
      }),
    [pathname],
  );

  if (!open) return null;
  const choose = (c: "yes" | "no") => {
    setConsent(c);
    setOpen(false);
  };
  return (
    <div role="region" aria-label="Cookies">
      <p>We use cookies to measure which ads bring visitors.</p>
      <button type="button" onClick={() => choose("yes")}>Accept</button>
      <button type="button" onClick={() => choose("no")}>Only necessary</button>
    </div>
  );
}
