# meta-capi-tracking

Privacy-aware Meta Pixel + Conversions API tracking with first-party ad attribution. Extracted from a real production setup: the online shop of a family herbal pharmacy in Serbia, with cash-on-delivery orders and paid traffic from Meta.

It answers three questions:

1. **Which ad, ad set and landing page brought each order?** First-party attribution is stored with the order, independent of Meta's reporting.
2. **Can Meta still optimise for purchases on a health site?** Meta restricts tracking on health and wellness sites. Here, no product or condition names reach Meta.
3. **What about buyers with ad blockers?** A server-side Purchase is sent with hashed customer data and deduplicated against the browser event.

## Architecture

```
Browser
 ├─ AttributionTracker   touchFromUrl() → localStorage   (last non-direct touch, 30-day window)
 ├─ Consent banner       Pixel script loads only after consent
 └─ Meta Pixel           PageView, ViewContent, AddToCart, InitiateCheckout, Purchase (event_id = purchase-<orderId>)
        │
        │ POST /api/order { customer, items, touch, meta: { consent, fbp, fbc, url } }
        ▼
Server route
 ├─ Recalculate prices on the server (never trust browser totals)
 ├─ Save the order row: channel + "campaign · ad set · ad · landing page"
 └─ If consent: buildPurchaseEvent() → Conversions API (same event_id → deduplicated)
```

## Event schema

| Event | Pixel | CAPI | Parameters | event_id |
|---|:-:|:-:|---|---|
| PageView | ✓ | | none | none |
| ViewContent | ✓ | | `content_ids`, `content_type`, `value`, `currency` | none |
| AddToCart | ✓ | | same, × quantity | none |
| InitiateCheckout | ✓ | | `value`, `currency`, `content_ids` | none |
| **Purchase** | ✓ | ✓ | server total, `content_ids`, `num_items`, `order_id` | `purchase-<orderId>` on both sides |

## Design decisions

**Neutral content IDs.** `neutralId("bladder-kit")` returns a stable hash such as `n1x9k2p`. Meta can build catalog-level audiences, but it never sees a product or condition name. On a health site those names trigger the restricted "Core setup".

**URL allow-list.** The Pixel fires only on pages whose path carries no health terms (`pixelAllowed`). `event_source_url` is sent without query parameters (`safeSourceUrl`).

**Hashed matching keys.** CAPI sends SHA-256 hashes of phone (normalised to E.164), email, first and last name, city, ZIP and country. It also sends `external_id` (the hashed phone), client IP, user agent, `fbp` and `fbc`. These improve Event Match Quality without exposing raw personal data. A test asserts that no raw value appears in the payload.

**Correct client IP behind a CDN.** On Netlify, `x-forwarded-for` can hold a proxy address, so `clientIp()` prefers `x-nf-client-connection-ip`.

**First-party attribution for cash on delivery.** With cash on delivery, the real conversion is a *paid* parcel, not a submitted form. Every order row stores the ad that brought the customer, and the shop later sets the delivery status on the same row. Together they give the true cost per paid order and the pickup rate per ad. Meta's reporting cannot show either. Ads use this URL parameter template:

```
utm_source={{site_source_name}}&utm_medium=paid_social&utm_campaign={{campaign.name}}&utm_term={{adset.name}}&utm_content={{ad.name}}
```

**Safe local development.** `sendEvents()` returns `"off"` when the token or pixel ID is missing, so local and test runs never send data to Meta. `META_TEST_EVENT_CODE` adds `test_event_code` for Events Manager → Test events. Remove it after testing: while it is set, real events land in Test events and do not count for optimisation.

## Project layout

```
src/
  attribution.ts   touchFromUrl, hasSignal, channelFor, adLabel
  privacy.ts       neutralId, pixelAllowed, safeSourceUrl
  capi.ts          buildPurchaseEvent, normalizePhone, sha256, clientIp, sendEvents
  capi-ids.ts      purchaseEventId (shared by browser and server)
  pixel.ts         consent-aware track() and trackPurchase() for the browser
test/              22 unit tests (Vitest)
examples/nextjs/   order route and attribution component for a Next.js App Router project
```

## Run

```bash
npm install
npm test          # 22 tests
npm run typecheck
```

## QA checklist used in production

1. Run an isolated local copy with every outbound integration disabled through empty env variables. Post a test order with a UTM touch and check the stored row.
2. In Events Manager → Test events: set `META_TEST_EVENT_CODE`, place one order, and confirm a single Purchase from both Browser and Server. Then remove the variable.
3. Check Event Match Quality after the first real orders.
4. Delete test rows from the order table.

## Known gaps / next steps

- Visitors who decline cookies are invisible in the funnel. Next step: cookieless, aggregate analytics for funnel counts.
- Funnel events before Purchase are browser-only. Next step: CAPI for InitiateCheckout with a shared event_id, for consented visitors only.
- Delivery status is not sent back to Meta. Next step: offline or CRM events for delivered orders, once volume allows.

---

Filip Jovanović · MIT License
