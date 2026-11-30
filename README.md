# meta-capi-tracking

End-to-end order and ad measurement pipeline: Meta Pixel + Conversions API, first-party ad attribution, a Google Sheets order table as a lightweight customer store, and a Telegram bot that closes the loop with delivery status. Extracted from a real production setup: the online shop of a family herbal pharmacy in Serbia, with cash-on-delivery orders and paid traffic from Meta.

It answers four questions:

1. **Which ad, ad set and landing page brought each order?** First-party attribution is stored with the order, independent of Meta's reporting.
2. **Can Meta still optimise for purchases on a health site?** Meta restricts tracking on health and wellness sites. Here, no product or condition names reach Meta.
3. **What about buyers with ad blockers?** A server-side Purchase is sent with hashed customer data and deduplicated against the browser event.
4. **Which ads bring orders that are actually paid?** With cash on delivery, a submitted order is not revenue. The shop marks each parcel shipped, delivered or cancelled with one tap in Telegram, and that status lands on the same row as the ad.

## Architecture

```
Browser
 ├─ AttributionTracker   touchFromUrl() → localStorage   (last non-direct touch, 30-day window)
 ├─ Consent banner       Pixel script loads only after consent
 └─ Meta Pixel           PageView, ViewContent, AddToCart, InitiateCheckout, Purchase (event_id = purchase-<orderId>)
        │
        │ POST /api/order { customer, items, touch, meta: { consent, fbp, fbc, url } }
        ▼
Order route (server)          prices recalculated on the server; browser totals never trusted
 ├─ Order table (Sheets)      buildOrderRow(): products, amount, source, "campaign · ad set · ad · landing", phone
 │                            Apps Script: identity by phone → New / Returning customer
 ├─ Telegram group            orderMessage() + buttons [📦 Shipped] [✅ Delivered] [❌ Cancelled]
 └─ Meta Conversions API      buildPurchaseEvent(), only with consent, same event_id → deduplicated
        ▲
        │ button click
Telegram webhook (/api/telegram)
 └─ handleStatusUpdate()      verify secret + chat → set Status on the order row → edit the message
```

### Order lifecycle

| Step | Who | What happens | Where it is recorded |
|---|---|---|---|
| Ad click | visitor | UTM tags + landing page stored in the browser | localStorage |
| Order | visitor | Order sent with the stored touch | Sheet row: source + ad, status **New**; Telegram alert; Meta Purchase |
| Shipped | shop | Taps 📦 under the alert | Status **Shipped**, message shows who and when |
| Delivered / Cancelled | shop | Taps ✅ or ❌ when the courier reports back | Status **Delivered** or **Cancelled** |

**Delivery policy:** the order is accepted if at least one configured channel (sheet or Telegram) received it. If every configured channel fails, the customer sees an error with the shop's phone number instead of losing the order silently (`deliveryOutcome`).

### Metrics this enables

Because the ad and the final status sit on the same row, these come straight from the sheet. Spend per ad comes from an Ads Manager export:

| Metric | Sheet formula (columns G = Ad, I = Status, D = Amount) |
|---|---|
| Orders per ad | `=COUNTIFS(G:G, "*ad: friend-water-v1*")` |
| Pickup rate per ad | `=COUNTIFS(G:G,"*ad: friend-water-v1*", I:I,"Delivered") / COUNTIFS(G:G,"*ad: friend-water-v1*", I:I,"<>New")` |
| Paid revenue per ad | `=SUMIFS(D:D, G:G,"*ad: friend-water-v1*", I:I,"Delivered")` |
| Cost per paid order | ad spend ÷ delivered orders for that ad |
| Returning-customer share | `=COUNTIF(H:H,"Returning") / COUNTA(H2:H)` |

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
  attribution.ts     touchFromUrl, hasSignal, channelFor, adLabel
  privacy.ts         neutralId, pixelAllowed, safeSourceUrl
  capi.ts            buildPurchaseEvent, normalizePhone, sha256, clientIp, sendEvents
  capi-ids.ts        purchaseEventId (shared by browser and server)
  pixel.ts           consent-aware track() and trackPurchase() for the browser
  orders.ts          buildOrderRow, orderMessage, sendToSheet, notifyTelegram, deliveryOutcome
  telegram.ts        status buttons, callback parsing, message status line
  status-webhook.ts  handleStatusUpdate (secret + chat check, sheet update, message edit)
apps-script/
  OrdersSheet.gs     Google Sheets web app: append orders, detect returning customers, set status
test/                37 unit tests (Vitest); every network call is mocked
examples/nextjs/     /api/order and /api/telegram routes, attribution component
```

## Run

```bash
npm install
npm test          # 37 tests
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
- Status changes are not logged with a timestamp history, only the latest status is kept. Next step: an append-only status log for time-to-delivery analysis.
- Delivery status is not sent back to Meta. Next step: offline or CRM events for delivered orders, once volume allows.

---

Filip Jovanović · MIT License
