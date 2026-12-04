# Angadi — Technical and Security Overview

_Written 2026-12-03 from the code in this repository (branch `main`, last commit `2184ad1`, plus the uncommitted checkout/account frontend in the working tree)._

**Who this is for.** Shop owners who want to know how their shop, customers and money are protected, and new developers who need to find their way around the code. Each section starts with a plain-English summary; the technical detail follows. Every claim cites the file where it can be checked.

**Related documents.** [`PROJECT_GUIDE.md`](../PROJECT_GUIDE.md) is the main project guide. Parts of it are now out of date: §10 still lists checkout as "planned", and its render-mode note says account/checkout render client-side. This document describes the code as it is now.

---

## Status labels used in this document

| Label | Meaning |
|---|---|
| **Implemented** | Committed to `main`. Where noted, it is also live on the hosted Supabase project / Vercel demo. |
| **Built, not yet deployed** | Committed locally (commits `1549df9`, `34f3c2b`, `2184ad1`), but the migration `supabase/migrations/20261204000100_checkout.sql` and the checkout Edge Functions are **not yet pushed to the hosted Supabase project**. |
| **In progress** | Uncommitted frontend work: `src/app/features/checkout/`, `src/app/features/account/`, `src/app/core/stores/checkout.store.ts`, `src/app/core/data/checkout.service.ts`, `src/app/core/data/address.service.ts`, `src/app/core/payments/`, plus edits to `app.routes.ts`, `app.routes.server.ts`, `core/auth/guards.ts`, `core/data/mappers.ts`, `core/data/order.service.ts`, `core/models/commerce.ts`, a few layout files and the `storefront` i18n files. This code may still change. |
| **Planned** | Not built yet: the admin panel UI (dashboard, orders, product CRUD with photo upload, categories, banners, coupons, shop settings), the GST invoice, refunds, and the mobile app. |

---

## Contents

1. [Technology stack](#1-technology-stack)
2. [Architecture](#2-architecture)
3. [Security: payments](#3-security-payments)
4. [Security: passwords, sessions, OTP and auth](#4-security-passwords-sessions-otp-and-auth)
5. [Security: keys and secrets](#5-security-keys-and-secrets)
6. [Data protection](#6-data-protection)
7. [Business logic flows](#7-business-logic-flows)
8. [Offers and coupons](#8-offers-and-coupons)
9. [CRUD operations matrix](#9-crud-operations-matrix)
10. [Testing and verification](#10-testing-and-verification)
11. [Deployment and setup checklist](#11-deployment-and-setup-checklist)
12. [Known gaps and planned work](#12-known-gaps-and-planned-work)

---

## 1. Technology stack

**In plain English:** the shop website is built with Angular, a web framework from Google. Pages are prepared on the server first, so they load fast and search engines can read them. Supabase stores the data and handles customer logins; it is a hosted PostgreSQL database with built-in security rules. Small server programs called "Edge Functions" handle the money: placing orders, checking Razorpay payments and sending order messages. The demo website runs on Vercel.

Versions are the ranges declared in [`package.json`](../package.json). The installed version is the newest release that matches each range.

### Frontend and server-side rendering

| Technology | Version | Used for | Where |
|---|---|---|---|
| Angular (`@angular/core`, `common`, `router`, `forms`, `platform-browser`, `compiler`) | ^22.3.0 | The whole storefront: standalone components, signals, lazy routes. | `src/app/**` |
| `@angular/ssr` + `@angular/platform-server` | ^22.3.0 | Server-side rendering per request; hydration with event replay. | `src/server.ts`, `src/app/app.config.ts` (`provideClientHydration(withEventReplay())`) |
| Express | ^5.1.0 | The Node HTTP server around Angular SSR (shop resolution, security headers, static files). | `src/server.ts` |
| `@angular/build` / `@angular/cli` / `@angular/compiler-cli` | ^22.3.0 | Build (`@angular/build:application`), dev server, unit-test runner (`@angular/build:unit-test`). | `angular.json` |
| TypeScript | ~6.0.2 | Language for app, server, functions and tests. | `tsconfig*.json` |
| RxJS | ~7.8.0 | Angular dependency (the app mostly uses signals). | — |
| tslib | ^2.3.0 | TypeScript runtime helpers. | — |
| zod | ^4.6.7 | Strict validation of each shop's config, **on the server only** (it is not shipped to the browser). | `src/app/core/config/shop-config.schema.ts` |
| Node.js | `>=22.12` (`engines`) | Runtime for SSR and tooling. | `package.json` |

### Styling, animation, icons, i18n

| Technology | Version | Used for | Where |
|---|---|---|---|
| Tailwind CSS | ^4.3.5 | Utility CSS, themed per shop through CSS custom properties (`@theme inline`). | `src/styles.css` |
| `@tailwindcss/postcss` + PostCSS | ^4.3.5 / ^8.5.34 | Tailwind v4 PostCSS plugin. | `.postcssrc.json` |
| GSAP | ^3.15.1 | Subtle motion (reveal on scroll, skin animations), lazy-loaded and switched off for `prefers-reduced-motion`. | `src/app/shared/motion/`, layout skins |
| `@lucide/angular` | ^1.87.0 | All icons (per component; not in the initial bundle). | components |
| `@ngx-translate/core` | ^18.1.0 | UI text in English, Tamil and Malayalam; bundled JSON per namespace. | `src/i18n/{en,ta,ml}/*.json`, `src/app/core/i18n/` |
| Prettier | ^3.8.1 | Code formatting. | — |

### Backend, database, Edge Functions

| Technology | Version | Used for | Where |
|---|---|---|---|
| Supabase (hosted) | — | Postgres database, Auth, Storage, REST (PostgREST), Edge Functions. | `supabase/` |
| PostgreSQL | 17 (`db.major_version` in `supabase/config.jsonc`) | Tables, Row Level Security (RLS), SQL functions (RPCs). Uses the `pg_trgm` extension for product search. | `supabase/migrations/*.sql` |
| `@supabase/supabase-js` | ^2.120.0 (browser/SSR); `npm:@supabase/supabase-js@2` (Deno) | Data access from the app (anon key) and from Edge Functions (service role). Loaded on demand in the browser. | `src/app/core/supabase/supabase.service.ts`, `supabase/functions/_shared/db.ts` |
| Supabase Edge Functions (Deno 2) | `edge_runtime.deno_version: 2` | `whatsapp-otp-request`, `auth-send-sms-hook`, `create-order`, `verify-payment`, `razorpay-webhook`, `order-lookup`, `admin-order-status`. | `supabase/functions/*/index.ts` |
| `standardwebhooks` | `npm:standardwebhooks@1.0.0` | Verifies the signature on Supabase Auth's "Send SMS" hook calls. | `supabase/functions/auth-send-sms-hook/index.ts` |
| Web Crypto (built in) | — | HMAC-SHA256 for Razorpay signatures, SHA-256 for guest tokens, random tokens. No Razorpay SDK. | `supabase/functions/_shared/razorpay.ts` |

### Payments and notifications

| Service | Used for | Where |
|---|---|---|
| Razorpay (test mode in all sample shops) | Online payment: server creates the Razorpay order (`POST /v1/orders`); the browser opens Razorpay Checkout (`checkout.razorpay.com/v1/checkout.js`, loaded only when paying); signature check and webhook on the server. | `_shared/razorpay.ts`, `src/app/core/payments/razorpay-checkout.ts` (In progress) |
| Cash on Delivery | Per-shop switch with an optional order-value cap. | `shop-config.schema.ts` (`payments.cod`), `_shared/checkout.ts` |
| Resend (REST API) | Order emails (customer and owner). | `_shared/notify.ts` (`sendResendEmail`) |
| Meta WhatsApp Cloud API (Graph API, default `v23.0`) | OTP codes (authentication template) and order messages (utility templates). | `_shared/whatsapp.ts` |

### Testing

| Tool | Version | Used for | Where |
|---|---|---|---|
| Vitest | ^5.0.0 | Angular unit tests (through `@angular/build:unit-test`) and Node-side tests (`vitest.node.config.mjs`). | `src/**/*.spec.ts`, `supabase/tests/*.test.ts`, `supabase/functions/_shared/*.test.ts` |
| jsdom | ^31.0.0 | DOM for Angular unit tests. | — |
| `@electric-sql/pglite` | ^0.6.1 | Real Postgres (WASM, in-process, no Docker) running the shipped migrations and seed, to test RLS and SQL functions. | `supabase/tests/harness.ts` |
| `scripts/check-i18n.mjs` | — | Fails the build if en/ta/ml keys, placeholders or files differ. | runs in `npm run build` |

### Hosting

| Piece | Detail | Where |
|---|---|---|
| Vercel (demo) | Static files from `dist/angadi/browser`; every other request goes to the serverless function `api/ssr.mjs`, which runs the Express/Angular SSR handler. Region `hnd1` (Tokyo), next to the Supabase project. 1024 MB memory, 15 s max duration. | `vercel.json`, `api/ssr.mjs` |
| Any Node host | `npm run serve:ssr` runs `dist/angadi/server/server.mjs` (honours `PORT`). | `src/server.ts`, `package.json` |
| Supabase | Hosted project (region Tokyo, per `PROJECT_GUIDE.md` §17). | — |

---

## 2. Architecture

**In plain English:** one copy of the code runs many shops. When a visitor opens a page, the server works out which shop the web address belongs to. It then loads that shop's settings (name, colours, fonts, language, payment options, delivery rules) and builds the page in that shop's style. Each shop also picks one of six page designs (layouts A–F). Products, orders and customers live in one database. Every row there is tagged with its shop, and database rules stop one shop from seeing another's data.

### 2.1 Multi-shop model — Implemented

- **Tenancy modes** (`src/app/core/config/shop-resolver.ts`, `src/server.ts`):
  - `separate`: one shop per deployment (`ANGADI_SHOP_ID`).
  - `shared`: many shops per deployment. The shop is resolved from the request host in this order: `ANGADI_DOMAIN_MAP`, then the `shop_domains` table (database config mode only, cached 60 s), then a subdomain of `ANGADI_BASE_DOMAIN`, then the `?shop=` override (only when `ANGADI_ALLOW_SHOP_OVERRIDE=true`, remembered in an httpOnly `angadi_shop` cookie), then `ANGADI_DEFAULT_SHOP_ID`. If none match, the page is a 404 "Shop not found".
- **Host-header protection:** Angular SSR answers only for hosts listed in `ANGADI_ALLOWED_HOSTS`. Other hosts get HTTP 400 (`src/server.ts`, `AngularNodeAppEngine({ allowedHosts })`).
- **Shop config** (`src/app/core/config/shop-config.schema.ts`): one strict zod object per shop. It holds name, tagline, branding, theme colours/fonts/radius, i18n, contact, social links, `payments.razorpay.{keyId,mode}`, `payments.cod.{enabled,maxOrderValue}`, `shipping` (options with fee, free-above-threshold, ETA and optional `slots`; serviceable pincodes), `layout.preset`, `features`, `auth.methods`, `auth.guestCheckout`, `storefront`, and `seo`. Unknown keys are rejected, so a secret cannot be added by mistake.
- **Config source** (`ANGADI_CONFIG_SOURCE`): `file` reads `src/shops/*.json`; `database` reads the `shops.config` row over Supabase REST with the anon key, validates it with zod and caches it for 60 s (`src/app/core/config/supabase-rest.ts`).
- **Sample shops** (`src/shops/*.json`): `kaveri-silks` (B), `thottam-fresh` (C), and six demo brands, one per preset: `meridian-mart` (A), `maison-noir` (B), `greenbasket` (C), `brewhaus` (D), `cratecraft` (E), `quickbite` (F). In all eight, the Razorpay `keyId` is empty (online payment off) and COD is on with a ₹10,000 cap (`maxOrderValue: 1000000` paise). Only GreenBasket has a delivery option with time slots (`"id": "slot"`).
- **Layouts A–F** (`src/app/layouts/layout-registry.ts`): each `layout.preset` maps to a lazily loaded "skin" (header, footer, home, list, detail, card). A shop downloads only its own skin. Skins only read signals from headless stores in `src/app/core/stores/`; they never fetch data themselves.

| Preset | Layout | Shops |
|---|---|---|
| `classic-retail` | A | Meridian Mart |
| `modern-editorial` | B | Maison Noir, Kaveri Silks |
| `compact-catalog` | C | GreenBasket, Thottam Fresh |
| `single-product-d2c` | D | Brewhaus |
| `subscription-service` | E | CrateCraft |
| `hyperlocal-quick-commerce` | F | QuickBite |

### 2.2 SSR and hydration

- **Implemented:** `src/server.ts` builds a **public** `RuntimeConfig` per request (`shopSlug`, `tenancyMode`, `configSource`, `supabaseUrl`, `supabaseAnonKey`, `demoSwitcher`) and passes it to Angular. `ShopConfigService` loads and validates the config on the server and hands it to the browser through `TransferState`. `ThemeService` writes the shop's colours, fonts, favicon, title and `<html lang>` during SSR, so the first paint is already branded. `SsrDataCache` stores data loaded on the server in `TransferState`, so hydration does not fetch it again.
- **In progress:** `src/app/app.routes.server.ts` now renders **every** route on the server (`RenderMode.Server`), including account and checkout. The server renders a shell and skeleton; the guards let it through on the server and run again in the browser, where the session lives. (The committed version and `PROJECT_GUIDE.md` §10 say these routes render client-side. That changed because client-only routes get no per-request `RuntimeConfig` and showed "Shop not found".)
- **Security headers** on every response (`src/server.ts`): `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`. `X-Powered-By` is disabled. **There is no Content-Security-Policy yet** (the code comment defers it to Batch 5).

### 2.3 Data flow

- **Reads (catalog, own orders, addresses, cart):** the browser and the SSR server use the anon key plus, in the browser, the user's session. RLS decides which rows come back (`supabase/migrations/20261203000300_rls.sql`).
- **Writes that involve money or stock** (orders, payments, coupon use, stock): **only** Edge Functions using the service role, through SQL functions (`place_order`, `mark_order_paid`, …). The browser sends ids and quantities, never prices.
- **Shared code:** `supabase/functions/_shared/pricing.ts`, `phone.ts` and `checkout-rules.ts` are dependency-free and are imported by both Angular and the Edge Functions. The cart preview and the server therefore use the same arithmetic, but **only the server's numbers count**.

### 2.4 Diagram

```
                        ┌───────────────────────────── Browser ─────────────────────────────┐
                        │ Angular app (hydrated)                                            │
                        │  stores (Catalog/Cart/Checkout/Wishlist) ← skins A–F read signals │
                        │  supabase-js (anon key + user session, per-shop storage key)      │
                        │  Razorpay Checkout script (loaded only when paying online)        │
                        └───────┬───────────────────────┬──────────────────────┬────────────┘
                     HTML+state │                REST/RPC│ (RLS)        Edge Fn │ calls
                                │                       │                      │
┌───────────────────────────────▼──────────┐            │                      │
│ Vercel  api/ssr.mjs → Express (server.ts)│            │                      │
│  allowedHosts → resolveShop → RuntimeCfg │            │                      │
│  Angular SSR: ShopConfig (zod) → Theme   │            │                      │
│  → render + TransferState                │───REST────►│                      │
└──────────────────────────────────────────┘ (anon key) │                      │
                                                        ▼                      ▼
                       ┌─────────────────────────────── Supabase ────────────────────────────────┐
                       │ Auth (email+password, phone OTP → Send-SMS hook)                        │
                       │ PostgREST ── Postgres 17: tables + RLS + SECURITY DEFINER functions     │
                       │ Edge Functions (Deno, service role):                                    │
                       │   whatsapp-otp-request, auth-send-sms-hook          [Implemented, live] │
                       │   create-order, verify-payment, razorpay-webhook,                       │
                       │   order-lookup, admin-order-status        [Built, not yet deployed]     │
                       └───────┬──────────────────────┬────────────────────────┬─────────────────┘
                               │                      │                        │
                        Razorpay API           Meta WhatsApp Cloud API      Resend API
                     (orders, webhooks)        (OTP + order templates)      (order emails)
```

---

## 3. Security: payments

**In plain English:** a shopper cannot change what they pay. The browser sends only *which* products and *how many*. The server looks up every price, discount and delivery fee in the database and works out the total itself. Razorpay is told to charge exactly that amount. After payment, the server checks Razorpay's cryptographic signature before it marks the order paid, and the database checks again that the amount matches the order. Stock is reserved inside one database transaction, so two shoppers cannot both buy the last item. Unpaid online orders are cancelled after 30 minutes, and their stock goes back on sale.

**Status of everything in this section: Built, not yet deployed** (backend in `supabase/functions/_shared/checkout.ts`, `razorpay.ts`, `db.ts` and `supabase/migrations/20261204000100_checkout.sql`). The browser side (`checkout.store.ts`, `checkout.service.ts`, `razorpay-checkout.ts`) is **In progress**.

### 3.1 Server-side price recomputation

- `parseCreateOrderInput` (`_shared/checkout.ts`) accepts only: shop slug, `items[{variantId (UUID), quantity (1–99)}]` (max 50 lines; duplicate lines are merged and capped at 99), coupon code, shipping option id, address fields, email, notes, slot id, payment method, language, `saveAddress`, `expectedTotal`, `preview`. Any price field the browser sends is ignored. The test "ignores any price the browser might send" in `_shared/checkout.test.ts` checks this.
- `handleCreateOrder` loads each variant from the database (`getVariants` in `_shared/db.ts`: variant price, product price, active flags, inventory). It uses `effectiveUnitPrice` (the variant price, else the product price) and computes totals with the shared `computeTotals` (`_shared/pricing.ts`).
- The database enforces `total = subtotal − discount + shipping_fee` (`orders_total_consistent`) and `line_total = unit_price × quantity` (`order_items`) in `20261203000100_core_tables.sql`, even for the service role.

### 3.2 `expectedTotal` / `PRICE_CHANGED`

- The browser sends the total it showed (`expectedTotal`, taken from the server preview). If the recomputed total differs, the server refuses with **409 `PRICE_CHANGED`** and returns the new totals, instead of charging a different amount silently (`_shared/checkout.ts`).
- `CheckoutStore.placeOrder` then refreshes the preview (`checkout.store.ts`, In progress).
- `expectedTotal` is optional. If it is missing, the order proceeds at the server's total. This is still safe, because the server's total is the only one ever charged.

### 3.3 Razorpay order created on the server

- Only after `place_order` succeeds does `create-order` call `createRazorpayOrder` (`_shared/razorpay.ts`). It uses HTTP Basic auth with the shop's key id and **key secret** (read from `shop_secrets` by the service role) and sends `amount = totals.total` (the server total, in paise), `currency: INR`, `receipt = <slug>-<orderNumber>` and `notes = {order_id, shop}`.
- The returned id must match `^order_[A-Za-z0-9]{6,40}$`. A `payments` row (`razorpay_order_id`, `amount`) is recorded.
- The browser receives only `{keyId, orderId, amount, currency, name, prefill}`, which is all public.
- If the Razorpay call fails, the just-created order is cancelled at once with `cancel_unpaid_order`, which releases its stock, and the function returns 502 `PAYMENT_UNAVAILABLE`.
- If the shop has no `keyId` or no stored secret, the function returns `PAYMENT_UNAVAILABLE` and **creates no order**.

### 3.4 Payment signature (HMAC) verification — `verify-payment`

- Input must match strict patterns: order UUID, `order_…`, `pay_…`, and a 64-hex signature (`handleVerifyPayment`, `_shared/razorpay.ts`).
- The `payments` row is looked up by `razorpay_order_id` and must belong to the same `orderId`. Otherwise the function returns the same `INVALID_SIGNATURE` answer, so it cannot be used to probe which orders exist.
- The check is `HMAC_SHA256(razorpay_order_id + "|" + razorpay_payment_id, key_secret)` compared with `safeEqual`, a constant-time comparison.
- `mark_order_paid` is then called with the **amount stored in the database** (`payment.amount`), not an amount from the browser.

### 3.5 Webhook HMAC over the raw body with a per-shop secret — `razorpay-webhook`

- There is one URL per shop: `/functions/v1/razorpay-webhook?shop=<slug>` (`supabase/functions/razorpay-webhook/index.ts`). The function reads the body as **raw text** with `req.text()`. The body is limited to 100,000 characters.
- Check: `HMAC_SHA256(rawBody, shop_secrets.razorpay_webhook_secret)` must equal `X-Razorpay-Signature` (constant-time). A bad signature gets 401. An unknown shop, missing secret or missing header gets 400.
- Events handled:
  - `payment.captured` and `order.paid` → `mark_order_paid`.
  - `payment.failed` → `mark_payment_failed`.
  - Other events → `200 {ignored: true}`. Razorpay retries any non-2xx answer, so even ignored events get 200.
- A payment whose `payments.shop_id` is not the shop in the URL is ignored. One shop's webhook secret therefore cannot settle another shop's payments.
- `verify_jwt` is off for this function (`supabase/config.jsonc`). The HMAC is the authentication.

### 3.6 Idempotent `mark_order_paid`

SQL in `20261204000100_checkout.sql`; service role only.

- Locks the `payments` row and then the `orders` row (`for update`).
- If the payment is already `captured` with the **same** payment id, it returns `newly_paid: false` and changes nothing. Notifications are sent only when `newly_paid` is true, so a replayed webhook or a double verify sends no duplicate messages (tested in `_shared/checkout.test.ts`: "does not notify again for an already-paid order").
- If the payment is already captured with a **different** payment id (a second payment on the same Razorpay order), it records nothing and returns `refund_needed: true`.

### 3.7 Amount mismatch handling

- `mark_order_paid` raises `AMOUNT_MISMATCH` if the amount passed in differs from `payments.amount`, or if `payments.amount` differs from `orders.total`.
- In the webhook, a mismatch is logged and acknowledged with 200 `ignored`. The order is **not** marked paid (test: "an amount mismatch is logged and acknowledged, not marked paid").
- In `verify-payment`, the stored amount is passed, so a mismatch can only come from inconsistent database rows. The function would return 500 `VERIFY_FAILED`.

### 3.8 Late payment on a cancelled order → `refund_needed`

- If a payment is captured after the order has left `pending_payment` (for example, the 30-minute window expired and the order was cancelled), `mark_order_paid` sets `payment_status = 'paid'` but **keeps the order cancelled**, because its stock may already be sold. It writes a history note "Payment received after cancellation — refund needed" and returns `refund_needed: true`.
- `verify-payment` returns `refundNeeded` to the browser. No "order placed" notification is sent in this case.
- **Gap:** nothing alerts the owner and nothing refunds automatically. Refunds are Planned (Batch 4, see §12).

### 3.9 Stock locking in `place_order`

- `place_order(p jsonb)` (service role only) runs in **one transaction**:
  1. It locks the `inventory` rows `for update` **in a fixed order** (sorted by `variant_id`), so concurrent checkouts cannot deadlock.
  2. If any line has too little stock, it raises `OUT_OF_STOCK:<variant_id>`, which rolls back everything. It also checks that each row belongs to the same shop.
  3. It decrements stock.
  4. It consumes one coupon use (§3.13).
  5. It takes the next per-shop order number (`shop_order_counters`, starting at 1001).
  6. It inserts the order, the items (price snapshots) and the first status-history row.
- COD orders start as `new`; online orders start as `pending_payment`.
- Before calling it, the handler already refuses inactive or unknown variants (409 `PRODUCT_UNAVAILABLE`) and short stock (409 `OUT_OF_STOCK` with the available quantity). The SQL lock is the final guarantee.

### 3.10 Unpaid orders expire after 30 minutes and release stock

- `PAYMENT_WINDOW_MINUTES = 30` (`_shared/checkout.ts`). At the start of every `create-order` call for a shop, `expire_unpaid_orders(shop_id, 30)` runs. It cancels up to 200 of that shop's `pending_payment` orders older than the window; the SQL enforces a minimum of 5 minutes.
- `cancel_unpaid_order` → `release_order_stock` gives the stock back and decrements the coupon's `used_count`, **exactly once** (`orders.stock_released` flag). This is tested in `supabase/tests/checkout.test.ts`: "expires unpaid orders and gives the stock back exactly once".
- **Note:** expiry is *lazy*. It runs only when someone next starts a checkout in the same shop; there is no scheduled job. Until then, abandoned orders keep holding stock. See §12.

### 3.11 Rate limits

| What | Limit | Where |
|---|---|---|
| `create-order` real orders | 8 per IP per shop per 10 min → 429 `RATE_LIMITED` | `ORDER_RATE_LIMIT.perIpPer10Min`, `order_attempts` table |
| `create-order` previews (checkout summary, coupon box) | 40 per IP per shop per 10 min, counted separately | `ORDER_RATE_LIMIT.previewsPerIpPer10Min` |
| WhatsApp OTP request | 60 s cooldown per phone; 5 per phone per hour; 30 per IP per hour | `_shared/otp.ts` `RATE_LIMITS` |
| Supabase Auth's own limits | Local values in `supabase/config.jsonc` (`auth.rate_limit`). Hosted values are set in the Supabase Dashboard; `PROJECT_GUIDE.md` §13a records SMS raised to 60/h. | Supabase |
| Request body size | `create-order` 16 KB; other JSON functions 4 KB; webhook 100,000 chars | `_shared/http.ts` `readJson`, `create-order/index.ts`, `_shared/razorpay.ts` |

The client IP is the first `x-forwarded-for` / `cf-connecting-ip` value (`clientIp` in `_shared/http.ts`). If no valid IP can be read, the order rate limit is **skipped** (the attempt is still recorded with a null IP). `verify-payment`, `order-lookup`, `razorpay-webhook` and `admin-order-status` have **no rate limit**; they are protected by signatures, 256-bit tokens or the caller's JWT instead.

### 3.12 COD caps

- `payments.cod` in the shop config: `{enabled, maxOrderValue | null}` in paise (`shop-config.schema.ts`).
- The server refuses with 422 `COD_UNAVAILABLE` if COD is off, or if the **server** total exceeds `maxOrderValue` (`_shared/checkout.ts`). The browser hides COD above the cap (`codAllowed` in `checkout.store.ts`), but the server decision is the one that counts.

### 3.13 Coupon checks

- The coupon is looked up **by shop and code on the server** with the service role (`getCoupon` in `_shared/db.ts`). Private (non-public) codes therefore work at checkout even though RLS hides them from listing.
- `couponUsable` checks `is_active`, `starts_at ≤ now`, `ends_at > now`, and `used_count < usage_limit`. A failure gives 422 `COUPON_INVALID`. If the subtotal is below `min_order`, the result is 422 `COUPON_MIN_ORDER` with the minimum.
- `place_order` consumes the use with a conditional `UPDATE … WHERE usage_limit IS NULL OR used_count < usage_limit`, under the row lock. If two shoppers race for the last use, one gets `COUPON_EXHAUSTED` and their whole order is rolled back. This is tested in `supabase/tests/checkout.test.ts`.
- Coupon codes must match `^[A-Z0-9_-]{3,30}$`; input is upper-cased.
- **Not enforced:** there is no per-customer limit (for example, "first order only"). Seed descriptions such as "10% off your first order" are text only; see §8.

---

## 4. Security: passwords, sessions, OTP and auth

**In plain English:** customers sign in with email and password, or with a one-time code sent on WhatsApp. Each shop chooses which of these to offer. Passwords are handled entirely by Supabase Auth and never touch Angadi's own tables. Guests who order without an account get a secret link token; only a scrambled fingerprint (hash) of that token is stored. Login checks in the app only control which pages appear. The real protection is the database's row-level rules, which apply to every request.

### 4.1 Supabase Auth — Implemented

- `AuthService` (`src/app/core/auth/auth.service.ts`) wraps Supabase Auth. It provides `signUpWithEmail`, `signInWithEmail`, `sendPasswordReset`, `updatePassword`, `requestWhatsappOtp`, `verifyWhatsappOtp` and `signOut`. Each method is allowed only if the shop config enables it (`auth.methods`). It returns error **codes** that the UI translates.
- After any sign-in, `ensure_customer(shop_slug)` (SECURITY DEFINER RPC, `20261203000200_functions.sql`) creates or returns this user's `customers` row **for this shop**. `is_shop_admin(shop_id)` sets the admin flag.
- Sessions live only in the browser. The storage key is per shop (`angadi-auth-<slug>`), so logins never mix between shops on a shared demo domain. Server-side clients never persist or refresh sessions (`src/app/core/supabase/supabase.service.ts`).
- Edge Functions identify the caller from the `Authorization: Bearer` user token with `admin.auth.getUser(token)`; the anon key counts as "no user" (`callerFromRequest`, `_shared/db.ts`). **Note:** an invalid or expired token is treated as a guest. If the shop allows guest checkout, that becomes a guest order rather than an error.

### 4.2 Password rules

| Rule | Where |
|---|---|
| Minimum 8 characters (checked in the app before calling Supabase) | `AuthService.signUpWithEmail`, `updatePassword` |
| Minimum 8 characters, no character-class requirement (local Supabase stack) | `supabase/config.jsonc` → `auth.minimum_password_length: 8`, `password_requirements: ""` |
| Hosted project | Set in the Supabase Dashboard (not pushed from `config.jsonc`). Confirm it is at least 8. |
| Maximum length 72 on the reset-password input (bcrypt's limit) | `src/app/features/account/auth-callback.page.ts` (In progress) |
| Supabase's `weak_password` error is shown as `WEAK_PASSWORD` | `mapAuthError` |
| Email confirmation: off locally (`enable_confirmations: false`). If on in the hosted project, sign-up returns `needsConfirmation` and the confirmation link lands on `/account/callback`. | `config.jsonc`, `AuthService.signUpWithEmail` |
| Password reset never reveals whether an email is registered (only rate-limit and network errors are shown). The link lands on `/account/reset-password`. | `AuthService.sendPasswordReset` |
| Refresh-token rotation on (local config), 10 s reuse interval; JWT expiry 3600 s | `config.jsonc` |

### 4.3 WhatsApp OTP — Implemented (deployed per `PROJECT_GUIDE.md` §13a)

1. The browser calls `whatsapp-otp-request {shop, phone}`. The phone is normalised to E.164 (Indian mobiles must start with 6–9). The shop must be active with `auth.methods.whatsappOtp = true`. Rate limits are checked (§3.11), and an `otp_requests` row is written (service role only) (`_shared/otp.ts`).
2. The browser calls `supabase.auth.signInWithOtp({phone})`. **Supabase generates and verifies the code**; Angadi never stores it.
3. Supabase Auth calls `auth-send-sms-hook`. The call is a **Standard Webhooks–signed** request, checked with `SEND_SMS_HOOK_SECRET`; unsigned or forged calls get 401. The hook delivers the code only if there is an **unconsumed request for that phone from the last 5 minutes**, and only through *that shop's* WhatsApp sender. Afterwards it marks the request consumed. With no pending request it refuses (403). This stops anyone from using Supabase's `/otp` endpoint directly to spam phones.
4. Phones are masked in logs (`maskPhone`). Errors never include the code or the access token (tests in `shared.test.ts`, `otp.test.ts`).
5. The `log` provider (prints the code to the function log, for demos) works only when `ALLOW_LOG_OTP_PROVIDER=true`. **All seeded shops use `{"provider":"log"}`** (`scripts/build-seed.mjs`), so a real shop needs real Meta credentials, and production should turn `ALLOW_LOG_OTP_PROVIDER` off.

### 4.4 Guest order tokens — Built, not yet deployed (frontend In progress)

- For a guest order, `create-order` generates a random 32-byte token (`randomTokenHex`, 64 hex characters). It returns the token **once** and stores only `sha256(token)` in `orders.guest_token_hash` (the database `CHECK` requires 64 lowercase hex). Test: "stores only the hash of the guest token".
- `order-lookup {shop, orderId, token}` hashes the token and compares it in constant time. It returns one 404 `NOT_FOUND` whether the order is missing, belongs to another shop, has the wrong token, or is a signed-in customer's order (`_shared/order-lookup.ts`).
- The browser keeps the token in `localStorage` (`angadi-guest-orders:<slug>`, at most 20 entries, validated on read) and in memory (`checkout.store.ts`, In progress). **Anyone with access to that browser, or to the order URL plus token, can view that order.** Clearing browser storage loses guest access; there is no email-link lookup yet.

### 4.5 Guards are UX gates; RLS is the boundary

`src/app/core/auth/guards.ts` (Implemented in Batch 1; the current version is In progress):

| Guard | Purpose |
|---|---|
| `authGuard` | Requires a signed-in **customer of this shop**, else redirects to `/account/login?returnUrl=…` |
| `guestOnlyGuard` | Sends signed-in users from the login page to `/account` |
| `checkoutGuard` | Lets guests in only if `auth.guestCheckout`, else behaves like `authGuard` |
| `adminGuard` | Requires `isAdmin()` for this shop, else redirects to `/admin/login` (no `/admin` route exists yet) |

On the server, all guards return `true` (there is no session there); the browser re-runs them on hydration. The file header says it directly: *"They are UX gates — RLS in the database is the real security boundary."* The return URL after login is passed through `safeReturnUrl(...)` (`login.page.ts`, In progress).

### 4.6 Admin role checks — Implemented (database); admin UI Planned

- `admin_users (shop_id, user_id, role owner|staff)`. It can be filled only by the operator through `grant_shop_admin(slug, email, role)`, which is **not** granted to `anon`/`authenticated` (`20261203000200_functions.sql`). RLS test: "admins cannot read shop secrets, edit shop config, or grant admin rights".
- Every admin RLS policy calls `is_shop_admin(shop_id)` for **that** shop. Cross-shop isolation is tested in `rls.test.ts` ("cross-shop admin isolation").
- `admin_update_order_status` gives the same "order not found" error for a missing order and for another shop's order, so it cannot be used to learn which orders exist.
- The app's `isAdmin` flag will show an "Admin panel" link on `/account` once the `/admin` routes exist (Batch 4). Until then the link is hidden, so there is no dead link.
- Owners and staff have the **same** database rights; the role is stored but not yet used in any policy.

---

## 5. Security: keys and secrets

**In plain English:** some keys are designed to be public and are safe in the website. Others would let someone read every customer's data or take payments. Those are kept only inside Supabase, never in the website code, never on Vercel and never in Git.

### 5.1 Public (safe in the browser)

| Key | Where it lives | Why it is safe |
|---|---|---|
| Supabase URL + **anon (publishable) key** | Env vars `SUPABASE_URL`, `SUPABASE_ANON_KEY` on the SSR host (Vercel/`.env`), sent to the browser in `RuntimeConfig` | It only grants what RLS allows the `anon`/`authenticated` roles (`src/server.ts`, `supabase.service.ts`). |
| **Razorpay key id** (`rzp_test_…`/`rzp_live_…`) | `shops.config.payments.razorpay.keyId` (shop config) | Razorpay requires it in the browser. The schema checks its prefix matches `mode` (`shop-config.schema.ts`). |
| Shop config as a whole | `shops.config` / `src/shops/*.json` | Strict schema; extra (secret) fields are rejected. An RLS test checks that seeded configs have no secret fields. |

### 5.2 Secret (server-side only)

| Secret | Where it lives | Who can read it |
|---|---|---|
| Supabase **service-role key** | Injected automatically into the Edge Function environment as `SUPABASE_SERVICE_ROLE_KEY` | Edge Functions only (`_shared/db.ts` `serviceClient()`, OTP functions) |
| **Razorpay key secret** | `shop_secrets.razorpay_key_secret` (per shop) | Service role only |
| **Razorpay webhook secret** | `shop_secrets.razorpay_webhook_secret` (per shop) | Service role only |
| **WhatsApp credentials** (Meta phone number id, access token, OTP template, `orderTemplates`) | `shop_secrets.whatsapp` jsonb (per shop) | Service role only |
| **Resend API key** + sender address | Edge Function secrets `RESEND_API_KEY`, `NOTIFY_FROM_EMAIL` | Edge Functions only (`_shared/db.ts` `notifyOrder`) |
| **Send-SMS hook secret** | Edge Function secret `SEND_SMS_HOOK_SECRET`; locally `supabase/.env` (git-ignored) | `auth-send-sms-hook` only |
| Demo switch `ALLOW_LOG_OTP_PROVIDER` | Edge Function secret | Not secret, but must be off in production |
| **Stock-sync device keys** (`angsync_…`, for sync agents / billing vendors) | Shown to the shop owner **once**; only a SHA-256 is stored in `stock_sync_keys` (owner can list name/prefix, never the hash) | The key can only set that one shop's stock through the `stock-sync` function (no reads of orders/customers/payments); revocable; per-key + per-IP rate limits. Browsers cannot send it (not in the CORS allowed headers). The Windows sync agent stores it DPAPI-encrypted for one Windows user (`key.dat`), sends only to an `https://…/functions/v1/stock-sync` address, and reads Tally on `localhost` only |

**How `shop_secrets` is protected** (`20261203000100_core_tables.sql`, `20261203000300_rls.sql`): RLS is enabled with **no policies**, and all privileges are revoked from `anon` and `authenticated`. Only the service role can read or write it. RLS tests check that anon, customers and even shop admins cannot read it. The seed only inserts `{"provider":"log"}` with `on conflict do nothing`, so re-running the seed **never overwrites** real secrets the owner has entered (`scripts/build-seed.mjs`).

### 5.3 Rules

1. **Never** put the service-role key, Razorpay secrets, the webhook secret, WhatsApp tokens or the Resend key in the Angular app, in `.env`, in shop config JSON, or in Vercel environment variables (`PROJECT_GUIDE.md` §7 rule 6 and §15).
2. **Never commit** secrets. `.gitignore` excludes `.env` and `.env.*` (except `.env.example`). `supabase/.env` is git-ignored too. At the time of writing, only `.env.example` is tracked; it lists variable **names** only (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `ANGADI_*`).
3. The shop owner enters the Razorpay key secret and webhook secret **directly in the Supabase Dashboard** (Table Editor or SQL editor on `shop_secrets`). They are never sent through the app, chat or email.
4. Do **not** add Vercel's Supabase integration: it would put the service-role key into Vercel env (`PROJECT_GUIDE.md` §15).
5. Code never logs secrets: Razorpay and WhatsApp errors are trimmed and exclude tokens (`_shared/razorpay.ts`, `_shared/whatsapp.ts`, tests in `shared.test.ts`).

---

## 6. Data protection

**In plain English:** every table has database rules that decide who may read or change each row. Shoppers can see the public catalog. Customers can see only their own orders, addresses and cart. Shop staff can see only their own shop. Payment records, secrets and logs are visible only to the server. Everything that comes in is checked for shape and length, and order emails are escaped so that a name cannot inject HTML.

### 6.1 RLS policy summary per table

RLS is enabled on every table. Privileges are first revoked from `anon` and `authenticated` and then granted back minimally (`20261203000300_rls.sql`, `20261204000100_checkout.sql`). Child rows use **composite foreign keys** `(shop_id, parent_id)`, so a row cannot point at another shop's data, even from the service role (`20261203000100_core_tables.sql`).

| Table | Read | Write | Status |
|---|---|---|---|
| `shops` | anon/auth: `status='active'` or admin of shop | nobody via API (operator / service role) | Implemented |
| `shop_domains` | anon/auth: active shops | operator | Implemented |
| `shop_secrets` | service role only | service role only | Implemented |
| `admin_users` | auth: own rows, or admins of same shop | `grant_shop_admin` (operator only) | Implemented |
| `customers` | auth: own row, or shop admin | insert via `ensure_customer` RPC; update own `full_name`, `phone` only (column grant) | Implemented |
| `addresses` | owner (via `my_customer_id`), shop admin (read) | owner: insert/update/delete; service role (create-order "save address") | Implemented |
| `categories`, `products`, `product_variants`, `product_images`, `banners` | anon/auth: active rows of active shops (banners also within dates); admin: all of own shop | shop admin (insert/update/delete) | Implemented (DB); admin UI Planned |
| `inventory` | anon/auth: rows of active variants (stock counts are public by design); admin | shop admin; `place_order`/`release_order_stock` | Implemented (DB) |
| `coupons` | anon/auth: **public**, active, in-date only; admin: all of own shop | shop admin; `place_order` / `release_order_stock` adjust `used_count` | Implemented (DB) |
| `carts`, `cart_items` | owner | owner (`carts`: insert/delete; `cart_items`: full) | Implemented |
| `orders`, `order_items`, `order_status_history` | owner customer, shop admin | **no client writes**; `place_order` (service role), `admin_update_order_status` (admin RPC), payment functions | Implemented (read); writers Built, not yet deployed |
| `payments` | shop admin only | service role only | Implemented (table); writers Built, not yet deployed |
| `reviews` | published (active shop), own, or admin | insert: own + `has_purchased` (delivered order) + published; update own content; only admins change `is_published` (trigger `guard_review_publish`); delete own/admin | Implemented (DB); no review form in the UI |
| `wishlists` | owner | owner (insert/delete) | Implemented (DB); app uses `localStorage` |
| `otp_requests` | service role only | service role only | Implemented |
| `shop_order_counters`, `order_attempts`, `notifications` | service role only | service role only | Built, not yet deployed |

**Function privileges:** `EXECUTE` is revoked from `public`/`anon`/`authenticated` on every function and then granted precisely. `is_shop_admin`, `my_customer_id` and `is_active_shop` go to anon+auth. `has_purchased`, `ensure_customer` and `admin_update_order_status` go to auth. `place_order`, `release_order_stock`, `cancel_unpaid_order`, `expire_unpaid_orders`, `mark_order_paid` and `mark_payment_failed` go to the service role only. `grant_shop_admin` goes to no API role. All SECURITY DEFINER functions pin `search_path = ''`.

### 6.2 Input validation and sanitisation

| Layer | What | Where |
|---|---|---|
| Shop config | Strict zod allow-lists for every value that reaches CSS/HTML: colours, CSS lengths, font names, `/path` or `https://` assets only, Google Fonts / Maps hosts only. Unknown keys are rejected. | `shop-config.schema.ts` (+ spec) |
| Database `CHECK`s | Slugs, SKUs, E.164 phones, pincode `^[1-9][0-9]{5}$`, text lengths, non-negative paise, total identity, image/banner URL patterns, coupon code pattern, percent ≤ 100 | `20261203000100_core_tables.sql`, `20261204000100_checkout.sql` |
| Checkout input | Slug/UUID/coupon/slot regexes; ≤ 50 lines; qty 1–99; control characters stripped from address fields and notes; field length caps; email regex; phone normalised to E.164; pincode serviceability | `_shared/checkout.ts`, `_shared/checkout-rules.ts`, `_shared/phone.ts` |
| Razorpay ids | `order_…`, `pay_…`, 64-hex signature | `_shared/razorpay.ts` |
| Catalog search | PostgREST/LIKE syntax stripped from search terms | `src/app/core/data/mappers.ts` (+ spec) |
| URLs from data | `angadiImageLoader` and `a[appHref]` drop anything that is not `/path` or `https://` | `src/app/core/images/image-loader.ts`, `src/app/shared/navigation/` |
| Guest cart / wishlist / guest orders in `localStorage` | Parsed defensively (UUIDs only, caps) | `cart-lines.ts`, `wishlist.store.ts`, `checkout.store.ts` |
| Order notes | ≤ 300 characters from the app; ≤ 500 in the database | `checkout.store.ts`, `orders.notes` |

### 6.3 HTML escaping in emails

`renderEmail` (`_shared/notify.ts`) passes every dynamic value (customer name, items, address, totals, shop name) through `escapeHtml` (`& < > " '`) before building the HTML part. It also sends a plain-text part. The subject is capped at 200 characters. Test: "renders the customer email in their language and escapes HTML". WhatsApp template parameters are capped at 200 characters each (`sendWhatsappTemplate`).

### 6.4 `noindex` on private pages — In progress

`login`, `account`, `auth-callback` / `reset-password`, `checkout` and the order page set `<meta name="robots" content="noindex">` and remove it when the page is left (`src/app/features/account/*.page.ts`, `src/app/features/checkout/*.page.ts`). The wishlist page does the same (`wishlist.page.ts`, Implemented).

### 6.5 Other data-protection notes

- CORS on the Edge Functions is `Access-Control-Allow-Origin: *` (`_shared/http.ts`). Protection comes from tokens, signatures and RLS, not from the origin.
- `payments.raw` stores a **slim** copy of webhook data (`event`, `id`, `method`, `status`), not the full Razorpay payload (`_shared/razorpay.ts`).
- Customer PII in orders (`shipping_address`, `contact`) is visible to the customer and to that shop's admins only.

---

## 7. Business logic flows

**In plain English:** this section walks through what happens, step by step, when someone shops, pays, signs in or gets a message. The diagrams show who talks to whom.

### 7.1 Browse → cart → checkout preview → place order → pay → notifications

**Status:** browsing and cart are Implemented. Checkout UI is In progress. Order, payment and notification backend is Built, not yet deployed.

1. **Browse** (Implemented): SSR renders the shop's skin. `CatalogStore` / `CatalogService` read active products through RLS (`src/app/core/stores/catalog.store.ts`, `src/app/core/data/catalog.service.ts`).
2. **Cart** (Implemented): guests keep the cart in `localStorage` `angadi-cart:<slug>`; signed-in customers use `carts`/`cart_items` (RLS: own only). The guest cart merges into the server cart on sign-in (`src/app/core/cart/cart.service.ts`). The cart total is a **display estimate** with no coupon (`computeTotals`).
3. **Checkout preview** (In progress UI → `create-order` with `preview: true`): the server returns exact totals, the coupon status and which payment methods are available (`cod`, `codMaxOrderValue`, `online`). It applies the same shop, customer, coupon and stock checks, but skips address and slot validation and creates **no** order. It has its own rate limit.
4. **Place order** (`create-order`): input validation → shop active → customer or allowed guest → rate limit → address/phone/email → shipping option (+ slot) → expire stale unpaid orders → variants active and in stock → coupon → totals → `PRICE_CHANGED` check → payment method available → `place_order` transaction → optional "save address" → COD or Razorpay path.

```
 Shopper        Angular (CheckoutStore)       create-order (Edge, service role)          Postgres                Razorpay
    │  Place order   │                                 │                                    │                       │
    │───────────────►│ {items[id,qty], coupon, option, │                                    │                       │
    │                │  address, slot, method,         │                                    │                       │
    │                │  expectedTotal}  (+Bearer?)     │                                    │                       │
    │                │────────────────────────────────►│ validate, shop, caller, rate limit │                       │
    │                │                                 │──expire_unpaid_orders(shop,30)────►│                       │
    │                │                                 │──read variants/prices/stock/coupon►│                       │
    │                │                                 │ computeTotals (server)             │                       │
    │                │                                 │ expectedTotal ≠ total → 409 PRICE_CHANGED                  │
    │                │                                 │──place_order(p) [one transaction]─►│ lock stock, −qty,     │
    │                │                                 │                                    │ coupon used+1, number,│
    │                │                                 │◄───────── order_id, number ────────│ order+items+history   │
    │                │                                 │                                    │                       │
    │   ── COD path ──────────────────────────────────────────────────────────────────────────────────────────────  │
    │                │                                 │ notifyOrder(order_placed) → outbox │                       │
    │                │◄──── 200 {orderId, number, guestToken?}                              │                       │
    │◄── confirmation (cart cleared)                   │                                    │                       │
    │                │                                 │                                    │                       │
    │   ── Razorpay path ─────────────────────────────────────────────────────────────────────────────────────────  │
    │                │                                 │──POST /v1/orders (key id+secret, amount=total)────────────►│
    │                │                                 │◄────────────────────── order_xxx ──────────────────────────│
    │                │                                 │──insert payments(razorpay_order_id, amount)►│              │
    │                │◄──── 200 {orderId, razorpay:{keyId, orderId, amount, prefill}}       │                       │
    │◄── Razorpay Checkout opens (checkout.js) ───────────────────────────────────────────────────────────────────── │
    │── pays (UPI/card) ─────────────────────────────────────────────────────────────────────────────────────────►  │
    │                │◄──── handler {payment_id, order_id, signature}                       │                       │
    │                │──verify-payment──────────────────► HMAC(order|payment, key_secret) ✓ │                       │
    │                │                                  ──mark_order_paid(amount from DB)──►│ captured; order→new   │
    │                │                                  ── notify (only if newly_paid)      │                       │
    │                │◄──── {ok, status, refundNeeded}                                      │                       │
    │                │                                                                      │                       │
    │                │      razorpay-webhook?shop=slug ◄── payment.captured / order.paid / payment.failed ──────────│
    │                │        HMAC(raw body, webhook_secret) ✓ → mark_order_paid (idempotent) / mark_payment_failed │
```

- If the shopper **closes** Razorpay, the order stays `pending_payment`. "Pay now" reopens the **same** Razorpay order, as long as the cart, coupon, option, address and slot are unchanged (`pendingPayment` / `cartKey` in `checkout.store.ts`). Otherwise a new order is placed.
- After a successful payment, the cart is cleared even if `verify-payment` could not be confirmed. The webhook settles the order, and the order page shows the real status (`payOnline` in `checkout.store.ts`).
- Failure codes the UI translates: `INVALID_INPUT`, `SHOP_NOT_FOUND`, `SIGN_IN_REQUIRED`, `RATE_LIMITED`, `PRODUCT_UNAVAILABLE`, `OUT_OF_STOCK`, `INVALID_ADDRESS`, `INVALID_CONTACT`, `INVALID_SHIPPING`, `INVALID_SLOT`, `COUPON_INVALID`, `COUPON_MIN_ORDER`, `COUPON_EXHAUSTED`, `COD_UNAVAILABLE`, `PAYMENT_UNAVAILABLE`, `PRICE_CHANGED`, `ORDER_FAILED` (`_shared/checkout.ts`, `checkout.service.ts`).

### 7.2 Order status lifecycle

**Status:** database rules Implemented (the original version) and extended in the not-yet-deployed migration; admin UI Planned.

```
                 COD order                                   online order
                     │                                            │
                     ▼                                            ▼
                ┌────────┐   mark_order_paid (verify/webhook) ┌─────────────────┐
                │  new   │◄───────────────────────────────────│ pending_payment │
                └───┬────┘                                    └───────┬─────────┘
          admin     │  admin                                          │ expire (30 min) / Razorpay
       ┌────────────┼─────────────┐                                   │ order failed / admin cancel
       ▼            ▼             │                                   ▼
  ┌─────────┐  ┌─────────┐        │                             ┌───────────┐
  │ packing │─►│cancelled│◄───────┴─────────────────────────────│ cancelled │  (same state)
  └───┬─────┘  └─────────┘   admin (from new/packing)           └───────────┘
      │ admin                     ▲
      ▼                           │ late payment stays here → refund_needed
  ┌─────────┐ admin ┌───────────┐
  │ shipped │──────►│ delivered │   (COD: payment_status → paid on delivery)
  └─────────┘       └───────────┘

  `refunded` exists in the CHECK constraint but nothing sets it yet (refunds are Planned).
```

| Transition | Who | How |
|---|---|---|
| (create) → `new` (COD) / `pending_payment` (online) | Service role | `place_order` via `create-order` |
| `pending_payment` → `new`, `payment_status` → `paid` | Service role | `mark_order_paid` via `verify-payment` / `razorpay-webhook` |
| `pending_payment` → `cancelled` (+ stock released) | Service role | `cancel_unpaid_order` / `expire_unpaid_orders` |
| `pending_payment` → `cancelled`; `new` → `packing`/`cancelled`; `packing` → `shipped`/`cancelled`; `shipped` → `delivered` | Shop admin (owner/staff) of that shop | `admin_update_order_status` RPC (directly, or via the `admin-order-status` Edge Function, which also sends the `status_changed` notification). Cancelling releases stock and coupon use; delivering a COD order sets `payment_status = 'paid'`. |
| `delivered`, `cancelled`, `refunded` | — | Final states; no further changes |
| Any change by a customer | Nobody | Customers cannot change or cancel orders (RLS test "customers cannot create, edit, or delete orders") |

Every change writes an `order_status_history` row (with `changed_by` for admin changes). `payment_status` values: `pending` → `paid`. `failed` and `refunded` exist but are never set on orders; failures are recorded on `payments.status`.

### 7.3 Guest order lookup — Built, not yet deployed / In progress

```
 Guest browser                       order page (/checkout/order/:id)            order-lookup (Edge)            Postgres
      │ place order (guest)                    │                                        │                          │
      │◄── guestToken (once) → localStorage angadi-guest-orders:<slug>                  │                          │
      │ open /checkout/order/:id ─────────────►│ signed in? → OrderService (RLS)        │                          │
      │                                        │ else token from memory/localStorage    │                          │
      │                                        │── {shop, orderId, token} ─────────────►│ select order by id ─────►│
      │                                        │                                        │ shop matches? sha256(token)│
      │                                        │                                        │ == guest_token_hash (const-time)
      │                                        │◄── 200 {order} | 404 NOT_FOUND (same for every failure)           │
```

The login page also lists "orders on this device" from the same `localStorage` list (`login.page.ts`, In progress).

### 7.4 Sign-in, sign-up and password reset — `AuthService` Implemented; pages In progress

```
 Email sign-up:  login page ─signUp(email,pw,full_name; redirect /account/callback)─► Supabase Auth
                 (if confirmation on) email link → /account/callback → session from URL → /account
 Email sign-in:  signInWithPassword ─► session ─► rpc ensure_customer(slug) + rpc is_shop_admin(shopId)
 Forgot:         resetPasswordForEmail(redirect /account/reset-password) → link → recovery session
                 → updateUser({password ≥ 8}) → "password updated"
 WhatsApp OTP:   whatsapp-otp-request ─► signInWithOtp(phone) ─► [Auth → send-sms hook → WhatsApp]
                 ─► verifyOtp(phone, code) ─► session ─► ensure_customer + is_shop_admin
```

After sign-in, the login page returns to a sanitised `returnUrl` (`safeReturnUrl`). Profile edits (`updateProfile`) can change only `full_name` and `phone`; the column grant in RLS enforces this.

### 7.5 Saved addresses — DB Implemented; UI In progress

- **Create:** at checkout, a signed-in customer with "Save this address" ticked (and not using a saved address) has the address inserted by `create-order` (service role, `saveAddress` in `_shared/db.ts`). Exact duplicates (same `line1` and `pincode`) are skipped, there is a limit of 10 per customer, and the first address becomes the default. If the save fails, the order still goes through.
- **Read / delete / make default:** `AddressService` (`src/app/core/data/address.service.ts`) under RLS (own rows only); shown on the checkout page and the `/account` "Saved addresses" tab.
- **No in-app edit form** yet. RLS would allow customers to insert and update their own addresses directly.
- The database checks the pincode format (`^[1-9][0-9]{5}$`) and the phone format.

### 7.6 Coupons

See §8 for the rules.

1. The shopper types a code in the checkout coupon box (`applyCoupon`).
2. The server preview (`create-order`, `preview: true`) checks it and returns the discount, or `COUPON_INVALID` / `COUPON_MIN_ORDER` (with the minimum).
3. When the order is placed, the server re-checks everything, and `place_order` consumes one use under a lock (`COUPON_EXHAUSTED` if the last use was just taken).
4. When an order is cancelled, `release_order_stock` gives the use back (once).

### 7.7 Delivery options and slots — Implemented (rules); enforced server-side in the not-yet-deployed backend

- **Options** come from `shipping.options[]` in the shop config: `id`, label, fee (paise), `freeAboveThreshold`, `etaDays {min,max}`, optional `slots`. The server accepts only an option id that exists in the config; otherwise 422 `INVALID_SHIPPING`.
- **Free delivery:** if the option has `freeAboveThreshold` and (subtotal − discount) ≥ `freeShippingThreshold`, the fee is 0 (`computeTotals`).
- **Serviceable pincodes:** `shipping.serviceablePincodes` holds full pincodes or 3–5 digit prefixes; `null` means everywhere. A non-serviceable pincode is an address error (`validateAddress`, `checkPincode` in `_shared/checkout-rules.ts`).
- **Slots** (`buildDeliverySlots`): computed in **IST** whatever the server's time zone. There are 4 windows per day (09–12, 12–15, 15–18, 18–21) for 3 days, and a window is offered only if it starts at least 60 minutes from now. The server rebuilds the list and accepts only an id from it (`INVALID_SLOT`); the chosen slot is stored in `orders.delivery_slot`. Slot ids look like `2026-12-04T09:00`.
- The **"Deliver to" pincode** (Layout F hero, Layout C zone check) is remembered in `sessionStorage` (`checkout.store.ts`).

### 7.8 Notification outbox — Built, not yet deployed

```
 create-order (COD) / verify-payment or webhook (newly paid) / admin-order-status
        │
        ▼
 notifyOrder(shop, order, event)                      (_shared/db.ts — never throws)
   1. load order + shop config
   2. buildOutbox(event): order_placed → customer email (if given), customer WhatsApp,
                                         owner email (config contact.email), owner WhatsApp (contact.whatsapp)
                          status_changed → customer email + WhatsApp only
   3. INSERT rows into notifications (status 'pending')
   4. dispatch each row:
        email    → Resend (needs RESEND_API_KEY + NOTIFY_FROM_EMAIL, else 'skipped')
        whatsapp → shop_secrets.whatsapp: Meta template orderPlaced / orderStatus / ownerNewOrder
                   (missing settings/template → 'skipped'; provider 'log' needs ALLOW_LOG_OTP_PROVIDER)
   5. UPDATE row: sent | failed (last_error) | skipped (reason), attempts = 1, sent_at
```

- Messages are in the customer's language (en/ta/ml); owner messages use the shop's default language (`_shared/notify.ts`).
- WhatsApp template parameters, in order:
  - `orderPlaced`: name, order no., total, shop.
  - `orderStatus`: name, order no., status text, shop.
  - `ownerNewOrder`: order no., total, customer name, payment method.
- Customer emails set `reply_to` to the shop's contact email.
- **No retry worker:** failed rows stay `failed`, with `attempts = 1`.

---

## 8. Offers and coupons

**In plain English:** a coupon is either a percentage off (optionally capped at a maximum amount) or a fixed rupee amount off. It can require a minimum order value, have start and end dates, and be limited to a total number of uses. Public coupons can be listed for shoppers; private ones work only if you know the code. The server always works out the discount. Products can also show a "was" price (compare-at price), but that is only a display: the price charged is the product or variant price.

### 8.1 Coupon fields (`public.coupons`, `20261203000100_core_tables.sql`)

| Field | Meaning |
|---|---|
| `code` | `^[A-Z0-9_-]{3,30}$`, unique per shop |
| `discount_type` | `percent` or `flat` |
| `discount_value` | percent: 1–100; flat: paise (> 0) |
| `min_order` | Minimum **subtotal** in paise (default 0) |
| `max_discount` | Optional cap in paise (used for percent coupons) |
| `starts_at`, `ends_at` | Optional validity window |
| `usage_limit`, `used_count` | Optional **total** use limit across all customers; `used_count` maintained by `place_order` / `release_order_stock` |
| `is_public` | Listed to shoppers (RLS shows only public, active, in-date coupons) |
| `is_active` | On/off switch |

### 8.2 How the discount is computed (`computeTotals`, `_shared/pricing.ts`)

```
subtotal  = Σ unitPrice × quantity                         (unitPrice = variant.price ?? product.price)
if subtotal < min_order        → no discount, status 'min_order_not_met' (server: 422 COUPON_MIN_ORDER)
percent   → discount = floor(subtotal × value / 100), then min(discount, max_discount) if set
flat      → discount = min(value, subtotal)                (never negative totals)
goods     = subtotal − discount
shipping  = option.fee, or 0 if option.freeAboveThreshold and goods ≥ freeShippingThreshold
total     = goods + shipping                               (DB CHECK enforces the same identity)
```

- One coupon per order. Free delivery is judged **after** the discount.
- `computeTotals` throws on tampered inputs: non-integer or negative prices, quantity outside 1–99, more than 50 lines (tests in `shared.test.ts`).

### 8.3 Validity checks (server)

`couponUsable`: active, started, not ended, and uses remaining. Then min order is checked, and `place_order` consumes the use atomically (§3.13).

**Not supported:**
- Per-customer limits or "first order only" (descriptions like `NOIR10` "10% off your first order" and `FIRSTCRATE` in `supabase/seed/demo-brands.mjs` are text only).
- Product- or category-specific coupons.
- Stacking coupons.

### 8.4 Seeded coupons (examples)

`supabase/seed/catalog.mjs` and `demo-brands.mjs` seed 9 coupons in total. Examples:
- `MERIDIAN500`: flat ₹500, min ₹9,999.
- `BASKET75`: flat ₹75, min ₹799.
- `BITE20`: 20 % up to ₹120, min ₹299.
- `NOIR10`: 10 % up to ₹1,000, min ₹1,999.
- `FIRSTBREW`: flat ₹750, min ₹9,999.
- `FIRSTCRATE`: 15 % up to ₹750.
- Also `FESTIVE10`, `FRESH50` and `WELCOME100` for Kaveri and Thottam.

### 8.5 Sale / compare-at price

- `pricing.ts` has **no** sale or compare-at logic. The charged price is `effectiveUnitPrice(product.price, variant.price)`.
- `products.compare_at_price` is display only. The badge `discountPercent = round((compareAt − price) / compareAt × 100)` is shown only when compare-at is higher than the price (`src/app/core/data/mappers.ts`, `src/app/core/stores/product-purchase.ts`). Note that compare-at is per **product**, while price can be per **variant**; the buy box compares against the selected variant's price.
- `products.is_on_sale` is a flag used for filtering (`query.onSale` in `catalog.service.ts`) and badges. It does not change any price.

### 8.6 Offers page

`CatalogService.getPublicCoupons()` (`src/app/core/data/catalog.service.ts`) can list public coupons, but **no offers route exists** in `app.routes.ts`. The coupon box at checkout is the only coupon UI (In progress).

---

## 9. CRUD operations matrix

**In plain English:** for each kind of data, these tables show who can create, read, update or delete it, and through which door. "RLS" means direct database access, limited by row rules. "RPC" means a named database function. "Edge" means a server function. The database already allows shop admins to manage the catalog, but the admin screens that would use those rights are **Planned**.

Legend: **anon** = visitor with no login; **customer** = signed-in customer of this shop; **admin** = owner/staff of this shop (`is_shop_admin`); **service** = service role (Edge Functions / operator). "—" means not allowed.

### Catalog

**Products** (`products`). DB rights Implemented; admin CRUD UI **Planned**.

| | anon | customer | admin | service |
|---|---|---|---|---|
| Create | — | — | RLS insert | yes |
| Read | RLS: active products of active shops | same | RLS: all of own shop | yes |
| Update | — | — | RLS update | yes |
| Delete | — | — | RLS delete (cascades to variants/images; order items keep snapshots, `product_id` set null) | yes |

**Product variants** (`product_variants`). Same as products: public read of active variants of active products; admin RLS insert/update/delete. Admin UI **Planned**.

**Product images** (`product_images`). Public read for active products; admin RLS insert/update/delete. Photo **upload** (Supabase Storage) is **Planned**: there is no Storage bucket or policy in the migrations.

**Inventory** (`inventory`). DB Implemented.

| | anon | customer | admin | service |
|---|---|---|---|---|
| Create | — | — | RLS insert | yes |
| Read | RLS: rows of active variants | same | RLS | yes |
| Update | — | — | RLS update (stock UI **Planned**) | `place_order` (−), `release_order_stock` (+) — Built, not yet deployed |
| Delete | — | — | RLS delete | yes |

**Categories** (`categories`). Public read of active categories of active shops; admin RLS insert/update/delete. Admin UI **Planned**.

**Banners** (`banners`). Public read of active, in-date banners; admin RLS insert/update/delete. Admin UI **Planned**.

**Coupons** (`coupons`). DB Implemented.

| | anon | customer | admin | service |
|---|---|---|---|---|
| Create | — | — | RLS insert (UI **Planned**) | yes |
| Read | RLS: public + active + in-date only | same | RLS: all of own shop | `getCoupon` at checkout (private codes too) |
| Update | — | — | RLS update | `used_count` via `place_order` / `release_order_stock` |
| Delete | — | — | RLS delete (orders keep `coupon_code`; `coupon_id` set null) | yes |

**Reviews** (`reviews`). DB Implemented; no review UI yet.

| | anon | customer | admin | service |
|---|---|---|---|---|
| Create | — | RLS insert: own, verified delivered purchase, published | — | yes |
| Read | published, active shop | + own | all of own shop | yes |
| Update | — | own rating/title/body (cannot change `is_published`, product or owner: trigger) | `is_published` (moderation) | yes |
| Delete | — | own | RLS delete | yes |

### Orders and payments

**Orders** (`orders`). Read Implemented; writers Built, not yet deployed; admin orders UI **Planned**.

| | anon | customer | admin | service |
|---|---|---|---|---|
| Create | guest via Edge `create-order` (if `guestCheckout`) | Edge `create-order` | — | RPC `place_order` |
| Read | guest via Edge `order-lookup` + token | RLS: own (`OrderService`) | RLS: all of own shop | yes |
| Update | — | — | **status only** via RPC `admin_update_order_status` or Edge `admin-order-status`; no direct column updates (no UPDATE grant) | `mark_order_paid`, `cancel_unpaid_order`, `expire_unpaid_orders`, `release_order_stock` |
| Delete | — | — | — | service only (FK `on delete restrict` from payments) |

**Order items** (`order_items`). Created only inside `place_order` (service). Read: own customer / shop admin via RLS; guests via `order-lookup`. No update/delete path for clients.

**Order status history** (`order_status_history`). Inserted by `place_order`, `mark_order_paid`, `cancel_unpaid_order` and `admin_update_order_status`. Read: own customer / shop admin. No client update/delete.

**Payments** (`payments`). Built, not yet deployed (table itself Implemented).

| | anon | customer | admin | service |
|---|---|---|---|---|
| Create | — | — | — | `create-order` inserts after the Razorpay order is created |
| Read | — | — (customers see `orders.payment_status`) | RLS read | yes |
| Update | — | — | — | `mark_order_paid`, `mark_payment_failed` |
| Delete | — | — | — | service only |

**Shop order counters** (`shop_order_counters`), **order attempts** (`order_attempts`). Service role only (created/updated by `place_order` and `create-order`). Built, not yet deployed.

### People

**Customers** (`customers`). Implemented.

| | anon | customer | admin | service |
|---|---|---|---|---|
| Create | — | RPC `ensure_customer(slug)` (own row, this shop) | — | yes |
| Read | — | own row | RLS: own shop's customers (customer list UI **Planned**) | yes |
| Update | — | own `full_name`, `phone` only (`AuthService.updateProfile`) | — | yes |
| Delete | — | — (cascades if the Auth user is deleted) | — | yes |

**Addresses** (`addresses`). DB Implemented; UI In progress.

| | anon | customer | admin | service |
|---|---|---|---|---|
| Create | — | RLS insert (own); in practice via `create-order` "save address" | — | `create-order` (Built, not yet deployed) |
| Read | — | own (`AddressService.list`) | RLS read | yes |
| Update | — | own (`makeDefault`; no edit form yet) | — | yes |
| Delete | — | own (`AddressService.remove`) | — | yes |

**Carts / cart items** (`carts`, `cart_items`). Implemented. Customer: own cart via RLS (`carts`: select/insert/delete; `cart_items`: select/insert/update/delete). Guests use `localStorage` only. Admin: no access.

**Wishlists** (`wishlists`). DB rights Implemented: customer select/insert/delete own. **The app currently stores the wishlist in `localStorage` only** (`wishlist.store.ts`); account sync is not built.

**Admin users** (`admin_users`). Create/update via `grant_shop_admin` (operator, SQL editor) only. Read: the user's own rows, and admins of the same shop. No delete path except the operator. Staff management UI **Planned**.

### Shop and configuration

**Shops / shop config** (`shops`). Read: anon/customer get active shops; an admin also sees their own shop when it is not active. **Nobody can update through the API**; the operator edits it (SQL / Dashboard, or the seed). Shop settings UI and a validating settings Edge Function are **Planned** (comment in `20261203000300_rls.sql`).

**Shop domains** (`shop_domains`). Public read for active shops; operator write.

**Shop secrets** (`shop_secrets`). Service role only, for every operation. The owner or operator enters values in the Supabase Dashboard. The seed inserts `{"provider":"log"}` only, without overwriting.

### Auth support and notifications

**OTP requests** (`otp_requests`). Service role only; created by `whatsapp-otp-request`, updated (`consumed_at`) by `auth-send-sms-hook`. Implemented.

**Notifications** (`notifications`). Service role only; inserted and updated by `notifyOrder`. There is no admin read access via RLS, so an outbox viewer would need an Edge Function or a policy. Built, not yet deployed.

---

## 10. Testing and verification

**In plain English:** automatic tests check the security rules against a real Postgres database, the money and payment logic, the login code paths and the shop settings. The newest checkout and account screens do not have their own tests yet, and no full end-to-end payment test has been run against Razorpay.

Commands (`package.json`): `npm test` (Angular unit tests), `npm run test:db` (Node: DB + Edge Function logic, `vitest.node.config.mjs`), `npm run check:i18n`, `npm run check` (all of these + build). **These were not run for this document.** The counts below are `it(...)` blocks counted in the source files; parameterised tests (`it.each`) can make the run-time totals higher.

### 10.1 Database tests (PGlite: real Postgres with the shipped migrations and seed)

`supabase/tests/harness.ts` reproduces Supabase's roles (`anon`, `authenticated`, `service_role`), `auth.users`, `auth.uid()`, `auth.role()` and default grants.

| File | Tests | Covers |
|---|---|---|
| `supabase/tests/rls.test.ts` | 29 | Anonymous browsing and inactive products hidden; secrets, OTP log, customers, orders, payments and addresses unreadable to anon; no catalog writes; only public coupons; `ensure_customer` idempotent per shop, E.164 phones, unknown/suspended shop rejected; own customer row only, cannot change email/shop/user; address and cart IDOR blocked; invalid pincode rejected; cross-shop variant planting blocked by composite FK; customers cannot create/edit/delete orders (price tampering); inconsistent totals rejected even for the service role; admin status transitions; admin cannot edit money fields; cross-shop admin isolation; admins cannot read secrets, edit config or grant admin; verified-purchase reviews and visibility rules; seed configs have no secret fields |
| `supabase/tests/checkout.test.ts` | 10 | `place_order`: COD → `new`, numbering, stock decrement, history; over-stock refused with no change; coupon usage limit; online → `pending_payment`; not callable by shoppers/admins. `mark_order_paid`: wrong amount rejected; idempotent. Expiry releases stock exactly once; cancel releases stock; delivered COD → paid; shoppers cannot read outbox, counters or attempts |

### 10.2 Edge Function logic (pure handlers with injected dependencies, Node)

| File | Tests | Covers |
|---|---|---|
| `supabase/functions/_shared/checkout.test.ts` | 41 | Input parsing/merging/control-character stripping; server-computed totals; browser prices ignored; `PRICE_CHANGED`; guest rules + token hash only; preview (own rate limit, half-filled address); rate limits; address/pincode/phone; shipping and slots; unavailable/out-of-stock; transaction refusal mapping; coupons (invalid, expired, min order, applied); COD off/over cap; Razorpay order for the server total; not configured → nothing ordered; Razorpay failure cancels order; save address (customers only); HMAC known vector + constant-time compare; verify-payment forged signature / other order / no double notify; webhook signature, `payment.failed`, other shop ignored, amount mismatch; outbox audiences; email language + HTML escaping; WhatsApp params/templates; rupee formatting; guest lookup single 404 |
| `supabase/functions/_shared/otp.test.ts` | 9 | OTP request validation, shop switch-off, suspended shops, 60 s cooldown / hourly / per-IP caps; SMS hook delivers via the requesting shop, refuses unrequested codes, refuses when the shop disabled WhatsApp, does not consume on failure, error shape never echoes the code |
| `supabase/functions/_shared/shared.test.ts` | 13 (+ parameterised phone cases) | Phone normalising/masking; `computeTotals` (shipping, free-after-discount, percent floor+cap, min order, flat ≤ subtotal, tampered input, empty cart); WhatsApp settings parsing, Meta payload, no token/code leaks, `log` provider gated |

Node total in source: **102** `it` blocks. `PROJECT_GUIDE.md` §2 recorded **77** passing (29 RLS + 48 function-logic) at the end of the Layout Layer, before the checkout backend was added.

### 10.3 Angular unit tests (Vitest + jsdom)

| Spec | Covers |
|---|---|
| `core/config/shop-resolver.spec.ts` | Tenancy modes, domain map, subdomains, override gating, malicious slugs |
| `core/config/shop-config.schema.spec.ts` | All 8 shops valid; presets covered once; CSS/HTML injection, unsafe URLs, extra (secret) fields, key/mode mismatch rejected |
| `core/theme/theme.service.spec.ts` | Token CSS, Tamil/Malayalam fonts, style-tag breakout stripped |
| `core/data/mappers.spec.ts` | Row → model mapping, discount %, search sanitising |
| `core/cart/cart-lines.spec.ts` | Cart caps, hostile `localStorage` |
| `core/auth/auth.service.spec.ts` | Auth error mapping |
| `core/stores/*.spec.ts`, `tenant/`, `layouts/layout-registry.spec.ts`, `shared/pipes/money.pipe.spec.ts`, `i18n/index.spec.ts`, `app.spec.ts` | Stores (query parsing, pincode, IST slots, address validation), variant selection, wishlist, product facts, tenant mapping, registry, money pipe, i18n registry |

`PROJECT_GUIDE.md` §2 records **94** Angular tests passing at the last verified point. **There are no specs yet for the In-progress checkout/account pages, `CheckoutStore`, `CheckoutService`, `AddressService` or `RazorpayCheckout`.**

### 10.4 Not yet verified

- No end-to-end payment test against Razorpay test mode (`PROJECT_GUIDE.md` §7 rule 8 requires it before payments are called done).
- No browser end-to-end tests. Edge Function `index.ts` wiring (the Deno entry points) is not unit-tested; only the pure handlers are.
- The checkout backend has not been exercised on the hosted project, because it is not deployed.

---

## 11. Deployment and setup checklist

**In plain English:** the checkout backend is written and tested locally, but it has not been switched on in the live Supabase project. These are the steps to do that, in order. Steps marked **Owner** need the shop owner (or operator) in the Supabase or Razorpay dashboards, because they involve secret keys.

Commands are from `package.json` and `PROJECT_GUIDE.md` §12–§13a. **Never paste secret values into chat, commits, `.env` or Vercel.**

1. **Push the migration** `supabase/migrations/20261204000100_checkout.sql` to the hosted project. Log in and link the CLI first (`npx supabase login`, `npx supabase link`), then run `npm run db:push` (`supabase db push --remote --include-seed`).
   - Check afterwards that `place_order`, `mark_order_paid` etc. are **not** executable by `anon`/`authenticated`.
   - Check that `notifications`, `order_attempts` and `shop_order_counters` are service-role only.
2. **Deploy the Edge Functions:**
   `npx supabase functions deploy create-order verify-payment razorpay-webhook order-lookup admin-order-status`
   - All have `verify_jwt: false` in `supabase/config.jsonc` because they authenticate themselves. Make sure the hosted project matches (the CLI flag `--no-verify-jwt` if needed).
   - Redeploy `whatsapp-otp-request` and `auth-send-sms-hook` too if you want them on the current `_shared/whatsapp.ts`.
3. **Seed the config:** run `npm run db:seed:build`, then re-apply the seed with `npx supabase db query --remote --yes -f supabase/seed.sql`. The CLI runs a seed only once, so a changed seed must be re-applied like this. The regenerated seed (commit `34f3c2b`) adds `payments.cod` and shipping `slots` to the shop configs. The seed is upsert-only and does not overwrite `shop_secrets`.
4. **Razorpay, per shop:**
   - Put the **key id** in `shops.config.payments.razorpay.keyId`, and set `mode` to match the `rzp_test_` / `rzp_live_` prefix. Do this in the JSON config, then rebuild and re-apply the seed (or edit the `shops.config` row). The app picks it up within about 60 s in database mode.
   - **Owner:** in the Supabase Dashboard, set `shop_secrets.razorpay_key_secret` for that shop's row.
   - **Owner:** in the Razorpay Dashboard, go to Webhooks and add the URL `https://<project>.supabase.co/functions/v1/razorpay-webhook?shop=<slug>` with events `payment.captured`, `payment.failed` and `order.paid`, and a secret. Store that same secret in `shop_secrets.razorpay_webhook_secret`.
5. **Auth redirect URLs:** in the Supabase Dashboard, under Authentication → URL Configuration, add `https://<domain>/account/callback` and `https://<domain>/account/reset-password` for every shop domain (and `http://localhost:4200/...` for development). A wildcard such as `https://<domain>/**` also covers them. Set the Site URL. Without these, confirmation and reset links will not return to the shop.
6. **Email (Resend):** `npx supabase secrets set RESEND_API_KEY=<key> NOTIFY_FROM_EMAIL=<"Shop <orders@verified-domain>">`. The sending domain must be verified in Resend. Without these secrets, emails are recorded as `skipped`.
7. **WhatsApp templates, per shop** (**Owner**, in Meta Business Manager):
   - Get an approved **authentication** template for OTP, and approved **utility** templates for orders.
   - Store them in `shop_secrets.whatsapp`: `provider: "meta"`, `phoneNumberId`, `accessToken`, `templateName`, `templateLanguage`, `graphApiVersion` (optional, default `v23.0`), `copyCodeButton`, and `orderTemplates` (`orderPlaced`, `orderStatus`, `ownerNewOrder`, each with `name` and `languages {en,ta,ml}`).
   - Template body parameters must follow the order in §7.8.
   - After real senders are configured, set `ALLOW_LOG_OTP_PROVIDER` to `false` (or unset it) in production.
8. **Vercel:** no new environment variables are needed for checkout. Keep `ANGADI_ALLOWED_HOSTS` accurate, and for real shops keep `ANGADI_ALLOW_SHOP_OVERRIDE` and `ANGADI_DEMO_SWITCHER` set to `false`.
9. **Done (2026-12-03):** the checkout/account frontend is committed locally (build, 101 unit tests, 128 DB + function tests and the i18n check pass); `PROJECT_GUIDE.md` is updated.
10. **Smoke test in Razorpay test mode:** COD order, online order (success, dismiss and "Pay now" again, failure), forged signature, webhook replay, a wrong-amount attempt, price change, coupon edge cases, guest lookup, and an admin status change with its notification.

---

## 12. Known gaps and planned work

**In plain English:** the list below is what is not finished, and the places where the code does something you might not expect.

### Planned (not built)

- **Admin panel UI:** dashboard, orders (list and status changes; the backend RPC and Edge Function exist), product CRUD with photo upload (no Storage bucket or policies yet), categories, banners, coupons, shop settings (needs a validating settings Edge Function, because `shops` has no client UPDATE), staff management. `adminGuard` exists, but there is **no `/admin` route**; the "Admin panel" link on `/account` is hidden until it does.
- **Refunds and cancel/return requests** (Batch 4): nothing sets `orders.status = 'refunded'` or `payment_status = 'refunded'`, and there is no Razorpay refund call.
- **GST invoice PDF** (needs a GSTIN field in the shop config, which the schema does not have yet).
- **Mobile app** (the services in `core/` are kept framework-light so they can be reused).
- **Content-Security-Policy header** (deferred to Batch 5 in `src/server.ts`).
- Full payment end-to-end and attack testing (Batch 5).

### Gaps and inconsistencies found in the code

1. **`refund_needed` is not surfaced.** A late payment on a cancelled order is flagged only in the function's return value and in an `order_status_history` note. No notification goes to the owner and there is no "refund needed" column, so an admin view will need to look for `status = 'cancelled' AND payment_status = 'paid'`.
2. **A second, different payment on an already-captured Razorpay order** returns `refund_needed: true` but is **not recorded anywhere** (`mark_order_paid`).
3. **Unpaid-order expiry is lazy.** It runs only when the next `create-order` call reaches the same shop; there is no scheduled job (pg_cron or similar). Abandoned online orders can hold stock indefinitely in a quiet shop.
4. **The order rate limit is skipped** when the client IP cannot be read (`clientIp` returns null). `verify-payment`, `order-lookup` and `admin-order-status` have no rate limit (they rely on signatures, tokens and JWTs).
5. **An expired or invalid bearer token is treated as a guest** in `create-order` (`callerFromRequest`), rather than returning "sign in again".
6. **The notification outbox has no retry worker**, and admins cannot read the `notifications` table (no RLS policy).
7. **No per-customer coupon limit and no "first order" rule**, even though some seeded coupon descriptions say "first order".
8. **Wishlist** is `localStorage` only; the `wishlists` table and its RLS are unused by the app.
9. **"My orders" for a shop admin:** `OrderService.listMyOrders` filters only by `shop_id`, and the `orders_read` policy lets admins see every order in their shop. **Fixed (2026-12-03):** `listMyOrders` and `getMyOrder` now also filter by the signed-in customer's id, so an owner sees only their own orders there.
10. **`expectedTotal` is optional.** A client that omits it gets no `PRICE_CHANGED` protection. The charge is still the server total, so this is a UX concern, not a security one.
11. **CORS `*`** on all Edge Functions. This is acceptable given token/HMAC auth, but it could be narrowed to the shop domains.
12. **All seeded shops** have Razorpay `keyId: ""` (online payment off) and WhatsApp provider `log`. These must be replaced for a real shop (§11).
13. **The offers page** is not routed, although `getPublicCoupons()` exists.
14. **No address edit form**, and no review form in the UI (the DB policies exist for both).
15. **`PROJECT_GUIDE.md` is behind the code:** §10 "Checkout & payment (planned)", §10 render modes (client-side for account/checkout; now all server-rendered), §13 test counts, and §9 statements about orders. **Fixed (2026-12-03):** updated in the checkout frontend commit.
16. **Admin roles:** `owner` and `staff` have identical database rights; the role is stored but not yet used.
17. **The order page for guests** depends on the token stored in that browser's `localStorage`. There is no "find my order" by email or phone.

---

## 13. Security review against the platform checklist (2026-12-04)

Each item from the security checklist, what covers it, and what changed in this review. "Fixed" = changed in
the review commit; everything listed is tested unless marked otherwise.

### 13.1 Authentication and access

| Check | Status | Where |
|---|---|---|
| Strong password hashing | ✓ Supabase Auth hashes with bcrypt; the app never sees or stores passwords | Supabase Auth |
| Password strength | **Fixed**: 8–72 characters with letters and digits, in the app (`isStrongPassword`) and in Auth (`password_requirements = letters_digits`; set the same on the hosted project) | `core/auth/auth.service.ts`, `supabase/config.jsonc` |
| HttpOnly / Secure / SameSite cookies | ✓ The shop cookie is HttpOnly + SameSite=Lax and now really `Secure` over HTTPS (**fixed**: Express `trust proxy`). The language cookie holds only `en/ta/ml` (JS needs it). The Supabase session is a 1-hour JWT with refresh-token rotation, kept in localStorage — protected by the strict CSP below; HttpOnly-cookie sessions would need an SSR auth proxy (not done) | `src/server.ts` |
| Rate limiting on auth / checkout | ✓ Supabase Auth limits; WhatsApp OTP per phone + IP; `create-order` per IP (**fixed**: also when the IP is unknown); **added**: `verify-payment`, `order-lookup` (30 / 10 min), `admin-order-status` (300 / 10 min) via `hit_rate_limit` (fails closed) | `_shared/checkout.ts`, `_shared/db.ts`, migration `20261205000200` |
| Role-based access | ✓ RLS: customer / staff / owner per shop (`is_shop_admin`, `is_shop_owner`); service-role-only functions for money movement | migrations `…0300_rls`, `…05000100_admin` |
| IDOR on user / order routes | ✓ RLS on every table; cross-shop and cross-customer tests; guest orders need a 64-hex token (only its sha256 stored) and get one 404 for every failure; **fixed earlier**: "My orders" also filters by customer id; **fixed**: an expired session at checkout no longer becomes a guest order | `supabase/tests/*.test.ts` |

### 13.2 Input and API protection

| Check | Status | Where |
|---|---|---|
| SQL injection | ✓ No string-built SQL: PostgREST / RPC parameters only; free-text search is stripped of filter syntax (`sanitizeSearch`); SECURITY DEFINER functions pin `search_path = ''` | `core/data/mappers.ts`, migrations |
| XSS output encoding | ✓ Angular escapes all bindings; no `innerHTML`; the only `bypassSecurityTrust…` is an OpenStreetMap URL built from numbers; emails escape all user text; image/link URLs allow only `/path` or `https://` | `angadiImageLoader`, `a[appHref]`, `notify.ts` |
| Content-Security-Policy | **Added**: per-request nonce + template script hash, no inline/eval scripts, `object-src 'none'`, `frame-ancestors 'self'`, connections only to Supabase + Razorpay. Verified in Chrome on all layouts | `src/security-headers.ts` |
| Strict CORS | **Fixed**: Edge Functions answered `*`; now only `ALLOWED_ORIGINS` + registered shop domains, other sites get 403; webhook / auth hook refuse browser calls | `_shared/http.ts` (`withCors`, tested) |
| File uploads | ✓ Storage bucket: 5 MB, JPEG/PNG/WebP/AVIF only (no SVG), uploads only into the admin's own shop folder with a random file name, per-shop file quota (tested). **Added:** the admin panel checks the real file type from its first bytes and re-encodes every photo to WebP in the browser (strips EXIF/GPS and anything appended) | migrations `…05000100_admin`, `…05000300_shop_plans`; `features/admin/data/media.ts` |
| Secret management | ✓ `.env`, `supabase/.env` and private notes are git-ignored; only the anon key and the Razorpay key id reach the browser; service-role key, Razorpay secrets, WhatsApp and Resend keys live only in Supabase (function secrets / `shop_secrets`) | `.gitignore`, §5 |

### 13.3 E-commerce and payment integrity

| Check | Status | Where |
|---|---|---|
| Server-side prices, tax, shipping, coupons | ✓ The browser sends ids + quantities; `create-order` recomputes everything; GST is inside prices and split only on invoices | `_shared/checkout.ts`, `pricing.ts` |
| Negative / absurd quantities | ✓ Integers 1–99 per line (function + DB check constraint), at most 50 lines | `parseCreateOrderInput`, `order_items` |
| Atomic inventory | ✓ `place_order` locks stock rows in a fixed order (piece variants, then loose-item pools), re-checks and decrements in one transaction; cancellations give stock back once; stock sync (`apply_stock_counts`, service role only) takes the same locks in the same order | migrations `…04000100_checkout`, `…06000100_stock_sync` |
| Payment webhook signatures | ✓ HMAC-SHA256 over the raw body with a per-shop secret, constant-time compare; payment signature checked the same way; amount must equal the order total; idempotent | `_shared/razorpay.ts` |
| No card data (PCI) | ✓ Cards / UPI are entered only inside Razorpay Checkout; we store Razorpay ids, amount and method name only | `payments` table |

### 13.4 Production hardening

| Check | Status | Where |
|---|---|---|
| No debug / verbose errors | ✓ Production Angular build (no source maps); **added**: Express error handler returns a plain message; functions return error codes only and log details server-side | `src/server.ts`, `supabase/functions/*` |
| Security headers | **Added**: HSTS (HTTPS only), COOP; existing nosniff, Referrer-Policy, X-Frame-Options, Permissions-Policy; static files via `vercel.json` | `src/security-headers.ts`, `vercel.json` |
| Dependency audit | ✓ `npm audit`: 0 vulnerabilities (2026-12-04) | — |

**Admin panel (added 2026-12-04):** owner/staff checks are enforced by RLS and by the admin Edge Functions
(token + role on every call, per-user rate limits, CORS allow-list); settings edits are validated with the same
zod schema as the storefront and cannot touch slug/theme/branding/layout; plan limits are enforced by database
triggers for every writer; refunds run server-side only (Razorpay secret never leaves Supabase).

**Still open (not code):** set `ALLOWED_ORIGINS` and the password policy on the hosted project when deploying;
consider Supabase's leaked-password protection (paid plan); HttpOnly-cookie sessions (server-side sign-in and refresh) — agreed for after the admin panel.

