// Rules that keep a health/wellness shop out of Meta's restricted "Core setup":
// no product or condition names in events, and no events on URLs that contain them.

/** Stable, neutral content ID (djb2 hash). Same slug -> same ID, but the name never reaches Meta. */
export function neutralId(slug: string) {
  let h = 5381;
  for (let i = 0; i < slug.length; i++) h = ((h << 5) + h + slug.charCodeAt(i)) >>> 0;
  return `n${h.toString(36)}`;
}

/** Pages where the Pixel may fire. Product detail URLs carry product names, so they are excluded. */
export const ALLOWED_PATHS = ["/", "/products", "/cart", "/order-received", "/about", "/contact"];
export const ALLOWED_PREFIXES = ["/story", "/offer/"];

export function pixelAllowed(pathname: string) {
  return ALLOWED_PATHS.includes(pathname) || ALLOWED_PREFIXES.some((p) => pathname.startsWith(p));
}

/** URL sent as event_source_url: origin + allowed path, never query parameters. */
export function safeSourceUrl(url: string | undefined, fallbackPath = "/cart") {
  try {
    const u = new URL(url ?? "");
    return pixelAllowed(u.pathname) ? u.origin + u.pathname : `${u.origin}${fallbackPath}`;
  } catch {
    return undefined;
  }
}
