# Angadi — Project Guide

> **Read this first.** This file is the single source of truth for the Angadi
> project. Any engineer or AI agent on a fresh machine should be able to pick
> the project up from this file alone. **It is updated in the same change as
> every code change.**

_Last updated: 2026-12-03 — Batch 1 in progress (database layer done and live; Angular data layer next)._

---

## 1. What Angadi is

Angadi is **one e-commerce platform, built once, deployed as many separate
shops**. Each shop is fully branded as the owner's own store (logo, colours,
fonts, language, products). Changing per-shop **config + data** — never code —
turns the same codebase into a clothing store, a grocery store, an electronics
store, and so on.

- **Customers of Angadi:** single shop owners in Tamil Nadu and Kerala (setup fee + monthly fee).
- **Single-shop, single-owner.** NOT a multi-vendor marketplace.
- The running instance with the sample shops is also the **sales showcase**, so
  the UI must be modern and polished.
- Storefront shows **no "Angadi"/"Menvexa" branding**, apart from an optional small footer credit
  (`storefront.showFooterCredit`).

### Out of scope (do not build)
AI features (chatbot, AI descriptions, smart search) · pricing tiers / plan
logic · multi-vendor / marketplace · loyalty, marketing campaigns,
delivery-partner integrations.

---

## 2. Current status

| Batch | Scope | Status |
|---|---|---|
| **0 — Foundation** | Guide, repo, Angular 22 + SSR + Tailwind 4 + ngx-translate, Supabase client, `.env` template, per-shop config schema + 2 sample shops, shop resolver, theme tokens, i18n checker, tests | ✅ **Done** |
| 1 — Data & services | **Done:** SQL schema + RLS + RPCs + seed, pushed to the hosted project; 29 RLS/attack tests. **Remaining:** Edge Functions for WhatsApp OTP, TS models, core services (products, cart, orders, auth: email+password and WhatsApp OTP), route guards, DB-backed config source | 🔄 In progress (paused for owner changes) |
| 2 — Storefront browsing | Layout/header/footer, home, listing (search/filter/sort), product detail | ⏳ |
| 3 — Cart/checkout/account | Cart, checkout + Razorpay Edge Functions, order confirmation, account pages | ⏳ |
| 4 — Admin | Admin layout, dashboard, products, orders, categories, coupons, banners, settings | ⏳ |
| 5 — Reskin + security + deploy | Theme polish, full payment E2E + vulnerability + attack testing, deploy guides | ⏳ |

**Verified at end of Batch 0:** `npm run check:i18n` ✅ · `npm test` (28 tests) ✅ ·
`npm run build` ✅ · SSR smoke test (both shops, language cookie, 404 for
unknown shop, 400 for forged Host header, security headers, no secrets in HTML) ✅.

**Temporary:** `src/app/features/storefront/home/home.page.ts` is a branded
"opening soon" preview that proves the foundation; it is replaced in Batch 2.

---

## 3. Tech stack

| Layer | Choice | Version (Batch 0) |
|---|---|---|
| Frontend | Angular, standalone components, signals, zoneless, **SSR** (`@angular/ssr`, Express 5) | 22.3 |
| Styling | Tailwind CSS v4 (PostCSS plugin) themed by CSS custom properties | 4.3 |
| Motion | GSAP — subtle only, lazy-loaded in the browser, disabled for `prefers-reduced-motion` | 3.15 |
| i18n | `@ngx-translate/core` — en / ta / ml, bundled JSON (no HTTP) | 18.1 |
| Validation | zod (server-side + tests only; never shipped to the browser) | 4.6 |
| Backend | Supabase — Postgres + Auth + Storage + REST + **RLS** | supabase-js 2.120 |
| Server logic / payments | Supabase Edge Functions (Deno) — Batch 3 | — |
| Payments | Razorpay (test mode), UPI + cards, per-shop keys | — |
| Unit tests | Vitest via `@angular/build:unit-test` (jsdom) | 5.x |
| Hosting | Supabase (backend) + **Vercel (primary)** / Render / any Node host (SSR) | — |
| Node | ≥ 22.12 (developed on 26.13) | — |

### Decisions taken with the owner (Batch 0)
- **Sample shops:** several — `kaveri-silks` (clothing, Kanchipuram, default Tamil) and
  `thottam-fresh` (grocery, Kochi, default Malayalam). Both are made-up demo shops.
- **Admin:** same Angular app under `/admin` (lazy-loaded, role-guarded), not a separate app.
- **Supabase:** hosted project (no local Docker). Project URL is in `.env`.
- **Primary deploy target:** Vercel (code stays host-agnostic).
- **Customer login (2026-12-03):** both **email + password** and **WhatsApp OTP** are built; each shop
  turns them on/off in its config (`auth.methods`), per client requirement. Guest checkout is also a
  per-shop flag (`auth.guestCheckout`). Admins always sign in with email + password.
- **GitHub:** `https://github.com/yogeshwaran-venkatesan/e-commerce`, branch `main`. (Branch `master`
  holds an unrelated older micro-frontend experiment and is left untouched.)

---

## 4. Repository structure

```
.
├── PROJECT_GUIDE.md          ← this file
├── README.md                 ← short pointer + quick start
├── .env.example              ← every env var, documented (copy to .env)
├── .postcssrc.json           ← Tailwind v4 PostCSS plugin
├── angular.json / tsconfig*.json / package.json
├── scripts/
│   └── check-i18n.mjs        ← fails if en/ta/ml keys differ (runs before every build)
├── public/
│   └── shops/<slug>/         ← per-shop static assets (logo.svg, favicon.svg, …)
└── src/
    ├── server.ts             ← Express SSR server: env → shop resolution → runtime config
    ├── main.ts / main.server.ts / index.html / styles.css
    ├── shops/                ← file-based shop configs (server-only)
    │   ├── index.ts          ← registry + FileShopConfigSource
    │   ├── kaveri-silks.json
    │   └── thottam-fresh.json
    ├── i18n/
    │   ├── index.ts          ← namespace registry (every namespace × 3 languages)
    │   ├── en/<ns>.json
    │   ├── ta/<ns>.json
    │   └── ml/<ns>.json
    └── app/
        ├── app.ts / app.config.ts / app.config.server.ts / app.routes*.ts
        ├── core/             ← singletons, no UI
        │   ├── config/       ← shop config schema, model, resolver, runtime config, service
        │   ├── i18n/         ← translate loader, LanguageService
        │   ├── theme/        ← ThemeService (CSS tokens, fonts, favicon, meta)
        │   └── supabase/     ← SupabaseService (the only place a client is created)
        ├── shared/components/← reusable presentational components (language-switcher, …)
        └── features/
            ├── storefront/   ← customer pages (Batch 2–3)
            └── admin/        ← shop-owner dashboard under /admin (Batch 4)
```

Coming in later batches: `supabase/migrations/*.sql`, `supabase/seed.sql`,
`supabase/functions/*` (Edge Functions), `src/app/core/data/*` (feature
services), `src/app/core/guards/*`.

---

## 5. Per-shop config (the reskin system)

Everything that differs per shop lives in **one validated config object** plus
the shop's database rows. Components **never** hard-code shop details, colours
or fonts.

- **Schema:** [src/app/core/config/shop-config.schema.ts](src/app/core/config/shop-config.schema.ts) (zod, strict — unknown keys are rejected).
- **Types:** [src/app/core/config/shop-config.model.ts](src/app/core/config/shop-config.model.ts) (derived from the schema).
- **Samples:** [src/shops/kaveri-silks.json](src/shops/kaveri-silks.json), [src/shops/thottam-fresh.json](src/shops/thottam-fresh.json).
- **Money is always integer paise** (₹1 = 100). `9900` = ₹99.
- **Localized text** = `{ "en": "...", "ta": "...?", "ml": "...?" }`. `en` is required, and the others fall back to `en`.

### Schema reference (`schemaVersion: 1`)

| Field | Type | Notes |
|---|---|---|
| `schemaVersion` | `1` | Bump + migrate when the shape changes. |
| `slug` | string | `^[a-z0-9][a-z0-9-]{0,48}[a-z0-9]$`. Used in env vars, domains, asset paths. |
| `name`, `tagline` | LocalizedText | Shop name and one-line tagline. |
| `branding.logoUrl`, `.faviconUrl`, `.ogImageUrl?` | `/path` or `https://` | No `javascript:`/`data:`/`http:`. |
| `theme.colors.{primary, primaryContrast, accent, accentContrast, background, surface, text, textMuted, border, success, warning, danger}` | CSS colour | Hex or `rgb()/hsl()/oklch()` only. |
| `theme.radius` | CSS length | e.g. `0.75rem`. |
| `theme.fonts.heading`, `.body` | font family | Letters/digits/spaces/hyphens. |
| `theme.fonts.googleFontsHref?` | URL | Must be `https://fonts.googleapis.com/css2?...`. |
| `i18n.defaultLanguage` | `en`/`ta`/`ml` | Must be in `enabledLanguages`. |
| `i18n.enabledLanguages` | array | Order = order shown in the switcher. |
| `contact.phone`, `.email`, `.whatsapp` | strings | WhatsApp = digits with country code (`919876543210`). |
| `contact.address`, `.hours?` | LocalizedText | |
| `contact.mapEmbedUrl?` | URL | Must be `https://www.google.com/maps/embed?...`. |
| `contact.geo?` | `{lat, lng}` | |
| `social.{instagram,facebook,youtube,x}?` | https URL | |
| `payments.razorpay.keyId` | string | **Public** key id `rzp_test_…`/`rzp_live_…`, or `""` = not configured. Prefix must match `mode`. |
| `payments.razorpay.mode` | `test`/`live` | |
| `shipping.currency` | `"INR"` | |
| `shipping.freeShippingThreshold` | paise or `null` | Subtotal at/above which options with `freeAboveThreshold` cost 0. |
| `shipping.options[]` | `{id, label, description?, fee, freeAboveThreshold, etaDays:{min,max}}` | Delivery choices shown at checkout. |
| `auth.methods.emailPassword` | boolean | Offer email + password sign-in/sign-up to customers. |
| `auth.methods.whatsappOtp` | boolean | Offer WhatsApp OTP sign-in. At least one method must be on. |
| `auth.guestCheckout` | boolean | Allow ordering without an account. |
| `storefront.showFooterCredit` | boolean | Small optional "powered by" credit. |
| `seo.title`, `seo.description` | LocalizedText | `<title>` and meta description. |

**Secrets are never in this config.** The Razorpay key secret, the webhook
secret and the Supabase service-role key live only server-side (Edge Function
secrets / a private table with no client access). This is enforced by the
strict schema (a test asserts that extra fields are rejected).

**Categories and products are data, not config.** They live in Supabase tables (Batch 1).

### How a config becomes a branded page
1. `server.ts` resolves the shop slug for the request (§6).
2. `ShopConfigService.init()` (app initializer, server) loads the config via the
   server-only `SHOP_CONFIG_SOURCE` (validated with zod) and puts it in `TransferState`.
3. `LanguageService.init()` picks the language and calls `ThemeService.apply()`,
   which writes `:root{--primary:…}` into a `<style id="angadi-theme">` plus
   fonts, favicon, `<title>`, meta and `<html lang>`, **during SSR**, so the
   first paint is already branded (no flash).
4. The browser reads the config from `TransferState` (no extra request), and zod
   and other shops' configs are never in the browser bundle.

### Design tokens → Tailwind
[src/styles.css](src/styles.css) maps the CSS variables to Tailwind utilities with `@theme inline`:

| Utility | CSS var | Utility | CSS var |
|---|---|---|---|
| `bg-primary`, `text-primary` | `--primary` | `text-primary-contrast` | `--primary-contrast` |
| `bg-accent` | `--accent` | `text-accent-contrast` | `--accent-contrast` |
| `bg-canvas` | `--background` | `bg-surface` | `--surface` |
| `text-ink` | `--text` | `text-muted` | `--text-muted` |
| `border-line` | `--border` | `text-success/warning/danger` | `--success/…` |
| `rounded-shop` | `--radius` | `font-heading`, `font-body` | `--shop-font-heading/body` |

Tamil/Malayalam: when the language is `ta` or `ml`, ThemeService adds Noto Sans
Tamil/Malayalam as a fallback in the font stack and loads it, and the base CSS
increases line-height for those scripts.

---

## 6. Tenancy & shop resolution (host-anywhere)

The same build runs in two modes, chosen by env vars at deploy time (no code change):

| | **Separate mode** | **Shared mode** |
|---|---|---|
| `ANGADI_TENANCY_MODE` | `separate` | `shared` |
| Shops per deployment / DB | 1 | many |
| Shop chosen by | `ANGADI_SHOP_ID` | the request host (see below) |

**Resolution order in shared mode** ([shop-resolver.ts](src/app/core/config/shop-resolver.ts), pure + unit-tested):
1. Exact host in `ANGADI_DOMAIN_MAP` (`{"www.kaveri.in":"kaveri-silks"}`)
2. Subdomain of `ANGADI_BASE_DOMAIN` (`kaveri-silks.shops.example.com`)
3. Demo override `?shop=<slug>` (then remembered in an `angadi_shop` httpOnly cookie) — **only** if `ANGADI_ALLOW_SHOP_OVERRIDE=true`. Never enable for real shops.
4. `ANGADI_DEFAULT_SHOP_ID`
5. Otherwise: "Shop not found" page with HTTP 404.

(Batch 1 adds a `shop_domains` table lookup between steps 1 and 2, so new
domains can be added without redeploying.)

**Isolation in the database:** every shop-scoped table has a `shop_id` column,
every query filters by it, and **Row Level Security enforces it** (Batch 1). In
separate mode there is simply one shop row.

**Host-header protection:** Angular SSR only answers for hosts in
`ANGADI_ALLOWED_HOSTS` (comma-separated, wildcards like `*.shops.example.com`
allowed). Other hosts get HTTP 400. In shared mode, add every shop domain.

---

## 7. Hard rules (apply to every change)

1. **i18n is mandatory.** Any component that shows text gets keys in
   `src/i18n/en|ta|ml/<ns>.json` in the same change, and the namespace is registered in
   `src/i18n/index.ts`. `npm run check:i18n` (also run by `npm run build`) fails
   if a language is missing a file/key, has an empty value, or placeholders differ.
   Shop-specific text (name, address, …) comes from config `LocalizedText` via
   `LanguageService.text()`, not from translation files.
2. **Keep PROJECT_GUIDE.md current** in the same change as the code.
3. **No shop-specific values in code.** Colours, fonts, names, contacts, keys and
   shipping rules come from config; products and categories come from the database.
   Use token utilities (`bg-primary`, `text-ink`, …), never raw colours.
4. **Data access only through services** in `core/` (later `core/data/`), never
   from components, so the future Ionic app can reuse the services. Only `SupabaseService`
   creates a Supabase client.
5. **Every shop-scoped query filters by `shop_id`**, and RLS enforces it anyway.
6. **No secrets in the browser.** Only the Supabase anon key and the Razorpay
   *key id* may reach the client. Prices, totals and payment verification are
   always computed and checked server-side (Edge Functions).
7. **Money = integer paise** everywhere (DB, config, code).
8. **Payments get full security testing** (E2E + price/amount tampering, webhook
   forgery, auth bypass, IDOR) before they are called done.
9. **Ask, never assume.** If a requirement is unstated, ask the owner.
10. **Batches.** Work in the agreed batches, list files before generating, and never truncate a file.

---

## 8. i18n how-to

- Languages: `en` (fallback), `ta`, `ml`. A shop can restrict and order them via `i18n.enabledLanguages`.
- Language choice order: `angadi_lang` cookie → shop `defaultLanguage` → `en`.
  The cookie is read on the server too, so SSR renders the right language and hydration doesn't flip the text.
- Use in templates: `{{ 'common.language.label' | translate }}` (import `TranslatePipe`).
- **Add a namespace:** create `src/i18n/{en,ta,ml}/<ns>.json` → register the three
  loaders in `src/i18n/index.ts` → `npm run check:i18n`.
- Translations are bundled with the app (dynamic `import()`, one small chunk per
  namespace and language), not fetched over HTTP, so SSR needs no request back to itself.
- Tamil and Malayalam strings were written by the developer (AI) and **should be
  reviewed by a native speaker** before a real shop launches.

| Namespace | Used by |
|---|---|
| `common` | app shell (skip link, shop-not-found), language switcher |
| `home` | temporary Batch 0 home preview (replaced in Batch 2) |

---

## 9. Data model (implemented — live on the hosted project)

Files: [supabase/migrations/](supabase/migrations/) (tables → functions → RLS),
[supabase/seed.sql](supabase/seed.sql) (GENERATED by `npm run db:seed:build` from
`src/shops/*.json` + [supabase/seed/catalog.mjs](supabase/seed/catalog.mjs)).

**Conventions:** every shop-scoped table has `shop_id`. Children reference parents with
**composite foreign keys** `(shop_id, parent_id)`, so a row can never point at another
shop's data, even from the service role. Money is integer paise, and localized text is
jsonb `{en,ta,ml}`. RLS is enabled everywhere and privileges are granted minimally on top.

| Table | Purpose | Who can read | Who can write |
|---|---|---|---|
| `shops` | slug, status, public `config` jsonb | anyone (active shops) | operator only (admin settings via Edge Function, Batch 4) |
| `shop_domains` | domain → shop (shared mode) | anyone | operator |
| `shop_secrets` | Razorpay secret, webhook secret, WhatsApp creds | **service role only** | service role |
| `admin_users` | (shop, user, role owner/staff) | self / same-shop admins | operator (`grant_shop_admin`) |
| `customers` | auth user ↔ shop | self / shop admin | `ensure_customer()` RPC; self can update name/phone only |
| `addresses` | saved addresses (pincode validated) | owner / shop admin | owner |
| `categories`, `products`, `product_variants`, `product_images`, `inventory`, `banners` | catalog | anyone (active only) / shop admin | shop admin |
| `coupons` | discounts (`is_public` → shown on offers page) | public+active ones / shop admin | shop admin |
| `carts`, `cart_items` | server cart for signed-in customers | owner | owner |
| `orders`, `order_items`, `order_status_history` | orders (price snapshots; `total = subtotal − discount + shipping` enforced by the DB) | owner / shop admin | **service role only**; status via `admin_update_order_status()` |
| `payments` | Razorpay records | shop admin | service role only |
| `reviews` | ratings (verified delivered purchase only) | published / owner / admin | owner (content); admin (visibility) |
| `wishlists` | saved products | owner | owner |
| `otp_requests` | WhatsApp OTP log (rate limiting, shop routing) | service role only | service role |

**RPCs:** `ensure_customer(shop_slug)`, `is_shop_admin(shop_id)`, `my_customer_id(shop_id)`,
`has_purchased(product_id)`, `admin_update_order_status(order_id, status, note)` (allowed:
new→packing→shipped→delivered, cancel before shipping), `grant_shop_admin(slug, email, role)`
(operator only, from the SQL editor).

**Public catalog is readable by anyone by design.** It's the public storefront. Isolation
protects customer data, orders, payments, secrets and all writes.

---

## 10. Flows

### Request lifecycle (implemented)
```
Browser → Host (Vercel/Render/…) → server.ts
  → allowedHosts check (400 if not allowed)
  → resolveShop(host, ?shop, cookie, env) → slug | null
  → RuntimeConfig {shopSlug, tenancyMode, supabaseUrl, supabaseAnonKey}  (public only)
  → Angular SSR (REQUEST_CONTEXT)
      → ShopConfigService.init()  (server-only source, zod-validated, 404 if missing)
      → LanguageService.init()    (cookie / default) → ThemeService.apply()
      → render → HTML + TransferState
Browser hydrates → reads RuntimeConfig + ShopConfig from TransferState
```

### Checkout & payment (planned — Batch 3)
Client sends only cart item ids/qty/variant + coupon code + address + delivery
option → Edge Function `create-order` recomputes every price, discount, delivery
fee and total from the DB, creates the order (`pending_payment`) and a Razorpay
order using the shop's **server-side** secret → client opens Razorpay Checkout
with the shop's key id → Edge Function `verify-payment` checks the HMAC
signature and amount, then marks the order paid → `razorpay-webhook` (signature
verified) is the source of truth for late or failed events. Idempotent on
Razorpay ids.

---

## 11. Environment variables

All are read at **runtime** by `src/server.ts` (one build serves any shop).
See [.env.example](.env.example) for the documented template.

| Variable | Required | Purpose |
|---|---|---|
| `SUPABASE_URL` | yes (from Batch 1) | Supabase project URL |
| `SUPABASE_ANON_KEY` | yes (from Batch 1) | Public anon/publishable key — **never** the service-role key |
| `ANGADI_TENANCY_MODE` | no (`separate`) | `separate` or `shared` |
| `ANGADI_SHOP_ID` | separate mode | Shop slug served by this deployment |
| `ANGADI_DOMAIN_MAP` | no | Shared mode: JSON `{"domain":"slug"}` |
| `ANGADI_BASE_DOMAIN` | no | Shared mode: shops on `<slug>.<base>` |
| `ANGADI_DEFAULT_SHOP_ID` | no | Shared mode fallback shop |
| `ANGADI_ALLOW_SHOP_OVERRIDE` | no (`false`) | Allow `?shop=` switching (demo only) |
| `ANGADI_ALLOWED_HOSTS` | yes in prod | Hosts SSR may answer for |
| `PORT` | no (4000) | Port for the long-running Node server |

The local `.env` is set to **shared mode with the override on**, so both sample
shops can be viewed locally: `/?shop=kaveri-silks`, `/?shop=thottam-fresh`.
`.env` is git-ignored.

---

## 12. Commands

| Command | What it does |
|---|---|
| `npm install` | Install dependencies |
| `npm start` | Dev server with SSR at http://localhost:4200 (reads `.env`) |
| `npm run build` | i18n check + production build → `dist/angadi/{browser,server}` |
| `npm run serve:ssr` | Run the built SSR server (`PORT`, default 4000) |
| `npm test` | Unit tests once (Vitest) |
| `npm run test:watch` | Unit tests in watch mode |
| `npm run check:i18n` | Verify en/ta/ml translation files are in sync |
| `npm run test:db` | RLS / security tests against the real migrations (PGlite, no Docker) |
| `npm run db:seed:build` | Regenerate `supabase/seed.sql` from shop configs + catalog |
| `npm run db:bundle` | One-file SQL (`supabase/dist/apply-all.sql`) for the Dashboard SQL editor |
| `npm run db:push` | Push migrations + seed to the linked project (`npx supabase login` + `link` first) |
| `npm run check` | i18n + Angular tests + DB tests + build (run before every commit / PR) |

---

## 13. Tests

| Spec | Covers |
|---|---|
| `core/config/shop-resolver.spec.ts` | Both tenancy modes, domain map, subdomains, override gating, malicious slugs, fail-fast misconfig |
| `core/config/shop-config.schema.spec.ts` | Sample shops valid; rejects CSS/HTML injection, `javascript:`/`data:` URLs, foreign font/map hosts, extra (secret) fields, key/mode mismatch, non-integer paise |
| `core/theme/theme.service.spec.ts` | Token CSS output, Tamil/Malayalam font fallback, style-tag breakout stripped |
| `app.spec.ts` | Shell shows "shop not found" when no shop resolves |
| `scripts/check-i18n.mjs` | en/ta/ml key parity, empty values, placeholders, registry |

| `supabase/tests/rls.test.ts` (29) | As anon / customer A / customer B / admin of this shop / admin of another shop: catalog visibility, secrets & OTP log unreadable, IDOR on addresses/carts/orders, price & total tampering, cross-shop variant planting (composite FK), order-status rules, admin cross-shop isolation, verified-purchase reviews, review-visibility abuse, private coupons hidden |

The DB tests run the shipped migrations in PGlite (real Postgres compiled to WASM) with
Supabase's roles, `auth.uid()` and default grants reproduced in `supabase/tests/harness.ts`.
Batch 3 and Batch 5 add the payment E2E and attack suite.

---

## 13a. Setting up the Supabase project (owner action)

A hosted project already exists (`https://scvigyxnxzazyqikamfx.supabase.co`, region Tokyo).
1. Dashboard → **Connect** (or Project Settings → API keys) → copy the **anon / publishable** key.
2. Paste it into `.env` as `SUPABASE_ANON_KEY=`. Do **not** put the `service_role`/secret key in `.env`
   or share it in chat. It will only be stored as an Edge Function secret (Batch 3).
3. Batch 1 needs the Supabase CLI (`npx supabase`) linked to the project to push migrations.

**Status 2026-12-03:** CLI logged in and linked, anon key in the local `.env`, and migrations + seed
pushed (verified over the REST API: 16 public products, 2 public coupons, secrets/orders denied).
`supabase/config.jsonc` (CLI 3.5 format) enables phone auth and the `send_sms` hook for local
use. **The hosted project's Auth settings (phone provider, Send SMS hook, site URL) are set in the
Dashboard later, not pushed from this file.** `supabase/.env` holds a random local-only hook secret
and is git-ignored.

---

## 14. Onboarding a new shop

### Shared mode (many shops, one deployment)
1. Create the shop config (Batch 0: `src/shops/<slug>.json` + a registry line in
   `src/shops/index.ts`; Batch 1+: insert a row into `shops` with the config JSON, with no code change).
2. Upload logo/favicon (Batch 0: `public/shops/<slug>/`; Batch 1+: Supabase Storage).
3. Add the domain: append to `ANGADI_DOMAIN_MAP` (or a `shop_domains` row in Batch 1+),
   add it to `ANGADI_ALLOWED_HOSTS`, and point the DNS + host custom domain to the deployment.
4. Create the owner's admin account (Batch 4 flow) and seed categories/products.
5. Store the owner's Razorpay key id in config and the secret server-side (Batch 3).

### Separate mode (one shop per deployment)
1. New Supabase project → run migrations + seed (Batch 1 commands).
2. Same config + assets as above.
3. New deployment of the same repo with `ANGADI_TENANCY_MODE=separate`,
   `ANGADI_SHOP_ID=<slug>`, the new project's `SUPABASE_URL`/`SUPABASE_ANON_KEY`, and
   `ANGADI_ALLOWED_HOSTS=<domain>`.

---

## 15. Deployment (summary — full guide in Batch 5)

- **Vercel (primary):** import the repo and Vercel detects Angular SSR (the `reqHandler`
  export in `src/server.ts`). Set the env vars from §11 in Project Settings. Add custom
  domains. One project per shop (separate mode) or one project with many domains (shared mode).
- **Render / VPS / Docker:** build `npm ci && npm run build` and start `npm run serve:ssr` (honours `PORT`).
- **Others (Netlify, Cloudflare, …):** use `reqHandler` with the host's Node adapter (to be documented in Batch 5).
- **Supabase:** hosted or self-hosted. Only portable Postgres/Supabase features are used.

---

## 16. Security notes (so far)

- Shop config is zod-validated with strict allow-lists before any value reaches
  `<style>`/`<link>`/meta tags. ThemeService also strips unsafe characters (defence in depth).
- Host-header allow-list (`ANGADI_ALLOWED_HOSTS`), shop slug allow-list regex, and a
  shop override that is off by default.
- Baseline headers: `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`,
  `Permissions-Policy`, and no `X-Powered-By`. CSP comes in Batch 5 once the Razorpay origins are final.
- Supabase auth sessions are stored per shop (`angadi-auth-<slug>`), and server-side clients never persist sessions.
- Known demo-mode quirk: with the override on, `?shop=<unknown>` sets the cookie and the next
  visit shows 404 until another `?shop=` is used. This only applies to the showcase, never to real shops.

---

## 17. Open questions for the owner

- Supabase region: the project is in **Tokyo**. **Mumbai (ap-south-1)** is much closer to
  Tamil Nadu/Kerala customers. Since the project is empty, recreating it there now costs nothing.
- Native-speaker review of the Tamil and Malayalam strings before the first real shop launches.
