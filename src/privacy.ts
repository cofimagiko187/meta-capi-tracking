// Path policy for the Pixel and for event_source_url: an explicit allow-list.
// A path is allowed only if it equals an entry in `exact` or fully matches one of `patterns`.
// Nothing is allowed by prefix, so "/story-about-x" or "/offer/k1/extra" never slip through.

export type PathPolicy = { exact: readonly string[]; patterns: readonly RegExp[] };

export const DEFAULT_POLICY: PathPolicy = {
  exact: ["/", "/products", "/cart", "/order-received", "/about", "/contact"],
  patterns: [/^\/offer\/k[0-9]{1,3}$/], // offer pages use neutral codes: /offer/k1, /offer/k2...
};

/** Stable, neutral content ID (djb2 hash). Same slug -> same ID; the slug itself is not sent. */
export function neutralId(slug: string) {
  let h = 5381;
  for (let i = 0; i < slug.length; i++) h = ((h << 5) + h + slug.charCodeAt(i)) >>> 0;
  return `n${h.toString(36)}`;
}

export function pixelAllowed(pathname: string, policy: PathPolicy = DEFAULT_POLICY) {
  if (typeof pathname !== "string" || !pathname.startsWith("/")) return false;
  const path = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  return policy.exact.includes(path) || policy.patterns.some((re) => re.test(path));
}

/** event_source_url: origin + allowed path, never query parameters or fragments. */
export function safeSourceUrl(url: string | undefined, fallbackPath = "/cart", policy: PathPolicy = DEFAULT_POLICY) {
  try {
    const u = new URL(url ?? "");
    return pixelAllowed(u.pathname, policy) ? u.origin + u.pathname : `${u.origin}${fallbackPath}`;
  } catch {
    return undefined;
  }
}
