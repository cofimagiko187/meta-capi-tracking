# meta-capi-tracking

Order and ad measurement for a small cash-on-delivery shop. It covers:

- Meta Pixel and the Conversions API (CAPI), with consent and deduplication;
- first-party ad attribution;
- a Google Sheets order table;
- a Telegram bot that records delivery status.

It is based on tracking code I wrote for a family-run herbal shop in Serbia.

- TypeScript, no runtime dependencies.
- Two entry points: `meta-capi-tracking` (server) and `meta-capi-tracking/browser` (no Node built-ins).
- 100 unit tests (Vitest).
- The examples are checked with a production build on Next.js 15.5.

## Data flow

```
Browser  (meta-capi-tracking/browser)
 ├─ rememberTouch()     landing UTM tags, landing path, referrer host, click-ID flags
 │                      → localStorage, only after consent
 ├─ consent             setConsent("yes" | "no"); nothing else is stored before "yes"
 ├─ loadPixel()         Pixel injected only after consent; disablePushState + autoConfig off before init
 ├─ trackPageView()     one PageView per route, only on allow-listed paths
 └─ submitOrder()       POST /api/order { customer, items, touch, meta }
                        then trackPurchase(orderId) with event_id "purchase-<orderId>"
        │
        ▼
Server  (meta-capi-tracking)
 /api/order
 ├─ parseOrderRequest() validate input; prices from the server catalog only
 ├─ sendToSheet()       order row → Apps Script web app (apps-script/OrdersSheet.gs)
 ├─ notifyTelegram()    alert with buttons [📦 Shipped] [✅ Delivered] [❌ Cancelled]
 └─ sendEvents()        CAPI Purchase, only if meta.consent === true, same event_id
 /api/telegram
 └─ handleStatusUpdate() secret + chat check → status written to the order row → message edited
```

## What each part does

### Consent (`consent.ts`, `pixel.ts`, `attribution-store.ts`)
- **Before consent**, the only thing written to storage is the visitor's choice itself.
- **`rememberTouch()`** keeps the landing touch in memory. It writes it to storage only if the visitor accepts on that page.
- **`loadPixel()` and `track()`** do nothing without consent.
- **`loadPixel()`** sets `fbq.disablePushState = true` and `fbq("set", "autoConfig", false, id)` before `init`, so the Pixel sends no automatic events: no PageView of its own on client-side navigation, which would bypass the path allow-list, and no automatic button-click events. Tests check this setup order.
- **`trackPageView(pathname)`** sends PageView through `track()`, at most once per route in a row, so effects that run twice (React strict mode) do not duplicate it. The Next.js example calls it on every `usePathname()` change.
- **`readTouch()`** returns `null` without consent.
- **Direct visits** never overwrite a stored ad touch.

### Path allow-list (`privacy.ts`)
- **Matching:** a path is allowed only if it exactly matches an entry in `exact`, or fully matches a pattern in `patterns`. There is no prefix matching.
- **Default policy:** `/`, `/products`, `/cart`, `/order-received`, `/about`, `/contact`, plus `/offer/k<1-3 digits>`.
- **`safeSourceUrl()`** sends Meta only the origin and an allowed path. Query strings and fragments are dropped, and any other path becomes `/cart`.
- **`neutralId(slug)`** turns a product slug into a stable hash, so Meta's `content_ids` never contain the slug.

### Conversions API (`capi.ts`, `phone.ts`)
- **`buildPurchaseEvent()`** hashes with SHA-256:
  - phone (`ph`), email (`em`), first and last name (`fn`, `ln`), city (`ct`), ZIP (`zp`) and country;
  - `external_id`, which is the hashed phone.

  It also sends the client IP, user agent, `fbp` and `fbc`. A test checks that no raw personal value appears in the event.
- **`normalizePhone()`** turns every format below into `381601234567`. The Apps Script uses the same algorithm, and a test runs both on the same cases.

  | Input | Output |
  |---|---|
  | `060 123 4567` | `381601234567` |
  | `+381 60 123 4567` | `381601234567` |
  | `00381 60 123 4567` | `381601234567` |
  | `+381 (0)60 123 4567` | `381601234567` |

- **`clientIp()`** uses Netlify's `x-nf-client-connection-ip` header when present, otherwise the first `x-forwarded-for` address.
- **`sendEvents()`:**
  - returns `"off"` without a pixel ID or token, so Meta is never called;
  - stops waiting after 8 s (`timeoutMs`);
  - logs HTTP status, Meta's error message and `fbtrace_id`, never the access token;
  - adds `test_event_code` only when `META_TEST_EVENT_CODE` is set.

### Order input validation (`validate.ts`)
`parseOrderRequest(body, catalog)` returns either `{ ok: true, value }` or `{ ok: false, field, error }`.

| Input | Rule |
|---|---|
| Name | required, 2–100 characters |
| Phone | required, digits and `+ ( ) / . -` only, 9–15 digits after normalisation |
| Email (optional) | must have a valid format |
| ZIP (optional) | 5 digits |
| Items | 1–20 lines, known slugs only, whole quantities 1–99; duplicates are merged and capped at 99 |
| Prices | taken from the catalog only; price fields sent by the browser are ignored |
| Attribution touch | optional; unknown fields are dropped, strings capped at 200 characters; a touch older than 31 days, dated in the future or malformed becomes `null` and never rejects the order |
| `meta.consent` | only the boolean `true` counts as consent |
| `fbp` / `fbc` | kept only if they match the `fb.<n>.<n>.<id>` format |

### Order pipeline (`orders.ts`, `telegram.ts`, `status-webhook.ts`, `apps-script/OrdersSheet.gs`)
- **`buildOrderRow()`** adds the attribution channel and an ad label to each order: `campaign: … · ad set: … · ad: … · landing: …`.
- **`deliveryOutcome()`** decides what happens after sending:
  - if at least one configured channel (sheet or Telegram) received the order, it is accepted;
  - if nothing is configured, the order is only logged;
  - if every configured channel failed, the route returns an error.
- **The Telegram webhook:**
  - requires `TELEGRAM_WEBHOOK_SECRET` and the configured chat ID;
  - accepts only the three status buttons;
  - writes the new status to the sheet and replaces the status line in the message.
- **The Apps Script:**
  - appends orders and marks a customer as returning when the normalised phone already exists;
  - sets the status of an order by its ID.

  The tests run it in a Node VM against an in-memory sheet stub.

### Metrics (`metrics.ts`)
`adMetrics(rows)` groups order rows by ad and returns:

| Field | Meaning |
|---|---|
| `orders` | number of orders |
| `delivered` | orders with status Delivered |
| `cancelled` | orders with status Cancelled |
| `open` | New or Shipped orders |
| `paidRevenue` | total of Delivered orders |
| `pickupRate` | `Delivered / (Delivered + Cancelled)`; open orders are excluded, and the value is `null` until one order is resolved |

`costPerPaidOrder(spend, metrics)` = spend ÷ delivered orders.

## About `test_event_code`

When `META_TEST_EVENT_CODE` is set, server events include `test_event_code` and appear in Events Manager → Test events. Meta's documentation ([Using the Conversions API](https://developers.facebook.com/docs/marketing-api/conversions-api/using-the-api/)) says:

> "Events sent with `test_event_code` are not dropped. They flow into Events Manager and are used for targeting and ads measurement purposes."

> "The `test_event_code` field should be used only for testing. You need to remove it when sending your production payload."

## Usage

```bash
npm install
npm test           # 100 tests
npm run typecheck
npm run build      # dist/ with .js + .d.ts
```

```ts
// server code (route handlers)
import { parseOrderRequest, buildPurchaseEvent, sendEvents } from "meta-capi-tracking";
// client components
import { rememberTouch, setConsent, loadPixel, trackPurchase } from "meta-capi-tracking/browser";
```

`examples/nextjs/` contains:
- the `/api/order` and `/api/telegram` routes;
- the `AttributionTracker` and `ConsentBanner` components (consent, Pixel loading, one PageView per route);
- `submitOrder()`.

**Verified:** the examples were copied into a Next.js 15.5 app with the packed package (`npm pack`), built with `next build`, and called with `next start`. Valid orders were accepted with server-side prices. Unknown products and invalid JSON returned 400. The Telegram route without the secret returned 401.

Environment variables are listed in `.env.example`.

## Not included

- **Funnel events other than Purchase** are sent from the browser only, not through CAPI.
- **Status history** is not kept: the order row holds only the latest status.
- **Delivery status** is not sent to Meta.
- **The Apps Script** was tested only in a local VM with a sheet stub, not in a deployed Google Apps Script project.

---

Filip Jovanović · MIT License
