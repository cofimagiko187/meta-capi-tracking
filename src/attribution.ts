// First-party attribution: remember where a visitor came from, send it with the order,
// and turn it into a readable channel + ad label for the order table.

export type Touch = {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmTerm?: string; // ad set   (Meta URL parameter {{adset.name}})
  utmContent?: string; // ad    (Meta URL parameter {{ad.name}})
  landing?: string; // first page of the visit, e.g. "/story/sleep"
  referrer?: string; // hostname only, e.g. "l.instagram.com"
  fbclid?: boolean;
  gclid?: boolean;
  at: number; // visit time, ms since epoch
};

export const ATTRIBUTION_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export const CHANNELS = ["Paid ad", "Instagram (organic)", "Google", "Unknown"] as const;
export type Channel = (typeof CHANNELS)[number];

const PAID_MEDIUMS = ["paid", "cpc", "ppc", "ads", "paid_social", "paidsocial", "cpm"];

/** Build a touch from the landing URL and document.referrer. Pure, so it is testable without a browser. */
export function touchFromUrl(href: string, referrer: string, now = Date.now()): Touch {
  const url = new URL(href);
  const q = url.searchParams;
  let ref: string | undefined;
  if (referrer) {
    try {
      const host = new URL(referrer).hostname;
      if (host && host !== url.hostname) ref = host;
    } catch {}
  }
  return {
    utmSource: q.get("utm_source") ?? undefined,
    utmMedium: q.get("utm_medium") ?? undefined,
    utmCampaign: q.get("utm_campaign") ?? undefined,
    utmTerm: q.get("utm_term") ?? undefined,
    utmContent: q.get("utm_content") ?? undefined,
    fbclid: q.has("fbclid") || undefined,
    gclid: q.has("gclid") || undefined,
    referrer: ref,
    landing: url.pathname,
    at: now,
  };
}

/**
 * A touch "carries a signal" if it has campaign tags or an external referrer.
 * Direct visits do not overwrite a stored touch (last non-direct touch model).
 */
export function hasSignal(t: Touch) {
  return Boolean(t.utmSource || t.utmMedium || t.gclid || t.fbclid || t.referrer);
}

export function channelFor(t: Touch | null | undefined, now = Date.now()): Channel {
  if (!t || now - t.at > ATTRIBUTION_WINDOW_MS) return "Unknown";
  const medium = t.utmMedium?.toLowerCase() ?? "";
  const source = t.utmSource?.toLowerCase() ?? "";
  const ref = t.referrer?.toLowerCase() ?? "";
  if (PAID_MEDIUMS.includes(medium) || t.gclid) return "Paid ad";
  if (source.includes("google") || /(^|\.)google\./.test(ref)) return "Google";
  if (source.includes("instagram") || source === "ig" || ref.includes("instagram.com")) return "Instagram (organic)";
  return "Unknown";
}

/** "campaign: X · ad set: Y · ad: Z · landing: /path", values capped at 80 chars. */
export function adLabel(t: Touch | null | undefined) {
  if (!t) return "";
  const cut = (v?: string) => (v ? String(v).slice(0, 80) : "");
  return [
    t.utmCampaign && `campaign: ${cut(t.utmCampaign)}`,
    t.utmTerm && `ad set: ${cut(t.utmTerm)}`,
    t.utmContent && `ad: ${cut(t.utmContent)}`,
    t.landing && `landing: ${cut(t.landing)}`,
  ]
    .filter(Boolean)
    .join(" · ");
}
