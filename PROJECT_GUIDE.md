# Angadi — Project Guide

> **Read this first.** This file is the single source of truth for the Angadi
> project. Any engineer or AI agent on a fresh machine should be able to pick
> the project up from this file alone. **It is updated in the same change as
> every code change.**

_Last updated: 2026-12-03 — Layout Layer done: all six skins A–F built and verified. Next: missing-basics audit (wishlist, filters, SEO, policy pages, coupon entry), then Batch 3._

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
| **1 — Data & services** | SQL schema + RLS + RPCs + seed (live on the hosted project); DB-backed config source + `shop_domains` lookup; Edge Functions `whatsapp-otp-request` + `auth-send-sms-hook`; shared pricing/phone modules; TS models + mappers; `CatalogService`, `OrderService`, `AuthService` (email+password and WhatsApp OTP), `CartService`; route guards; server render modes | ✅ **Done** (Edge Functions deployed, Send SMS hook + secrets set — see §13a) |
| **L — Layout Layer** | Swappable storefront skins (§5a): Step 1 infra (TenantConfig adapter, preset registry, headless stores, 6 demo brands, Demo Layout Switcher) → layouts A, C, F → B, D, E | ✅ |
| 2 — Storefront browsing | Layout/header/footer, home, listing (search/filter/sort), product detail | ⏳ |
| 3 — Cart/checkout/account | Cart, checkout + Razorpay Edge Functions, order confirmation, account pages; **+ Cash on Delivery, order notifications (WhatsApp/email)** (GST invoice PDF moved to Batch 4, with admin) | ✅ **Deployed 2026-12-04** (migrations, Edge Functions, `ALLOWED_ORIGINS`, password policy). COD works on all demo shops; online payment needs each shop's Razorpay keys (§13a "Checkout setup" step 3–4) |
| 4 — Admin | Admin layout, dashboard, products (incl. photo upload), orders, categories, coupons, banners, settings; **+ refunds (manual or Razorpay, per plan), GST invoices, staff, per-shop plan limits** | ✅ **Deployed 2026-12-04** — needs an owner granted per shop (§13a "Admin setup" step 3) |
| 4b — Stock sync + loose items | Loose items (one stock in g/ml, sold in packs), billing codes + barcodes, stock upload from any billing software's Excel/CSV export, stock-sync API + device keys for sync agents / vendors (§10 "Stock sync") | ✅ **Deployed** (2026-12-04). Windows sync agent (PowerShell, no certificate — [docs/SYNC_AGENT.md](docs/SYNC_AGENT.md)) built and tested locally; Tally mode beta |
| 5 — Reskin + security + deploy | Theme polish, full payment E2E + vulnerability + attack testing, deploy guides | ⏳ |

**Verified at end of Batch 0:** `npm run check:i18n` ✅ · `npm test` (28 tests) ✅ ·
`npm run build` ✅ · SSR smoke test (both shops, language cookie, 404 for
unknown shop, 400 for forged Host header, security headers, no secrets in HTML) ✅.

**Verified at end of Batch 1:** `npm test` (50) ✅ · `npm run test:db` (29 RLS + 48 Edge Function
logic = 77) ✅ · `npm run build` ✅ · live seed re-applied (configs carry `layout`/`features`/
`serviceablePincodes`; 16 public products) ✅ · SSR smoke test with `ANGADI_CONFIG_SOURCE=database`
(Kaveri → Tamil, Thottam via `?shop=` → Malayalam, unknown shop → 404) ✅.

**Verified at end of Layout Step 1:** `npm test` (84) ✅ · `npm run test:db` (77) ✅ · `npm run check:i18n`
(3 namespaces) ✅ · `npm run build` ✅ · live seed re-applied (8 shops, 91 products, 110 images, 46 categories) ✅ ·
SSR smoke test of all 8 shops (home, `/products`, `/products/<slug>` → 200 with the right `<title>`;
unknown product → 404; search filters; Kaveri renders Tamil, Thottam Malayalam; switcher present) ✅ ·
headless-Chrome screenshots checked (hero photo, equal-height cards, ₹ prices, Tamil detail page) ✅.

**Verified at end of the Layout Layer (all six skins):** `npm test` (94) ✅ · `npm run test:db` (77) ✅ ·
`npm run check:i18n` (9 namespaces: storefront + skinA–skinF …) ✅ · `npm run build` ✅ · SSR smoke test of all
8 shops (home, `/products`, a product page → 200; unknown product → 404) ✅ · headless-Chrome screenshots of
every skin compared with its prototype ✅. The registry test checks each preset in its own test (120 s each:
the first dynamic import compiles the skin in the test runner).

**Loading performance (2026-12-03):** the browser's first download is **≈ 480 kB raw / 116 kB gzipped**
(`main.js` 379 kB / 105 kB + stylesheet 101 kB / 11.5 kB), down from 708 kB / 165 kB. What keeps it small:
- **Every page and every layout is lazy.** Routes use `loadComponent`; each skin is its own chunk picked by
  `layout.preset`, so a shop downloads only its own layout (10–25 kB) and never the other five.
- **`supabase-js` is loaded on demand.** `SupabaseService.db()` returns `Promise<SupabaseClient>` and
  imports the library on first use (≈ 50 kB gzipped chunk). The first page renders from SSR data
  (TransferState), and the library downloads in parallel for the session/cart restore — never blocking render.
  Always use `await this.supabase.db()`; there is no synchronous client.
- **Translations:** only the visitor's language is loaded, and of the per-layout namespaces only the shop's
  own (`SKIN_NAMESPACE_BY_PRESET` in `src/i18n/index.ts`; `BundledTranslateLoader` passes the preset).
- **Images:** `NgOptimizedImage` everywhere (`app-product-image`): lazy below the fold, `srcset` + `sizes`,
  `priority` (preload) for the hero/LCP image only; Unsplash URLs are resized and served as AVIF/WebP by the
  image loader. Owner-uploaded photos (Supabase Storage) are served as-is → resize/compress on upload in the
  Batch 4 admin editor (Supabase image transforms need a paid plan).
- **Not in the browser bundle at all:** zod (config is validated on the server only), GSAP (inside the skin
  chunks that animate), Lucide icons (per component).
- **Budget:** the initial-bundle warning budget is 550 kB, so regressions show up in `ng build`.

**Per-client loading ("one client uses one layout — do the other five slow it down?"):** no — see above.
Dropping the other five from a per-client build would save only ~3–5 kB of CSS and would cost the one-config
layout switch (a rebuild per change), so we keep one build. Possible later (Batch 5): per-skin CSS, incremental
hydration (`@defer (hydrate on viewport)`) for below-the-fold sections, CDN caching of SSR HTML.

**Known gaps:** Kaveri Silks and Thottam Fresh still use placeholder product images, and the GreenBasket
"Full Cream Milk" photo shows a real brand logo — the owner replaces these through the app (admin product
editor, Batch 4); variant option *names* (e.g. "Length") are product data and are not translated yet;
`?lang=` does not switch language (the cookie does).

**Deliberate differences from the prototypes** (no matching data, or the spec says otherwise):
- A: stars hidden when a product has no reviews.
- B: radius comes from the shop config (0 for Maison Noir); the photo strip is topped up with related photos.
- C: category tabs instead of pills; the stepper shows the real cart quantity; bulk panel only with
  `features.bulkQuote`; no wishlist heart (wishlist comes with the missing-basics audit).
- D: hero uses the product photo (no cut-out render in the data); the story section is light (spec);
  callouts/cards use the product's own features instead of placeholder labels.
- E: no carousel dots / decorative icon rail; preference tiles show product photos; trust cards use factual text.
- F: extras = cheapest single-variant products from other categories (no add-on data model yet); OSM tiles
  need network access.

**Usability pass (owner feedback, 2026-12-03) — one layout at a time:**
- **A (Meridian Mart) ✅:** content width 1536 px (`max-w-screen-2xl`, footer `wide`), Featured row stretches to
  fill, card photos fill the frame (cover), heart on every card + detail, card button becomes **− n in cart +**
  (capped at stock, max 99) once added, detail shows "n in cart · View cart", header wishlist badge + live search
  suggestions (desktop + mobile).
- **B (Maison Noir) ✅:** the home filter panel is now also on the product list (left column, sticky; "Browse"
  toggle on phones) and reflects the active filters (ticked category, radio-style sort, current search, "Clear
  filters"); new **price range** (₹ min/max → URL `?min=&max=`, removable chip above the grid); panel + header search
  have live suggestions; header shows Home · All products · top 3 categories (active one underlined) and a wishlist
  badge, full width to line up with the panel; cards have a heart and the in-cart stepper; detail has a heart and
  "n in cart · View cart". `BProductCard.quickViewEnabled` (default false) — without a quick-view host (wishlist
  page) "Quick view" opens the product page, so no dead buttons.
- **C (GreenBasket / Thottam Fresh) ✅:** the left nav rail **expands and collapses** — toggle at the top
  (`aria-expanded`), w-14 icons + tooltips ⇄ w-56 icons + labels, choice remembered per shop in localStorage
  (`angadi-c-rail:<shopId>`, read after first render so SSR/hydration start collapsed); the rail also links to the
  wishlist (badge). Header search has live suggestions and a wishlist badge; cards have a heart (the inline cart
  stepper was already there); the list has a compact **Price ₹ min – max · Go** row with removable search/price
  chips; detail has a heart beside Add to cart and "n in your cart · View cart". C's card is registered as
  `LayoutSkin.card`, so the wishlist page uses it.
- **Price range (all skins can use it):** `CatalogQuery.min/max` in whole rupees (`parseRupees`, swapped if
  reversed, max ₹1 crore), `CatalogStore.setPriceRange()`, passed to `listProducts` as paise.
- Client-only routes (`RenderMode.Client`) get **no** per-request RuntimeConfig, so they would show
  "Shop not found". That is why **every** route (account and checkout too) is server-rendered — see §10 Render modes.

**Shared follow-ups suggested by the layout work:** quantity-stepper tone for dark sections, one shared
scroll-lock for overlays, an add-on (extras) data model for F, router `anchorScrolling` (E handles `#plans`
itself), per-shipping-option free-delivery threshold.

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
| Server logic | Supabase Edge Functions (Deno): WhatsApp OTP (Batch 1), payments (Batch 3) | — |
| Payments | Razorpay (test mode), UPI + cards, per-shop keys | — |
| Unit tests | Vitest via `@angular/build:unit-test` (jsdom) | 5.x |
| Hosting | Supabase (backend) + **Vercel (primary)** / Render / any Node host (SSR) | — |
| Node | ≥ 22.12 (developed on 26.13) | — |

### Decisions taken with the owner (Batch 0)
- **Added to the plan (2026-12-03, owner):** Cash on Delivery, GST invoice PDF (needs each shop's GSTIN in
  config), order notifications (WhatsApp/email to customer and owner, reusing the WhatsApp sender), and
  cancel / return requests with owner approval + Razorpay refund. Placed in Batches 3–4 above.
- **Order of work (2026-12-03, owner):** finish all six layouts first, then audit the whole flow against a
  normal e-commerce site and implement the missing basics (candidates: wishlist, price/stock filters, SEO
  structured data + sitemap, policy pages required by Razorpay, coupon entry in the cart). Product photos for
  Kaveri/Thottam will be replaced by the owner through the app (admin product editor, Batch 4).
- **Sample shops:** several — `kaveri-silks` (clothing, Kanchipuram, default Tamil) and
  `thottam-fresh` (grocery, Kochi, default Malayalam). Both are made-up demo shops.
- **Admin:** same Angular app under `/admin` (lazy-loaded, role-guarded), not a separate app.
- **Supabase:** hosted project (no local Docker). Project URL is in `.env`.
- **Primary deploy target:** Vercel (code stays host-agnostic).
- **Customer login (2026-12-03):** both **email + password** and **WhatsApp OTP** are built; each shop
  turns them on/off in its config (`auth.methods`), per client requirement. Guest checkout is also a
  per-shop flag (`auth.guestCheckout`). Admins always sign in with email + password.
- **Layout Layer (2026-12-03):** backend first (Batch 1 finished before any layout work);
  keep all **8 shops** (Kaveri, Thottam + 6 demo brands); all prices in **₹ INR** (paise);
  demo brands are **seeded into Supabase** like real shops (only layout-only extras stay mock);
  **Kaveri Silks → B `modern-editorial`**, **Thottam Fresh → C `compact-catalog`**. The layout
  layer reads the existing `ShopConfig` through a `TenantConfig` adapter, so there is one source of truth.
- **Demo Layout Switcher (2026-12-03):** picking a layout **jumps to the demo brand** that uses it
  (`/?shop=<slug>`), so the colours, fonts and products always match the layout. Demo brand product data
  is **English only** (UI chrome is still translated; Kaveri/Thottam data stays trilingual).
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
├── vitest.node.config.mjs    ← Node test runner for supabase/tests + supabase/functions
├── scripts/
│   ├── check-i18n.mjs        ← fails if en/ta/ml keys differ (runs before every build)
│   ├── build-seed.mjs        ← generates supabase/seed.sql
│   └── bundle-sql.mjs        ← one-file SQL for the Dashboard SQL editor
├── supabase/
│   ├── config.jsonc          ← CLI 3.5 config (phone auth, send_sms hook, functions — LOCAL stack)
│   ├── migrations/           ← tables → functions → RLS
│   ├── seed/catalog.mjs      ← demo catalog source (Kaveri, Thottam + demo-brands.mjs); seed.sql is generated from it
│   ├── seed/demo-brands.mjs  ← the 6 demo brands' categories, products (Unsplash photos), coupons, banners
│   ├── tests/                ← PGlite harness + RLS/attack tests
│   └── functions/
│       ├── _shared/          ← dependency-free TS shared with Angular: pricing.ts, phone.ts;
│       │                       plus otp.ts, whatsapp.ts, http.ts (+ tests)
│       ├── whatsapp-otp-request/ ← validates + rate-limits an OTP request, records it
│       └── auth-send-sms-hook/   ← Supabase Auth "Send SMS" hook → WhatsApp delivery
├── public/
│   ├── shops/<slug>/         ← per-shop static assets (logo.svg, favicon.svg, …) for all 8 shops
│   └── sync-agent/           ← Windows stock sync agent (angadi-sync / install / uninstall .ps1), downloaded from Admin → Stock sync
├── tools/sync-agent-tests/   ← `npm run test:agent`: PowerShell tests + Python mock server / .xlsx fixture
├── docs/                     ← STOCK_SYNC_API.md (integrators), SYNC_AGENT.md (shop setup), TECHNICAL_AND_SECURITY_OVERVIEW.md
└── src/
    ├── server.ts             ← Express SSR server: env → shop resolution → runtime config
    ├── main.ts / main.server.ts / index.html / styles.css
    ├── shops/                ← file-based shop configs (server-only)
    │   ├── index.ts          ← registry + FileShopConfigSource
    │   ├── kaveri-silks.json, thottam-fresh.json         ← real-style sample shops
    │   └── meridian-mart, maison-noir, greenbasket, brewhaus, cratecraft, quickbite .json ← demo brands A–F
    ├── i18n/
    │   ├── index.ts          ← namespace registry (every namespace × 3 languages)
    │   ├── en/<ns>.json
    │   ├── ta/<ns>.json
    │   └── ml/<ns>.json
    └── app/
        ├── app.ts / app.config.ts / app.config.server.ts / app.routes*.ts
        ├── core/             ← singletons, no UI
        │   ├── config/       ← schema, model, resolver, runtime config, service, config sources
        │   │                   (file + Supabase REST, server-only)
        │   ├── i18n/         ← translate loader, LanguageService
        │   ├── theme/        ← ThemeService (CSS tokens, fonts, favicon, meta)
        │   ├── supabase/     ← SupabaseService (the only place a client is created)
        │   ├── models/       ← catalog.ts, commerce.ts (UI-facing types)
        │   ├── data/         ← mappers.ts (DB row → model), CatalogService, OrderService
        │   ├── auth/         ← AuthService (email+password, WhatsApp OTP), guards.ts
        │   ├── cart/         ← cart-lines.ts (pure), CartService (guest localStorage / server cart)
        │   ├── tenant/       ← TenantConfig adapter (ShopConfig → spec-shaped config) + service
        │   ├── stores/       ← headless CatalogStore, CartStore, CheckoutStore, SsrDataCache,
        │   │                   catalog-query.ts, checkout-rules.ts, variant-selection.ts (pure helpers)
        │   └── images/       ← angadiImageLoader (NgOptimizedImage loader)
        ├── layouts/          ← the Layout Layer (§5a)
        │   ├── layout-registry.ts ← preset → lazy skin; layout.service.ts
        │   ├── shell/        ← StorefrontShell (NgComponentOutlet header/footer + router-outlet)
        │   ├── base/         ← base skin (fallback for every preset until its own skin exists)
        │   └── demo-switcher/← floating Demo Layout Switcher (runtime flag)
        ├── shared/           ← components (product-image, rating-stars, quantity-stepper, language-switcher),
        │                       pipes (money, localize), motion/reveal.directive, navigation/app-href.directive
        └── features/
            ├── storefront/pages/ ← home, product-list, product-detail (load data, render the skin's page)
            └── admin/        ← shop-owner dashboard under /admin (Batch 4)
```

Angular code imports `supabase/functions/_shared/pricing.ts` and `phone.ts` directly, so the
cart and the (Batch 3) checkout Edge Function compute totals with **the same code**. Keep those
two files dependency-free (no Deno or Angular imports).

---

## 5. Per-shop config (the reskin system)

Everything that differs per shop lives in **one validated config object** plus
the shop's database rows. Components **never** hard-code shop details, colours
or fonts.

- **Schema:** [src/app/core/config/shop-config.schema.ts](src/app/core/config/shop-config.schema.ts) (zod, strict — unknown keys are rejected).
- **Types:** [src/app/core/config/shop-config.model.ts](src/app/core/config/shop-config.model.ts) (derived from the schema).
- **Samples:** [src/shops/kaveri-silks.json](src/shops/kaveri-silks.json), [src/shops/thottam-fresh.json](src/shops/thottam-fresh.json),
  plus the six demo brands in [src/shops/](src/shops/) (one per layout preset; a schema test checks they cover each preset exactly once).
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
| `theme.radius` | CSS length | e.g. `0.75rem`. Cards and panels. |
| `theme.buttonRadius?` | CSS length | Buttons/pills; defaults to `theme.radius`. `9999px` = pill buttons (QuickBite, Brewhaus). Allowed: `0` or a number with `px`/`rem`/`em`. |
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
| `shipping.options[]` | `{id, label, description?, fee, freeAboveThreshold, etaDays:{min,max}}` | Delivery choices shown at checkout. Ids unique; `min ≤ max`. |
| `shipping.serviceablePincodes` | array of pincode prefixes (`"682"`, 3–6 digits) or `null` | `null` = delivers everywhere. Required when `features.deliveryZoneCheck` is on. |
| `layout.preset` | `classic-retail` · `modern-editorial` · `compact-catalog` · `single-product-d2c` · `subscription-service` · `hyperlocal-quick-commerce` | Which storefront skin (§5a). |
| `features.reviews`, `.wishlist`, `.bulkQuote`, `.deliveryZoneCheck` | booleans | Optional storefront features per shop. |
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

**Config source (`ANGADI_CONFIG_SOURCE`):** `file` reads `src/shops/*.json` (no DB needed, handy
for UI work); `database` reads the `shops` row over Supabase REST (anon key, RLS: active shops
only), validates it with zod and caches it for 60 s per server instance. In `database` mode the
shop's DB `id` is also known, and data services need it (`ShopConfigService.requireShopId()`).
**After editing a JSON config, run `npm run db:seed:build` and re-apply the seed** (§12), or the DB
copy goes stale.

## 5a. Storefront layout presets (Layout Layer)

Each shop picks one skin with `layout.preset`. All skins use the same data services and stores,
and only the presentation differs.

| Preset | Prototype | Shops |
|---|---|---|
| `classic-retail` | A | Meridian Mart (demo) |
| `modern-editorial` | B | Maison Noir (demo), **Kaveri Silks** |
| `compact-catalog` | C | GreenBasket (demo), **Thottam Fresh** |
| `single-product-d2c` | D | Brewhaus (demo) |
| `subscription-service` | E | CrateCraft (demo) |
| `hyperlocal-quick-commerce` | F | QuickBite (demo) |

**Switching layout = one config change.** Set `layout.preset` in the shop's config (the `shops.config`
row in database mode — picked up within ~60 s — or `src/shops/<slug>.json` in file mode). The shop keeps
its own colours, fonts, radius, logo, products and categories; only the presentation changes. No code
change, no redeploy.

All six presets have their own skin in `src/app/layouts/<preset>/` (one folder per layout, prefix
`a-`…`f-` on the files). The neutral `base` skin is only the fallback for an unknown preset.

| Layout | Folder | What makes it different |
|---|---|---|
| A | `classic-retail/` | Navy two-row header (pill search, category mega-menu), category tree + promo carousel with discount badge, dense 4-col cards with full-width "Add to cart", tabbed detail (Description / Specs tables / Reviews) |
| B | `modern-editorial/` | Minimal sticky header (search overlay, menu panel), filter panel + full-bleed hero, 3-col portrait cards with hover photo swap + Quick view overlay, dark editorial detail with photo strip, collage and accordions |
| C | `compact-catalog/` | Green header with SKU search + category pills, icon nav rail, 5-col compact cards with inline stock stepper and stock alerts, green specification detail with feature checklist, print-to-PDF product sheet and WhatsApp quick/bulk order (when `features.bulkQuote`) or pincode check |
| D | `single-product-d2c/` | Cinematic dark hero, interactive story hotspots, list page = bundle comparison ("VS"), detail with image showcase cards and a tilt/zoom viewer |
| E | `subscription-service/` | "How it works" stepper + plan cards, list page = Build-your-box configurator (crate, frequency, item preferences saved as the cart-line note), detail with data-driven FAQ, delivery-schedule calendar and trust badges |
| F | `hyperlocal-quick-commerce/` | "Deliver to your location" pincode hero, category bubbles, ETA pills from shipping options, OpenStreetMap strip; two-pane list with category scroll-spy; detail = modifier drawer over the dimmed list (options, extras/sides as real cart lines, special notes) |

**No shop-specific copy in skins.** Feature bullets, hotspots, FAQ answers, spec tables and trust badges
are derived from product/config data (`toFeatureList`, variants, shipping, contact) — never typed into code.

### TenantConfig adapter
[core/tenant/tenant-config.ts](src/app/core/tenant/tenant-config.ts) turns the validated `ShopConfig` into the
spec-shaped `TenantConfig` (`id, slug, name, tagline, logo_url, primary_color, accent_color, bg_color,
surface_color, font_heading, font_body, radius_card, radius_button, layout.preset, features, currency,
locale`). It is a **pure function** (`toTenantConfig(config, shopId, lang)`) and `TenantConfigService`
exposes it as signals (`config`, `preset`, `features`). ShopConfig stays the only source of truth.

### Preset registry + shell
- [layouts/layout-registry.ts](src/app/layouts/layout-registry.ts): `LAYOUT_REGISTRY` maps each preset to a
  lazy `() => import(...)` that returns a `LayoutSkin` `{ id, header, footer, home, list, detail, listPageSize }`.
  `loadSkin()` falls back to `base` for unknown or missing presets (own-property check, so `toString` etc.
  can't be abused).
- `LayoutService.init()` runs in the app initializer after the config is loaded, so the skin is known
  before the first render (SSR and hydration render the same skin).
- `StorefrontShellComponent` renders `skin.header` / `skin.footer` with `NgComponentOutlet` around the
  router outlet. Pages (`home`, `product-list`, `product-detail`) load data, then render `skin.home/list/detail`.
  **No `@if (preset === …)` anywhere.**
- `LayoutSkin.detailLoadsList` (Layout F): the detail route also loads the product list, because F shows
  the list dimmed behind its modifier drawer.
- **Add a preset skin:** add the preset to the schema enum, create `src/app/layouts/<preset>/` with an
  `index.ts` exporting a `LayoutSkin`, add its registry entry, and create its own i18n namespace
  `src/i18n/{en,ta,ml}/skin-<x>.json` registered in `src/i18n/index.ts` as `skin<X>` (keys `skin<X>.…`).
  Shared words (cart, product, list, sort…) stay in `storefront`.

### Headless stores ([core/stores/](src/app/core/stores/))
Skins only **read signals and call intents**. They never fetch data or touch Supabase.
- **CatalogStore:** categories / category tree, banners, featured, new arrivals, list query + page +
  products, active product + reviews + related, each with a `…State` (`loading`/`ready`/`error`/`not_found`).
  Intents (`search`, `selectCategory`, `setSort`, `goToPage`, `clearFilters`) **only update the URL**.
  The page component reacts to the URL, so back/forward and shared links work.
- **CartStore:** facade over `CartService` plus UI state (drawer open, busy variant, "just added" for 2.5 s,
  last error). `quickAdd(product)` returns `added` / `needs_options` (go to detail) / `unavailable` / `error`.
- **ProductPurchase** (`createProductPurchase(productSignal)`): the buy box for one product — option
  selection → variant → price / compare-at / discount, stock text and tone, gallery order, quantity
  (clamped to stock), add to cart (+ optional note). Every skin's detail page, B's quick view and F's drawer
  use it, so buying behaves identically in every layout.
- **CatalogStore.ensureProducts(slugs)** → `details()`: full products for overlays and comparisons (B quick
  view, D bundle comparison, E plan cards). SSR-cached and restored on hydration like every other load.
- **Cart notes:** `CartStore.notes` — a plain-text note per cart line (F special notes, E box preferences),
  max 300 chars, control characters stripped, kept in `localStorage` per shop; sent with the order in Batch 3.
- **Search (all skins):** `searchTerms()` splits the query into words (max 5, simple English plural dropped,
  1-letter words ignored); **every** word must match the product text **or** the name of the product's category
  (any language, incl. sub-categories) — so "mobile" finds "Mobiles & Tablets", "noise cancelling" finds
  "Noise-Cancelling". URL param is `?q=`. `CatalogStore.suggest(term)` returns up to 6 live suggestions.
- **WishlistStore** (`core/stores/wishlist.store.ts`): saved product slugs per shop in `localStorage`
  (`angadi-wishlist:<shop>`, max 60, validated by `cleanWishlist`), read after the first render so hydration
  matches the server; `toggle/has/remove`, `loadProducts()` via `listProducts({ slugs })`. Route **`/wishlist`**
  (server-rendered shell + skeleton, `noindex`) shows them with the skin's own card (`LayoutSkin.card`, base card
  fallback). Batch 3 syncs it to the customer account. `CatalogStore.ensureCategories()` fills the menus on pages
  without catalog data.
- **CheckoutStore:** the shared checkout for every skin (§10 Checkout & payment): address + validation +
  pincode check, saved addresses, delivery option + IST slots, coupon, server preview of the totals, payment
  choice (online / COD), `placeOrder()` → `create-order`, Razorpay Checkout, `verify-payment`, guest order tokens.
- **SsrDataCache:** on the server, `get(key, load)` registers a `PendingTask` and stores the result in
  `TransferState`. In the browser, the stores call `take(key)` **synchronously** before the first render,
  so hydration sees the same data and nothing is fetched twice.

### Shared building blocks
- `app-product-image`: fixed aspect-ratio box, shimmer skeleton + fade (only after hydration),
  `NgOptimizedImage` with **`angadiImageLoader`** (Unsplash URLs get `w`/`q`/`auto=format`; `/path` and
  other `https://` pass through; anything else is dropped). The box is `relative` unless the caller
  passes its own position (e.g. a hero's `absolute inset-0`).
- Pipes: `money` (paise → `₹1,299`, Latin digits in every language), `localize` (LocalizedText → current language).
- `appReveal` directive (GSAP, lazy-loaded, IntersectionObserver, off for `prefers-reduced-motion`).
- `a[appHref]`: internal links use the router, `https://` opens in a new tab, anything else gets no `href`.
- `layouts/shared/`: `SkinFooterComponent` (tone `light` / `canvas` / `dark`; `flush` drops the top margin when
  the page ends in a full-bleed band), list parts (pagination, sort,
  empty state, list title), `createCarousel()` (autoplay pauses on hover/focus, off for reduced motion,
  SSR renders slide 1), `ProductNotFoundComponent`, and **`AccountPromptStore.open(mode)`**: every skin's
  Log in / Sign up / Account button goes to the shared pages `/account/login` (`?mode=signup`) or `/account`.
- `layouts/shared/search-suggest.component.ts`: drop-in live suggestions for any skin's search form
  (`<app-search-suggest [input]="q" />` inside a `relative` form): WAI-ARIA combobox (↑/↓, Enter, Esc,
  `aria-activedescendant`), photo + name + price, "See all results" submits the skin's form.
- `layouts/shared/wishlist-button.component.ts`: heart toggle (`aria-pressed`, named label); the skin passes
  `buttonClass`. State styling sits on a wrapper span because the Lucide directive owns the `<svg>` class.
- `core/stores/product-facts.ts`: `toFeatureList()`, `firstSentence()`, `restAfterFirstSentence()` — pure,
  tested helpers that turn description text into bullets/subtitles. A comma list is split only when every item
  has 2+ words, so prose like "Flat, honest sound" stays one bullet.
- **Icons: Lucide only**, via `@lucide/angular` (the `lucide-angular` package doesn't support Angular 22).
  `provideLucideConfig` is in the **shell's** providers, not `app.config`, so the icon library stays out of
  the initial bundle. Lucide has no brand icons, so social links use text labels.

### Demo brands + Demo Layout Switcher
- Six demo brands (table above) are real shops in the DB, seeded from
  [supabase/seed/demo-brands.mjs](supabase/seed/demo-brands.mjs): 75 products with **Unsplash** photos
  (Unsplash License: free to use, no attribution required; every photo was checked and photos showing
  real brand logos were left out), coupons and banners. Their product data is English only.
- The switcher (`layouts/demo-switcher/`) is a floating pill that shows the current preset letter. Its panel
  lists presets A–F, each with the shops that use it (read from the `shops` table, **no hard-coded
  slugs**), and links to `/?shop=<slug>`, plus quick links to the home, list and detail pages.
- It is shown only when **`ANGADI_DEMO_SWITCHER=true`** (runtime env, default `false`). It also needs
  `ANGADI_ALLOW_SHOP_OVERRIDE=true` for the links to switch shops. **Never enable either for a real shop.**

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
| `rounded-shop`, `rounded-card` | `--radius` | `font-heading`, `font-body` | `--shop-font-heading/body` |
| `rounded-btn` | `--radius-button` | `.skeleton`, `.no-scrollbar` | shimmer placeholder, hidden scrollbar |

ThemeService also writes the spec's token names (`--color-primary`, `--color-accent`, `--color-bg`,
`--color-surface`, `--radius-card`, `--radius-btn`, `--font-heading`, `--font-body`) so layout code
written against the spec works unchanged. Global keyframes: `angadi-slide-in`, `angadi-shimmer`.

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
2. Exact host in the `shop_domains` table (only with `ANGADI_CONFIG_SOURCE=database`; cached 60 s), so
   new domains can be added without redeploying
3. Subdomain of `ANGADI_BASE_DOMAIN` (`kaveri-silks.shops.example.com`)
4. Demo override `?shop=<slug>` (then remembered in an `angadi_shop` httpOnly cookie) — **only** if `ANGADI_ALLOW_SHOP_OVERRIDE=true`. Never enable for real shops.
5. `ANGADI_DEFAULT_SHOP_ID`
6. Otherwise: "Shop not found" page with HTTP 404.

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
   **Owner decision 2026-12-04 — product first, language later:** new features ship with English text,
   copied into `ta`/`ml` as placeholders (so the checker passes); a later language pass translates them.
   Untranslated namespaces/keys are listed in §17.
2. **Keep PROJECT_GUIDE.md current** in the same change as the code.
3. **No shop-specific values in code.** Colours, fonts, names, contacts, keys and
   shipping rules come from config; products and categories come from the database.
   Use token utilities (`bg-primary`, `text-ink`, …), never raw colours.
4. **Data access only through services** in `core/` (later `core/data/`), never
   from components, so the future Ionic app can reuse the services. Only `SupabaseService`
   creates a Supabase client (`await this.supabase.db()` — loaded on demand, see "Loading performance").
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
| `storefront` | header, footer, cart drawer, home, product list, product detail, product card, states |
| `demo` | Demo Layout Switcher (preset names, page links) |

Services return **error codes**, not text (for example `AuthService` returns `INVALID_CREDENTIALS`,
`RATE_LIMITED`, `INVALID_CODE`, `NOT_AVAILABLE`, …). Components translate the code with i18n keys, so
the services stay UI- and language-free.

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

### Storefront engagement features (2026-12-06, all six skins)
- **Floating WhatsApp button** (shell; from `contact.whatsapp`; product name + link on product pages; hidden on
  checkout / admin / when no number). **Share** on every product page (`navigator.share`, else WhatsApp + copy link).
- **Wishlist**: `features.wishlist` is respected (hearts, badges, nav and `/wishlist` via `wishlistEnabledGuard`);
  signed-in customers' wishlists live in the `wishlists` table — on sign-in the device list is merged in and cleared;
  guests keep localStorage (`WishlistService`, `mergeWishlists`).
- **Cart drawer**: free-delivery progress bar (`freeDeliveryProgress`), "Available offers" (public coupons, tap to
  copy). **`/offers`** page (offer banners + public coupons); `strip` banners as a thin bar above the header on home
  (skins with `LayoutSkin.heroHome`).
- **Reviews**: verified buyers write / edit / delete their review on the product page (`ReviewService`,
  `review-composer`); review lists now on C, E, F too; delivered orders link each item to `#write-review`.
- **Recently viewed** (`RecentlyViewedStore`, localStorage per shop, 12) on home + product pages.
- **Buy again** on the order page and order list (`planReorder`: active items only, capped at stock / 99 / 50 lines,
  one cart write, reports what could not be added).
- Shared components in `layouts/shared/`: whatsapp-float, share-button, coupon-card, review-composer,
  product-reviews, recently-viewed, promo-strip, buy-again. Text namespace `engage`.

### SEO + site files (2026-12-06)
- **`core/seo/`**: `seo-builders.ts` (pure: JSON-LD — Product with INR price from paise, Offer/AggregateOffer,
  availability, rating only when reviews exist; BreadcrumbList; site-wide `Store`; canonical URL rule) and
  `SeoService`. **Page containers, never skins,** call `setProduct()` / `setList()` + `resetOnDestroy()`; every
  navigation sets the canonical + `og:url` (none on private paths). Canonical = absolute URL on the request host;
  on `/products` only `category` and `page>1` are kept (sort, search, tracking params dropped); demo `?shop=` kept.
  Product pages get og:title/description/image (absolute) + twitter card (WhatsApp link previews).
- **`src/site-files.ts`** (+ `site-files.test.ts`): `server.ts` answers `/robots.txt` (disallows admin, account,
  checkout, wishlist), `/sitemap.xml` (home, list, active categories + products via the anon key / RLS; cached
  10 min per shop; ≤ 50k URLs) and `/manifest.webmanifest` (name + theme colours + logo icons), with the same host
  allow-list and shop resolution as pages (400 bad host, 404 no shop), `Vary: Host, Cookie`. `RuntimeConfig` gains
  `publicOrigin` and `shopParam`.
- JSON-LD is escaped (`<`, `>`, `&`, U+2028/9) and is data, so the CSP needs no nonce for it.
- Not done: hreflang (language is a cookie, no per-language URLs), offline service worker (risky for multi-tenant
  SSR), analytics (owner to decide), opening hours in JSON-LD (`contact.hours` is free text).

### Request lifecycle (implemented)
```
Browser → Host (Vercel/Render/…) → server.ts
  → allowedHosts check (400 if not allowed)
  → resolveShop(host, ?shop, cookie, env) → slug | null
  → RuntimeConfig {shopSlug, tenancyMode, configSource, supabaseUrl, supabaseAnonKey}  (public only)
  → Angular SSR (REQUEST_CONTEXT)
      → ShopConfigService.init()  (server-only source, zod-validated, 404 if missing)
      → LanguageService.init()    (cookie / default) → ThemeService.apply()
      → render → HTML + TransferState
Browser hydrates → reads RuntimeConfig + ShopConfig from TransferState
  → AuthService.init() restores the session (background); guards await auth.ready
```

**Render modes** ([app.routes.server.ts](src/app/app.routes.server.ts)): **every** route is server-rendered
(`'**' → RenderMode.Server`), because the shop is resolved per request and client-only routes get no
RuntimeConfig. Sessions live only in the browser, so the guards in [guards.ts](src/app/core/auth/guards.ts)
return `true` on the server (the page renders its skeleton, marked `noindex`) and re-run in the browser
on hydration, redirecting if needed.

### Customer sign-in (implemented, per-shop `auth.methods`)
- **Email + password:** `signUpWithEmail` / `signInWithEmail` / `sendPasswordReset` / `updatePassword`.
- **WhatsApp OTP:**
  ```
  1. Browser → Edge Fn whatsapp-otp-request {shop, phone}
       validates the phone (E.164, Indian default), checks the shop allows WhatsApp OTP,
       rate limits (60 s cooldown, 5/hour per phone, 30/hour per IP), records otp_requests (pending)
  2. Browser → supabase.auth.signInWithOtp({phone})        (GoTrue generates the code)
  3. GoTrue  → Edge Fn auth-send-sms-hook (Standard Webhooks signature checked)
       finds the pending request (≤ 5 min) → that shop's WhatsApp sender
       (Meta Cloud API template, or provider "log" in dev) → marks it consumed.
       No pending request → refuses (so nobody can use GoTrue to spam SMS/WhatsApp directly)
  4. Browser → verifyOtp({phone, token, type:'sms'})
  5. Browser → RPC ensure_customer(shop_slug)               (customer row for THIS shop)
  ```
- After any sign-in, `ensure_customer` + `is_shop_admin` run; the guest cart merges into the server cart.
- Admins always use email + password (`signInWithEmail(..., {asAdmin:true})` requires `is_shop_admin`).

### Cart (implemented)
Guests: `localStorage` key `angadi-cart:<slug>` (parsed defensively: max 50 lines, qty 1–99, UUIDs
only). Signed-in: `carts`/`cart_items` (RLS: owner only). Totals use the shared
`computeTotals()` (paise; percent coupons floored + capped; flat coupons never exceed subtotal; free
shipping judged after discount). **The browser total is only a preview**, and Batch 3's
`create-order` recomputes everything server-side.

### Checkout & payment (Batch 3 — built, not yet deployed)

**Pages (shared by all six skins, server-rendered, `noindex`):**

| Route | Guard | What it does |
|---|---|---|
| `/checkout` | `checkoutGuard` (guests only if `auth.guestCheckout`) | 1 Address (saved addresses for customers, "save this address") + email · 2 Delivery option + slot + note · 3 Payment (online / COD) · summary with coupon and **server-preview** totals |
| `/checkout/order/:id` | — | Confirmation ("Thank you") + status stepper, payment, items, totals, address. Customers load it via RLS, guests via `order-lookup` with the device's token |
| `/account/login` | `guestOnlyGuard` | Email sign-in / sign-up / forgot password and WhatsApp OTP (per `auth.methods`); lists orders placed on this device. `?returnUrl=` is accepted only for same-site paths (`safeReturnUrl`) |
| `/account` | `authGuard` | Tabs: orders (paged), saved addresses (make default, delete), profile; sign out; "Admin panel" link for shop admins |
| `/account/orders/:id` | `authGuard` | The same order page |
| `/account/callback`, `/account/reset-password` | — | Email-confirmation and password-reset links land here (add both to Supabase Auth redirect URLs) |

The cart drawer's **Checkout** button links to `/checkout` in every skin.

**Flow:**
```
/checkout opens → CheckoutStore.start(): saved addresses (customers), first delivery option,
   create-order {preview:true} → server totals + which payments are allowed (COD cap)
Shopper fills the form → Place order / Pay ₹X
   → create-order {items, address, email, shippingOptionId, slotId, couponCode, note,
                   paymentMethod, language, saveAddress, expectedTotal}
      server: rate limit (8 orders / 40 previews per IP per 10 min) → shop + customer (guest only if allowed)
              → validate address, phone, delivery option, slot → expire unpaid orders (30 min)
              → variants active + in stock → coupon → totals (shared computeTotals)
              → total ≠ expectedTotal → PRICE_CHANGED (the page shows the new total)
              → RPC place_order: locks stock rows, re-checks, numbers the order (1001+),
                writes order + items + history, decrements stock, uses the coupon
   COD      → status new → notifications → /checkout/order/:id
   Razorpay → status pending_payment → Razorpay order (shop's server-side secret) → payments row
            → browser opens Razorpay Checkout with the shop's PUBLIC key id
            → verify-payment {razorpay_order_id, payment_id, signature}: HMAC check → mark_order_paid
            → /checkout/order/:id
            Closed the popup? The order is kept for 30 min; "Pay" again reuses it if the cart is unchanged.
   razorpay-webhook?shop=<slug> (HMAC of the raw body with the shop's webhook secret) is the source of truth:
   payment.captured / order.paid → mark_order_paid (idempotent; amount must match; a payment arriving
   after the order was cancelled leaves it cancelled and flags refund_needed); payment.failed → payment failed.
```
**Guest orders:** `create-order` returns a random 64-hex token once; only its **sha256** is stored
(`orders.guest_token_hash`). The browser keeps `{orderId, token}` in `localStorage` `angadi-guest-orders:<shop>`;
`order-lookup {shop, orderId, token}` returns the order (one 404 for every failure).

**Status changes** (owner/staff): Edge Function `admin-order-status` calls the `admin_update_order_status`
RPC **as the caller** (RLS + admin check), then sends the `status_changed` notification. Allowed:
`packing`, `shipped`, `delivered`, `cancelled`. Cancel releases stock; delivered COD becomes paid.

**Notifications** (`notifications` outbox, service role only): `order_placed` → customer email + WhatsApp,
owner email + WhatsApp (shop contact); `status_changed` → customer. Email via **Resend**; WhatsApp via Meta **template** messages
named in `shop_secrets.whatsapp.orderTemplates` `{orderPlaced, orderStatus, ownerNewOrder}`; provider `log` +
`ALLOW_LOG_OTP_PROVIDER=true` only prints them (demo). Sending never blocks or fails the order.

**Config:** `payments.cod {enabled, maxOrderValue (paise | null)}` per shop; `shipping.options[].slots: true`
offers 3-hour IST slots for that option.

**Code:** pure handlers in `supabase/functions/_shared/` (`checkout.ts`, `razorpay.ts`, `notify.ts`,
`order-lookup.ts`, `checkout-rules.ts`, `pricing.ts`) with injected deps (unit-tested); each function's
`index.ts` only wires the DB (`_shared/db.ts`). Frontend: `core/data/checkout.service.ts`,
`core/data/address.service.ts`, `core/payments/razorpay-checkout.ts` (loads `checkout.js` on demand),
`core/stores/checkout.store.ts`, `features/checkout/*`, `features/account/*`.

### Admin panel (Batch 4 — built and tested locally)
Decisions (owner, 2026-12-04): all modules in the first batch; **owner vs staff** — staff handle orders,
products, stock, categories and reviews; owner only: coupons, banners, payments/refunds, settings, staff;
**refunds** both ways (one-click Razorpay API or "mark refunded"), chosen per shop by the platform operator's
plan — never by the shop; **GST**: prices include GST, invoices per order; **plan limits** — base plan
**50 products + 50 photos** per shop; at the limit the panel blocks adding and says "contact us to upgrade"
(the operator takes payment offline and raises the limit; no in-app payment).

**Screens** (`src/app/features/admin/`, lazy `/admin/**`, own shell, `noindex`; text in the lazy namespaces
`admin`, `adminCatalog`, `adminMarketing`, `adminSettings`, never downloaded by shoppers — `AdminI18n`):
`/admin/login` (e-mail + password, always available; non-admins are signed out again) · dashboard (today,
7-day chart, to-do counts, low stock; sales only for the owner) · orders (filters in the URL, search by number)
→ order detail (next status steps, courier tracking when shipping, refund card, invoice, history) → printable
invoice · products (list, plan usage) → product editor (en/ta/ml text, variants + stock, HSN/GST, photos) ·
categories · reviews (publish/hide/delete) · owner only (`ownerGuard`): coupons, banners, staff, settings.
Customers: `/account` shows "Admin panel" to admins; `/account/orders/:id` shows courier tracking and, once the
shop issued one, an **Invoice** link (`/account/orders/:id/invoice`, print / save as PDF). Guests don't get invoices.

**Photo uploads** (`data/media.ts`): the first bytes must be a real JPEG/PNG/WebP/AVIF; the browser re-encodes
to WebP (≤1600 px products, ≤2000 px banners), which strips EXIF/GPS and anything appended; uploaded to Storage
`shop-media/<shop_id>/<products|banners>/<uuid>.webp`; files no longer used are deleted after a save.

**Database:** migration `20261205000100_admin.sql`: `is_shop_owner` / `my_admin_role`; owner-only policies for
coupons, banners, payments and the team list; `admin_save_product` (product + variants + stock + images in one
transaction); `products.hsn_code` + `gst_rate` (0/0.25/1.5/3/5/12/18/28/40) snapshotted on order items;
`issue_invoice` (numbers `2026-27/00001` per shop per Indian financial year, *bill of supply* without a GSTIN,
CGST+SGST in the shop's state else IGST, coupon discount shared across lines, delivery taxed at the highest
item rate; seller details from config `business`); `orders.refund_due` + `record_refund` (service role);
tracking `{courier, number, url}` when shipping; `admin_dashboard` (sales only for the owner; also expires
abandoned online orders); Storage bucket `shop-media` (public, 5 MB, JPEG/PNG/WebP/AVIF; uploads only into
`<shop_id>/products|banners/`, banners owner-only). `20261205000200_rate_limits.sql`: `hit_rate_limit`.
`20261205000300_shop_plans.sql`: **`shop_plans`** (`max_products` 50, `max_photos` 50, `refund_mode`
`manual|razorpay`; no row = defaults; readable by the shop's admins, writable only by the service role / SQL
editor), triggers that refuse the 51st product / photo (`PLAN_LIMIT_PRODUCTS` / `PLAN_LIMIT_PHOTOS`, every
writer), `admin_plan_usage`, and a Storage file quota (photo limit + 20 spare; banners 30).
Change a shop's plan (SQL editor):
`insert into shop_plans (shop_id, max_products, max_photos, refund_mode) values ('<shop id>', 200, 400, 'razorpay') on conflict (shop_id) do update set max_products = excluded.max_products, max_photos = excluded.max_photos, refund_mode = excluded.refund_mode;`

**Edge Functions** (all check the caller's token + role themselves, rate-limited per user, CORS allow-list):
`admin-order-status` (status + tracking; notifies the customer), `admin-refund` (owner; manual → `record_refund`,
razorpay → Razorpay `POST /v1/payments/{id}/refund` for the captured amount, then `record_refund`; notifies),
`admin-staff` (owner; list / add staff — unknown e-mails get a Supabase invite that opens "set password" /
remove staff, never owners; max 20), `admin-settings` (owner; replaces whole owner sections — name, tagline,
contact, social, payments, shipping, features, auth, i18n, seo, business — and validates the merged config with
the **same zod schema** as the storefront, now in `supabase/functions/_shared/shop-config.schema.ts`; slug,
theme, branding and layout stay platform-managed). Storefront picks up settings within the 60 s config cache.
Logic + tests: `_shared/admin-settings.ts`, `_shared/admin-input.ts`.

### Post-purchase: cancel, returns, policy pages, back-in-stock (2026-12-06)
Owner decisions (2026-12-06): customers may **cancel until the order is shipped**; **returns** — each shop sets its
own window in days (Admin → Settings, config `returns.windowDays`, 0–90; 0 / missing = no returns); **policy pages**
from starter templates the owner edits; **back-in-stock alerts** by WhatsApp + email.

Migration `20261207000100_post_purchase.sql`:
- `customer_cancel_order(order, reason)` (the customer, as caller): new / packing / unpaid only → cancelled, stock
  back (`release_order_stock`), paid online orders get `refund_due` (owner refunds via the existing refund flow).
- `return_requests` (+ `shop_return_days`): `customer_request_return(order, items[{order_item_id, quantity}], reason,
  note)` — delivered orders only, within the window (from the "delivered" history time), one open request per order,
  quantities ≤ bought − already returned; suggested refund = Σ unit price × qty (≤ order total).
  `admin_update_return` (owner/staff): requested → approved | rejected; approved → received (+ optional restock:
  pieces to the variant, loose items to the pool); refund amount editable. `record_return_refund` (service role).
- `shop_pages` (`terms`, `privacy`, `refund`, `shipping`, `about`; title + body per language, light formatting):
  owner writes, everyone reads **published** pages only.
- `stock_alerts`: signed-in customers subscribe per variant (max 50 open); `due_stock_alerts` (service role) lists
  alerts whose variant has stock again.
- `notifications.event` also allows `customer_cancelled`, `return_requested`, `return_updated`, `back_in_stock`.

Edge Functions: **`customer-order`** (customer: `cancel`, `requestReturn`; notifies customer + owner / owner),
**`admin-return`** (owner + staff: approve / reject / received + restock; notifies the customer),
**`admin-refund`** also takes `{ returnId }` (owner: Razorpay partial refund when the plan is `razorpay` and the order
was paid online, otherwise recorded as refunded by hand), **`stock-alerts`** (`{ shopId }`, shop admin: sends due
alerts — the admin panel calls it after saving a product; `stock-sync` calls it after applying counts). No scheduler
yet: alerts go out when stock changes through those paths (a nightly cron is a later option).
Notification text for the new events is English in all languages for now (`notify.ts` falls back per key).
Logic + tests: `_shared/post-purchase.ts`, `_shared/post-purchase.test.ts`, `supabase/tests/post-purchase.test.ts`.

**Screens:** `/account/orders/:id` — "Cancel order" (signed-in owner of the order; new / packing / unpaid; optional
reason) and "Return items" (when `returns.windowDays` > 0 and within the window: items + quantities, reason, note;
existing requests listed with status, refund and shop note) via `PostPurchaseService` → `customer-order`.
Product pages (skins A–F) — "Notify me" on an out-of-stock variant (`StockAlertService`, `layouts/shared/stock-alert`;
guests get a sign-in link). `/pages/:slug` — published policy pages (`policy-text.ts` parser, no innerHTML; 404 when
unpublished), footer links via `ShopPagesStore`, checkout's terms line links to them; sitemap lists `/offers` and
published pages. Admin: `/admin/returns` (owner + staff) + returns card on order detail (approve with refund amount /
reject / received + restock; owner "Refund"), Settings → Returns (0–90 days), `/admin/pages` (owner: en/ta/ml editor,
"Start from template" from `features/admin/data/policy-templates.ts` — generic English filled from the shop config,
headed "Starter text — review and edit before publishing. This is not legal advice.", publish / unpublish).
The product editor calls `stock-alerts` after a save; `stock-sync` dispatches alerts itself. Text namespaces
`postPurchase` (storefront) and `adminPost` (admin, lazy).

### Stock sync + loose items (built and tested locally, 2026-12-06)
Owner decisions (2026-12-04): shops keep their own billing software (unknown which — Tally, Vyapar, Marg,
GoFrugal, local vendors…); stock flows **billing → online** automatically; grocery shops sell **loose items**.
Plan: ① stock-sync API + device keys, ② loose items, ③ upload page, ④ Windows sync agent — **done**
(④ is a PowerShell script + Task Scheduler instead of an .exe, because there is no code-signing certificate —
owner decision 2026-12-04; see "Windows sync agent" below);
⑤ more connectors once we know what shops use; online orders → billing via an Excel download (later).

**Loose items** (migration `20261206000100_stock_sync.sql`): `products.stock_unit` = `piece` (default) | `g` | `ml`.
A loose product has one pool in `product_stock` (`quantity` in g/ml, `reserve` = safety buffer the website never
sells, `low_stock_threshold`); its variants are **packs** (`product_variants.pack_size`, e.g. 500). The packs'
`inventory` rows are a **mirror** = whole packs available = ⌊(pool − reserve) / pack⌋, kept by a trigger, so the
storefront, cart and checkout preview read stock exactly as before. `place_order` locks inventory rows (pieces)
then `product_stock` rows (loose, Σ qty × pack per product) and snapshots `order_items.stock_units`;
`release_order_stock` gives loose stock back to the pool. `admin_save_product` takes `stock_unit`,
`billing_code`, `loose {quantity, reserve, low_stock_threshold}` and variant `pack_size`, `barcode`
(errors `PACK_SIZE_REQUIRED`, `BILLING_CODE_TAKEN`, `BARCODE_TAKEN:<code>`).

**Matching codes:** a billing row's code matches a variant **barcode**, a variant **SKU** or a product **billing
code** (the item code in the shop's billing software), case-insensitive. Loose → the pool; pieces → that variant
(a billing code only matches a single-variant product, else `MULTI_VARIANT`).

**apply_stock_counts** (service role only): preview (dry run) or apply; rows of the same item are summed (batch-wise
reports); kg/l → g/ml, bare numbers on loose rows use the shop's `loose_unit`; negatives → 0; problems
`NOT_FOUND`, `AMBIGUOUS`, `MULTI_VARIANT`, `BAD_UNIT`, `NOT_WHOLE`, `BAD_QUANTITY`. **Online-order adjustment:** with
`counted_at` and `subtract_online` (shop setting, default **on**), new stock = counted − online orders placed after
the count (not cancelled). Owners turn it off if they also key online orders into their billing software.
Locks pieces then pools (same order as checkout). Each apply is logged in `stock_sync_runs`.

**Edge Function `stock-sync`** (`verify_jwt` off; checks callers itself):
admin panel (shop admin's token): `preview` / `apply` (owner + staff), `createKey` / `revokeKey` (owner);
sync agents / vendors: header `X-Sync-Key: angsync_…` (32 random bytes; only the SHA-256 is stored in
`stock_sync_keys`; max 10 active per shop; per-key and per-IP rate limits; the key can only set that shop's stock).
Max 5000 rows / 1 MB per call; `countedAt` within 7 days. Integrator guide: [docs/STOCK_SYNC_API.md](docs/STOCK_SYNC_API.md).
Logic + tests: `_shared/stock-sync.ts`, `supabase/tests/stock-sync.test.ts`.

**Admin screens:** product editor — "How is stock counted?" (pieces / loose by weight / loose by volume), billing
code, per-variant barcode, loose stock in kg/L + reserve + low-stock alert, pack sizes; product list shows loose
stock in kg/L. **Admin → Stock sync** (`/admin/stock`, owner + staff): upload the billing software's stock export
(.xlsx or .csv, parsed in the browser by `data/spreadsheet.ts` — no library), map columns (remembered per shop in
`stock_sync_settings.column_map`), "stock counted at", loose unit, the online-orders switch, preview → apply,
recent updates; owner only: create / revoke sync keys (key shown once), and the **Windows sync agent** block
(stock sync address with a copy button = `AdminStockService.syncEndpoint()` from the runtime Supabase URL,
download links, setup steps).

**Windows sync agent** (`public/sync-agent/`, served at `/sync-agent/*.ps1`; shop guide
[docs/SYNC_AGENT.md](docs/SYNC_AGENT.md)): `angadi-sync.ps1` runs from Task Scheduler every 5–120 min while the
Windows user is signed in (+ at sign-in), no admin rights, no certificate. **folder** mode: newest `.xlsx`/`.csv` in
an export folder (same header/column/unit rules as the upload page; file time = `countedAt`; > 7 days old →
skipped; unchanged data not re-sent within an hour). **tally** mode (beta, not tried on a real Tally yet): TDL
collection request to Tally's local XML server (`localhost` only), code = item name or part no., compound units →
base unit, `countedAt` = now. Posts to `stock-sync` with `X-Sync-Key` (chunks of 5000, retries; 401/400/413
→ clear log message). The key is stored DPAPI-encrypted for that Windows user (`key.dat`); settings in
`config.json`; log `%LOCALAPPDATA%\AngadiSync\sync.log` (1 MB cap). `install.ps1` asks the questions, runs a dry
run, and registers the task "Angadi stock sync"; `uninstall.ps1` removes both. Scripts must stay Windows
PowerShell 5.1-compatible and **ASCII only** (5.1 reads BOM-less files as ANSI); `.gitattributes` keeps them CRLF.
Tests: `npm run test:agent` (Windows + Python; not part of `npm run check`).

---

## 11. Environment variables

All are read at **runtime** by `src/server.ts` (one build serves any shop).
See [.env.example](.env.example) for the documented template.

| Variable | Required | Purpose |
|---|---|---|
| `SUPABASE_URL` | yes (from Batch 1) | Supabase project URL |
| `SUPABASE_ANON_KEY` | yes (from Batch 1) | Public anon/publishable key — **never** the service-role key |
| `ANGADI_CONFIG_SOURCE` | no (`file`) | `file` (`src/shops/*.json`) or `database` (`shops` table; needs the two vars above) |
| `ANGADI_TENANCY_MODE` | no (`separate`) | `separate` or `shared` |
| `ANGADI_SHOP_ID` | separate mode | Shop slug served by this deployment |
| `ANGADI_DOMAIN_MAP` | no | Shared mode: JSON `{"domain":"slug"}` |
| `ANGADI_BASE_DOMAIN` | no | Shared mode: shops on `<slug>.<base>` |
| `ANGADI_DEFAULT_SHOP_ID` | no | Shared mode fallback shop |
| `ANGADI_ALLOW_SHOP_OVERRIDE` | no (`false`) | Allow `?shop=` switching (demo only) |
| `ANGADI_ALLOWED_HOSTS` | yes in prod | Hosts SSR may answer for |
| `ANGADI_DEMO_SWITCHER` | no (`false`) | Show the Demo Layout Switcher (showcase only) |
| `ANGADI_PLATFORM_WHATSAPP` / `ANGADI_PLATFORM_EMAIL` | no | The platform operator's contact, shown in the admin panel when a shop hits its plan limit ("upgrade on WhatsApp / by e-mail"). Digits only for WhatsApp (e.g. `919876543210`). Empty = generic "contact your platform provider" text |
| `PORT` | no (4000) | Port for the long-running Node server |

**Edge Function secrets** (set with `npx supabase secrets set`, never in `.env`):
`SEND_SMS_HOOK_SECRET` (the `v1,whsec_…` secret shown when the hook is enabled in the Dashboard),
`ALLOW_LOG_OTP_PROVIDER` (`true` only for demos: lets shops with WhatsApp provider `log` print the
code to the function log instead of sending it). `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are
injected by Supabase automatically. Per-shop WhatsApp credentials live in `shop_secrets.whatsapp`.
`ALLOWED_ORIGINS` (comma-separated, e.g. `https://e-commerce-bice-five-46.vercel.app,http://localhost:4200`;
do **not** use `https://*.vercel.app` — that would admit every site hosted on Vercel) lists the sites whose browsers may call the Edge Functions — shop
domains in `shop_domains` are allowed automatically. Checkout adds `RESEND_API_KEY` and `NOTIFY_FROM_EMAIL` (e.g. `Orders <orders@yourdomain>`, a domain verified in
Resend) for order emails; without them emails are recorded as `skipped`. Razorpay key secrets and webhook
secrets are **per shop** in `shop_secrets` (`razorpay_key_secret`, `razorpay_webhook_secret`) — never env vars.

The local `.env` is set to **shared mode with the override on**, `ANGADI_CONFIG_SOURCE=database` and
`ANGADI_DEMO_SWITCHER=true`, so all 8 shops can be viewed locally: `/?shop=kaveri-silks`, `/?shop=thottam-fresh`,
`/?shop=meridian-mart`, `/?shop=maison-noir`, `/?shop=greenbasket`, `/?shop=brewhaus`, `/?shop=cratecraft`,
`/?shop=quickbite`.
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
| `npm run db:push` | Push migrations + seed to the linked project (`npx supabase login` + `link` first). **Note:** the CLI runs a seed only once; after it changes, it just records the new hash. |
| `npx supabase db query --remote --yes -f supabase/seed.sql` | Re-apply the (idempotent, upsert-only) seed to the hosted project after `db:seed:build` |
| `npm run check` | i18n + Angular tests + DB tests + build (run before every commit / PR) |

---

## 13. Tests

| Spec | Covers |
|---|---|
| `core/config/shop-resolver.spec.ts` | Both tenancy modes, domain map, subdomains, override gating, malicious slugs, fail-fast misconfig |
| `core/config/shop-config.schema.spec.ts` | All 8 shops valid; the 6 demo brands cover the 6 presets once each; `buttonRadius` validated; rejects CSS/HTML injection, `javascript:`/`data:` URLs, foreign font/map hosts, extra (secret) fields, key/mode mismatch, non-integer paise |
| `core/theme/theme.service.spec.ts` | Token CSS output, Tamil/Malayalam font fallback, style-tag breakout stripped |
| `app.spec.ts` | Shell shows "shop not found" when no shop resolves |
| `core/data/mappers.spec.ts` | Row → model mapping: image order, inactive variants hidden, price fallback, stock states, discount %, option groups, order history order, search sanitising (PostgREST/LIKE syntax stripped) |
| `core/cart/cart-lines.spec.ts` | Add/merge/set quantity, caps (stock, 99), hostile localStorage input |
| `core/auth/auth.service.spec.ts` | Supabase auth error → app error code mapping, network failures |
| `core/tenant/tenant-config.spec.ts` | ShopConfig → TenantConfig mapping (no invented values), button radius, English fallback for names, browser preset list in sync with the schema |
| `core/stores/stores.spec.ts` | Catalog query parsing (hostile params), category tree, pincode check, IST delivery slots, address validation |
| `core/stores/variant-selection.spec.ts` | Default selection, option availability, variant lookup |
| `shared/pipes/money.pipe.spec.ts` | ₹ formatting in en/ta/ml, image loader (Unsplash params, unsafe URLs dropped) |
| `layouts/layout-registry.spec.ts` | Every schema preset has a registry entry and resolves to a complete skin; unknown → base |
| `scripts/check-i18n.mjs` | en/ta/ml key parity, empty values, placeholders, registry |

Sync agent (`npm run test:agent`, Windows only): **32 checks** in `tools/sync-agent-tests/test-sync-agent.ps1`: quantity/unit parsing, CSV, XLSX, Tally XML, endpoint rule, and end to end against a Python mock of `stock-sync` + Tally (send, unchanged-file skip, dry run, revoked key, Tally closed).

Angular total: **204 tests** (2026-12-04; adds `AdminStockService.syncEndpoint`, earlier admin form helpers, media checks, catalog/marketing/settings helpers; stock sync: `spreadsheet.spec.ts` — CSV/XLSX reading, header + column guessing, quantity/unit parsing — and `admin-stock.spec.ts` — kg↔g, packs available, counted-at checks).

| `supabase/tests/rls.test.ts` (29; expected shop/product counts are derived from the seed, not hard-coded) | As anon / customer A / customer B / admin of this shop / admin of another shop: catalog visibility, secrets & OTP log unreadable, IDOR on addresses/carts/orders, price & total tampering, cross-shop variant planting (composite FK), order-status rules, admin cross-shop isolation, verified-purchase reviews, review-visibility abuse, private coupons hidden |

The DB tests run the shipped migrations in PGlite (real Postgres compiled to WASM) with
Supabase's roles, `auth.uid()` and default grants reproduced in `supabase/tests/harness.ts`.

| Node spec | Covers |
|---|---|
| `supabase/functions/_shared/shared.test.ts` + `otp.test.ts` (48) | Phone normalising/masking; pricing (rounding, coupon caps, min order, free-shipping after discount, tampered inputs throw); WhatsApp sender (Meta payload, `log` provider gated, errors); OTP request validation + every rate limit; SMS hook refuses unknown/expired/consumed requests and shops with WhatsApp off |
| `supabase/tests/checkout.test.ts` (10) | `place_order` stock locking + out-of-stock + coupon exhaustion + numbering, expiry releases stock, `mark_order_paid` idempotency / amount mismatch / late payment on a cancelled order, cancel releases stock, COD delivered → paid, checkout tables hidden from anon/customers |
| `supabase/functions/_shared/checkout.test.ts` (41) | `create-order` input parsing (hostile input), every error code, rate limits, guest rules, COD caps, slots, coupons, PRICE_CHANGED, Razorpay failure cancels the order; payment + webhook HMAC (forged, wrong order, wrong amount, unknown events); guest order lookup; notification outbox, email escaping, WhatsApp params |

`npm run test:db` total: **191** — adds `supabase/tests/stock-sync.test.ts` (loose pool + mirror, checkout/cancel with packs, billing-code/SKU/barcode matching, units, preview vs apply, online-order adjustment, permissions) and `_shared/stock-sync.test.ts` (input checks, device keys); earlier: `supabase/tests/admin.test.ts` (roles, product editor, tax, refunds, invoices, dashboard, storage, rate limiter), `plans.test.ts` (plan limits + Storage quota), `_shared/admin-settings.test.ts`, `admin-input.test.ts`, `http.test.ts` (CORS allow-list, public-key detection). Batch 5 adds the payment E2E and attack suite.

---

## 13a. Setting up the Supabase project (owner action)

A hosted project already exists (`https://scvigyxnxzazyqikamfx.supabase.co`, region Tokyo).
1. Dashboard → **Connect** (or Project Settings → API keys) → copy the **anon / publishable** key.
2. Paste it into `.env` as `SUPABASE_ANON_KEY=`. Do **not** put the `service_role`/secret key in `.env`
   or share it in chat. It will only be stored as an Edge Function secret (Batch 3).
3. Batch 1 needs the Supabase CLI (`npx supabase`) linked to the project to push migrations.

**WhatsApp OTP setup on the hosted project** (2026-12-03: steps 1–4 done — SMS rate limit 60/h, Site URL http://localhost:4200, redirect http://localhost:4200/** (add Vercel domains at deploy); hook verified: unsigned and forged requests → 401):
1. Deploy the functions: `npx supabase functions deploy whatsapp-otp-request auth-send-sms-hook`
   (both `verify_jwt = false`: the first is public + rate-limited, the second checks the webhook signature).
2. Dashboard → Authentication → Sign In / Providers → enable **Phone** (any SMS provider can stay unset).
3. Dashboard → Authentication → Hooks → **Send SMS** → HTTPS → URL
   `https://scvigyxnxzazyqikamfx.supabase.co/functions/v1/auth-send-sms-hook`; copy the generated secret.
4. `npx supabase secrets set SEND_SMS_HOOK_SECRET=<that secret> ALLOW_LOG_OTP_PROVIDER=true` (demo only).
5. Authentication → Rate limits → raise "SMS messages sent" (default is very low); Auth → URL
   configuration → Site URL + redirect URLs for each shop domain (password-reset links).
6. For a real shop: put Meta WhatsApp Cloud API credentials (`provider:"meta"`, phone number id,
   access token, approved template name) into that shop's `shop_secrets.whatsapp`.

**Status 2026-12-03:** CLI logged in and linked, anon key in the local `.env`, and migrations + seed
pushed (verified over the REST API: 16 public products, 2 public coupons, secrets/orders denied).
`supabase/config.jsonc` (CLI 3.5 format) enables phone auth and the `send_sms` hook for local
use. **The hosted project's Auth settings (phone provider, Send SMS hook, site URL) are set in the
Dashboard later, not pushed from this file.** `supabase/.env` holds a random local-only hook secret
and is git-ignored.

**Admin setup on the hosted project** (steps 1, 2 and 4 done 2026-12-04; ask before each push/deploy):
1. `npx supabase db push` — migrations `…05000100_admin`, `…05000200_rate_limits`, `…05000300_shop_plans`.
2. `npx supabase functions deploy admin-order-status admin-refund admin-staff admin-settings`.
3. Make the owner an admin of their shop: SQL editor → `select grant_shop_admin('<slug>', '<owner e-mail>', 'owner');`
   (the e-mail must have signed up first). Staff are then added by the owner in Admin → Staff.
4. Auth → URL configuration: add `<site>/account/reset-password` (staff invites and password resets land there).
5. Optional: plan per shop in `shop_plans` (see §10 "Admin panel"); `ANGADI_PLATFORM_WHATSAPP` / `ANGADI_PLATFORM_EMAIL`
   on Vercel for the "upgrade" buttons.

**Checkout setup on the hosted project** (2026-12-04: migrations + all functions deployed, shop configs updated from `src/shops/*.json` (COD on), `ALLOWED_ORIGINS` set, password policy 8 + letters/digits pushed with a minimal `config push`; Site URL + redirect URLs already point at the Vercel demo. 2026-12-04 later: Razorpay test Key Id set on all 8 demo shops (DB + `src/shops/*.json`), returns 7 days, the 5 policy pages published from the starter templates (notice line removed) on every demo shop. Still owner actions: Key Secret + webhook secret in `shop_secrets` and the Razorpay webhooks (3–4), Resend (6), WhatsApp templates (7)):
1. `npx supabase db push` (migration `20261204000100_checkout.sql`) and re-apply the seed (configs now carry
   `payments.cod` and slot options).
2. `npx supabase functions deploy create-order verify-payment razorpay-webhook order-lookup admin-order-status`
   (all `verify_jwt = false`: they check the caller themselves).
3. Razorpay Dashboard (test mode) → API keys: put the **Key Id** (`rzp_test_…`) into the shop config
   `payments.razorpay.keyId`. The owner enters the **Key Secret** directly in Supabase (Table editor →
   `shop_secrets` → that shop's row: `razorpay_key_secret`, and a webhook secret you choose in `razorpay_webhook_secret`)
   — never in chat, code or env.
4. Razorpay → Webhooks → URL `https://scvigyxnxzazyqikamfx.supabase.co/functions/v1/razorpay-webhook?shop=<slug>`,
   events `payment.captured`, `order.paid`, `payment.failed`, secret = the `razorpay_webhook_secret` above.
5. Supabase → Authentication → URL configuration: add `<site>/account/callback` and `<site>/account/reset-password`
   for every shop domain (and `http://localhost:4200/**` for local work).
6. Email: `npx supabase secrets set RESEND_API_KEY=… NOTIFY_FROM_EMAIL="Orders <orders@domain>"`.
   Browser origins: `npx supabase secrets set ALLOWED_ORIGINS="https://<demo>.vercel.app,http://localhost:4200"`
   (without it, browser calls from those sites get 403). Password rule: Dashboard → Authentication → Policies →
   minimum 8, "letters and digits".
7. WhatsApp (real shops): approve three Meta templates and name them in `shop_secrets.whatsapp.orderTemplates`:
   - `orderPlaced` (customer) — body params: {{1}} name, {{2}} order number, {{3}} total, {{4}} shop.
   - `orderStatus` (customer) — {{1}} name, {{2}} order number, {{3}} new status, {{4}} shop.
   - `ownerNewOrder` (owner, sent to the shop config's contact WhatsApp number) — {{1}} order number, {{2}} total,
     {{3}} customer name, {{4}} payment method.
   Optional (post-purchase, 2026-12-06; a missing template = that WhatsApp message is skipped, email still goes):
   - `ownerOrderUpdate` (owner) — {{1}} order number, {{2}} what happened ("cancelled by the customer" /
     "return requested"), {{3}} customer name.
   - `returnUpdate` (customer) — {{1}} name, {{2}} order number, {{3}} return status, {{4}} shop.
   - `backInStock` (customer) — {{1}} name, {{2}} product, {{3}} shop, {{4}} product link.
   (`notify.ts` `whatsappParams` / `backInStockParams` are the source of truth for this order.)
8. Edge Function secret `PUBLIC_SITE_URL` (e.g. `https://e-commerce-bice-five-46.vercel.app`): used for product links
   in back-in-stock messages when a shop has no domain in `shop_domains`.

---

## 14. Onboarding a new shop

### Shared mode (many shops, one deployment)
1. Create the shop config (Batch 0: `src/shops/<slug>.json` + a registry line in
   `src/shops/index.ts`; Batch 1+: insert a row into `shops` with the config JSON, with no code change).
2. Upload logo/favicon (Batch 0: `public/shops/<slug>/`; Batch 1+: Supabase Storage).
3. Add the domain: append to `ANGADI_DOMAIN_MAP` (or a `shop_domains` row in Batch 1+),
   add it to `ANGADI_ALLOWED_HOSTS`, and point the DNS + host custom domain to the deployment.
4. Create the owner's admin account (Batch 4 flow) and seed categories/products.
5. Store the owner's Razorpay key id in config and the key/webhook secrets in `shop_secrets` (§13a Checkout setup);
   set `payments.cod` and the delivery options.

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
- **Vercel step by step (owner chose "connect GitHub", 2026-12-03):**
  1. vercel.com → *Add New → Project* → import the GitHub repo, branch `main`.
  2. Build settings come from **`vercel.json`** in the repo (they override the dashboard): install `npm ci`,
     build `npm run build`, static files from `dist/angadi/browser`, and every other request rewritten to the
     serverless function **`api/ssr.mjs`** (`routes`: `/` and `/index*.html` go to the function BEFORE the filesystem, because Vercel would otherwise serve the blank `index.csr.html` for `/`), which runs the Angular SSR Express app (`reqHandler`). Without this,
     Vercel publishes only the static files and every page shows "Shop not found" (no server → no shop).
     The function runs in **`hnd1` (Tokyo)**, next to the Supabase project (`ap-northeast-1`), because each page
     makes several DB queries. Set Node.js **22.x** or newer in Project Settings → Build and Deployment.
  3. Environment variables (Project Settings → Environment Variables), for the **demo showcase** project:
     `SUPABASE_URL`, `SUPABASE_ANON_KEY` (anon/publishable key only), `ANGADI_CONFIG_SOURCE=database`,
     `ANGADI_TENANCY_MODE=shared`, `ANGADI_DEFAULT_SHOP_ID=meridian-mart`, `ANGADI_ALLOW_SHOP_OVERRIDE=true`,
     `ANGADI_DEMO_SWITCHER=true`, `ANGADI_ALLOWED_HOSTS=<project>.vercel.app`.
     For a **real client** project: `ANGADI_TENANCY_MODE=separate`, `ANGADI_SHOP_ID=<slug>`,
     `ANGADI_ALLOW_SHOP_OVERRIDE=false`, `ANGADI_DEMO_SWITCHER=false`, `ANGADI_ALLOWED_HOSTS=<their domain>,<project>.vercel.app`.
     **Never** add the service_role / secret key or Razorpay secrets to Vercel env for the Angular app.
  4. Deploy. Then Supabase → Authentication → URL Configuration: add `https://<project>.vercel.app/**`
     (and the client's domain) to the redirect URLs. **Do not** add Vercel's "Supabase" integration: it creates a
     new empty database and puts the service_role key into Vercel env.
  - **Demo showcase (2026-12-03):** Vercel project `e-commerce` → `https://e-commerce-bice-five-46.vercel.app`
    (shared mode, demo switcher on). Supabase Site URL set to that address; redirect URLs = it + `http://localhost:4200/**`.
  5. Every push to `main` redeploys; pull requests get preview URLs (add `*.vercel.app` to the allowed hosts
     only for the demo project if previews must render).
- **Render / VPS / Docker:** build `npm ci && npm run build` and start `npm run serve:ssr` (honours `PORT`).
- **Others (Netlify, Cloudflare, …):** use `reqHandler` with the host's Node adapter (to be documented in Batch 5).
- **Supabase:** hosted or self-hosted. Only portable Postgres/Supabase features are used.

---

## 16. Security notes (so far)

- Shop config is zod-validated with strict allow-lists before any value reaches
  `<style>`/`<link>`/meta tags. ThemeService also strips unsafe characters (defence in depth).
- Host-header allow-list (`ANGADI_ALLOWED_HOSTS`), shop slug allow-list regex, and a
  shop override that is off by default.
- **Security headers** ([src/security-headers.ts](src/security-headers.ts), tested in `src/security-headers.test.ts`):
  every response gets `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`,
  `Cross-Origin-Opener-Policy` and, over HTTPS, `Strict-Transport-Security` (2 years); no `X-Powered-By`.
  Static files on Vercel get the same via the first route in `vercel.json`. Express trusts one proxy hop
  (`trust proxy`), so `req.secure` is right behind Vercel/nginx and the shop cookie is `Secure`.
- **Content-Security-Policy** on every page: scripts only from us, Razorpay Checkout, a **fresh nonce per
  request** (Angular puts it on its bootstrap script through `CSP_NONCE`, provided in `app.config.server.ts`)
  and the SHA-256 of the inline script baked into the built template (read from `index.server.html` at
  start-up); no `unsafe-inline`/`unsafe-eval` for scripts, `script-src-attr 'none'`, `object-src 'none'`,
  `frame-ancestors 'self'`, `form-action 'self'`, `base-uri 'self'`, connections only to our Supabase project
  and Razorpay. Styles allow inline (component styles, the theme `<style>`, image style attributes). Runtime
  critical-CSS inlining is off (`angular.json` production `inlineCritical: false`) because it needs an inline
  `onload` script. Without a built template (dev server) the policy is sent as Report-Only. Verified in
  headless Chrome on all six layouts, checkout and login: pages hydrate, Razorpay's script loads, an injected
  inline script is refused.
- Unhandled server errors return a plain "Something went wrong" (details only in the server log).
- **Edge Functions:** browser calls are accepted only from `ALLOWED_ORIGINS` (env) or a registered shop domain
  (`withCors` in `_shared/http.ts`); other sites get 403. Server-to-server endpoints (Razorpay webhook, Send SMS
  hook) refuse any browser call. Responses carry `Cache-Control: no-store` and `nosniff`. Rate limits:
  `create-order` (per IP, also when the IP is unknown), `verify-payment` and `order-lookup` 30 / 10 min per IP,
  `admin-order-status` 300 / 10 min, WhatsApp OTP (per phone + IP); the generic limiter is the service-role
  DB function `hit_rate_limit` and fails closed. An expired sign-in at checkout returns `SIGN_IN_REQUIRED`
  instead of silently ordering as a guest.
- **Passwords:** Supabase Auth hashes them (bcrypt) — the app never sees or stores them. Rule: 8–72 characters
  with letters and digits (`isStrongPassword` in the app + `password_requirements = letters_digits` in
  `supabase/config.jsonc`; set the same in Dashboard → Authentication → Policies on the hosted project).
  Sessions: supabase-js keeps the access token (1 h, refresh-token rotation on) in localStorage per shop; the
  strict CSP is what protects it from injected scripts. Moving to HttpOnly-cookie sessions would need an SSR
  auth proxy — not done.
- Supabase auth sessions are stored per shop (`angadi-auth-<slug>`), and server-side clients never persist sessions.
- WhatsApp OTP: requests are rate-limited per phone and per IP, the SMS hook only delivers codes
  that have a matching pending request, and phones are masked in logs. Codes never touch our DB.
- Guards are UX only. RLS is the security boundary; on the server the guards let the page skeleton render
  (no session there, `noindex`), and the browser re-checks on hydration.
- **Checkout:** the browser sends only ids, quantities and choices — every price, discount, fee and total is
  recomputed on the server; a stale page gets `PRICE_CHANGED` instead of a wrong charge. Stock is locked and
  re-checked inside one transaction (`place_order`). Payments are verified by HMAC (checkout signature and
  webhook raw body, constant-time compare), the paid amount must equal the order total, and marking paid is
  idempotent. Rate limits per IP for orders and previews. Guest order tokens are stored only as sha256.
  Unpaid online orders expire after 30 min and release their stock. Order emails escape all user text.
  New tables (`order_attempts`, `shop_order_counters`, `notifications`) and checkout RPCs are service-role only.
- Demo Layout Switcher is off unless `ANGADI_DEMO_SWITCHER=true`; it only links to active shops and never
  exposes anything the public catalog doesn't already show.
- `angadiImageLoader` and `a[appHref]` drop any URL that is not `/path` or `https://`, so DB-supplied
  image/banner links can't inject `javascript:` or `data:` URLs.
- Known demo-mode quirk: with the override on, `?shop=<unknown>` sets the cookie and the next
  visit shows 404 until another `?shop=` is used. This only applies to the showcase, never to real shops.

---

## 17. Open questions for the owner

- Structured opening hours + a 192/512 px PNG app icon in the shop config (for JSON-LD hours and Android installs)?
- Should demo (`?shop=` override) deployments send `noindex`?
- Analytics: privacy-friendly counts in the admin dashboard, or Google Analytics / Meta Pixel per shop (needs cookie consent)?

- Supabase region: the project is in **Tokyo**. **Mumbai (ap-south-1)** is much closer to
  Tamil Nadu/Kerala customers. Since the project is empty, recreating it there now costs nothing.
- Native-speaker review of the Tamil and Malayalam strings before the first real shop launches.
- Platform contact for the admin panel's "upgrade your plan" buttons (`ANGADI_PLATFORM_WHATSAPP` / `ANGADI_PLATFORM_EMAIL`).
- HttpOnly-cookie sessions (server-side sign-in + refresh): agreed to do **after** the admin panel (2026-12-04).
- **Untranslated (English placeholders in ta/ml, per "product first"):** namespaces `adminStock`, `engage`, `postPurchase`, `adminPost` (+ policy templates are English only); the stock / loose /
  billing-code / barcode keys in `adminCatalog.editor` and `adminCatalog.errors` (2026-12-06).
- Windows sync agent: built as a PowerShell script (no certificate needed, decided 2026-12-04). A signed `.exe` with a tray icon can come later if a certificate is bought. Tally mode needs a first try on a real shop's Tally.
- Ask each new shop which billing software it uses (and offline/online) — decides which agent connectors to build.
