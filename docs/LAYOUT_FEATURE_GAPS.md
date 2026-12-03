# Angadi: Layout Feature Gaps (A to F)

_Audit date: 2026-12-03. Based on the code in the working tree on `main` (commit `2184ad1` plus uncommitted checkout/account work)._

## 1. Introduction and method

Angadi is one Angular 22 SSR codebase that serves many single-owner shops in Tamil Nadu and Kerala. Each shop picks one of six storefront skins (`layout.preset`). This document lists, for each skin, what a shopper can do today and what is missing compared with established Indian and global e-commerce sites: Amazon.in, Flipkart, Meesho, BigBasket/Blinkit-style grocery apps and good Shopify themes.

**How this was checked.** Every feature below was confirmed by reading the code. Where this audit says a feature is missing, a search of `src/app` found no implementation. Sources read:

- `PROJECT_GUIDE.md` (sections 2, 5, 5a, 9, 10)
- `src/app/app.routes.ts`, `src/app/app.routes.server.ts`
- `src/app/layouts/**`: every skin folder, plus `base/`, `shared/` and `shell/`
- `src/app/features/**`: storefront pages, plus the in-progress `checkout/` and `account/`
- `src/app/core/stores/**`, `src/app/core/data/catalog.service.ts`, `src/app/core/models/catalog.ts`
- `src/app/core/config/shop-config.schema.ts`, `src/app/core/tenant/tenant-config.ts`, `src/app/core/theme/theme.service.ts`
- `src/shops/*.json`, `src/i18n/en/*.json`
- `supabase/functions/_shared/notify.ts`, `supabase/migrations/*.sql` (backend support only)

The app was **not** run, and no builds or tests were run. Checkout and account code is uncommitted and still changing, so it is marked **S** (shared, in progress) and not scored per layout.

**Which shop uses which layout** (`src/shops/*.json`):

| Layout | Preset | Shops | Notable flags |
|---|---|---|---|
| A | `classic-retail` | Meridian Mart (demo, electronics/general) | reviews on, wishlist on |
| B | `modern-editorial` | Maison Noir (demo, fashion), **Kaveri Silks** (textiles, Tamil default) | reviews on, wishlist on |
| C | `compact-catalog` | GreenBasket (demo grocery), **Thottam Fresh** (grocery, Malayalam default) | GreenBasket: bulkQuote + deliveryZoneCheck, reviews off. Thottam: deliveryZoneCheck, reviews on, WhatsApp-OTP-only login |
| D | `single-product-d2c` | Brewhaus (demo coffee) | reviews on, wishlist off |
| E | `subscription-service` | CrateCraft (demo subscription boxes) | reviews on, wishlist off, guest checkout off |
| F | `hyperlocal-quick-commerce` | QuickBite (demo food/quick commerce) | deliveryZoneCheck, WhatsApp-OTP-only login, wishlist off |

All eight shops have COD on (cap ₹10,000). None has a Razorpay key configured yet (`keyId: ""`).

---

## 2. Summary matrix

Legend: **✓** present · **◐** partial · **✗** missing · **S** shared and in progress (checkout/account, same for every layout) · **n/a** not applicable to this layout's model.

### 2.1 Search and navigation

| Feature | A | B | C | D | E | F |
|---|---|---|---|---|---|---|
| Header search box | ✓ | ✓ | ✓ | ✗ | ✗ | ◐ |
| Live search suggestions | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ |
| Voice / visual search | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Category navigation / mega menu | ✓ | ✓ | ✓ | ◐ | n/a | ✓ |
| Breadcrumbs | ✓ | ◐ | ◐ | ◐ | ◐ | ✗ |
| Language switcher (en/ta/ml) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Account entry point in header | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

### 2.2 Product list

| Feature | A | B | C | D | E | F |
|---|---|---|---|---|---|---|
| Category filter | ✓ | ✓ | ✓ | ✓ | n/a | ✓ |
| Price range filter | ✗ | ✓ | ✓ | ✗ | n/a | ✗ |
| Brand / size / colour / rating / availability filters | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Sorting | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ |
| Pagination / infinite scroll | ✓ | ✓ | ✓ | ✓ | ✗ | ◐ |
| Grid / list view toggle | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Quick view | ✗ | ✓ | ✗ | ✗ | ✗ | ◐ |
| Add to cart from list | ✓ | ✓ | ✓ | ✓ | ◐ | ✓ |
| Quantity stepper on card | ✓ | ✓ | ✓ | ✗ | ✗ | ✓ |
| Discount / "new" badges on cards | ✓ | ✓ | ◐ | ✓ | ✗ | ◐ |
| Low-stock signal on card | ◐ | ◐ | ✓ | ◐ | ✗ | ◐ |

### 2.3 Product detail

| Feature | A | B | C | D | E | F |
|---|---|---|---|---|---|---|
| Image gallery with thumbnails | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ |
| Image zoom | ✗ | ✗ | ✗ | ✓ | ✗ | ✗ |
| Product video | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Variant selection (text option buttons) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Colour / image swatches | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Stock indicator | ✓ | ✓ | ✓ | ✓ | ✓ | ◐ |
| Delivery check / ETA by PIN code on the product page | ✗ | ◐ | ◐ | ✗ | ◐ | ◐ |
| Rating summary | ✓ | ✓ | ◐ | ✓ | ◐ | ◐ |
| Review list | ✓ | ✓ | ✗ | ✓ | ✗ | ✗ |
| Write a review | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Q&A / FAQ | ✗ | ✗ | ✗ | ✗ | ◐ | ✗ |
| Size chart | ✗ | ✗ | ✗ | ✗ | n/a | n/a |
| Related products | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ |
| Recently viewed | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Frequently bought together / add-ons | ✗ | ✗ | ✗ | ✗ | ✗ | ◐ |
| Share (WhatsApp / native share) | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Sticky add-to-cart on mobile | ✗ | ✗ | ✗ | ✗ | ✗ | ◐ |
| "n in cart · View cart" feedback | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ |
| WhatsApp order / enquiry from the product | ✗ | ✗ | ◐ | ✗ | ◐ | ✗ |
| Printable product sheet (PDF) | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ |

### 2.4 Wishlist, cart and checkout

| Feature | A | B | C | D | E | F |
|---|---|---|---|---|---|---|
| Wishlist (heart + header badge + `/wishlist`) | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ |
| Wishlist saved to the customer account | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Cart drawer (shared) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Dedicated cart page | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Save for later | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Coupon entry (in checkout summary) | S | S | S | S | S | S |
| Coupon / offers visible in cart | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Free-delivery progress | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ |
| Line-item notes (preferences / special instructions) | ✗ | ✗ | ✗ | ✗ | ✓ | ✓ |
| Checkout: address + saved addresses | S | S | S | S | S | S |
| Checkout: delivery option + time slot | S | S | S | S | S | S |
| Checkout: COD | S | S | S | S | S | S |
| Checkout: online payment (Razorpay) | S | S | S | S | S | S |
| Guest checkout (per-shop flag) | S | S | S | S | S | S |
| Recurring subscription billing / pause / skip | n/a | n/a | n/a | n/a | ✗ | n/a |
| Bulk / quote request | ✗ | ✗ | ◐ | ✗ | ✗ | ✗ |

### 2.5 Orders, account and notifications

| Feature | A | B | C | D | E | F |
|---|---|---|---|---|---|---|
| Order confirmation page | S | S | S | S | S | S |
| Order status tracking (status stepper) | S | S | S | S | S | S |
| Courier / AWB tracking link | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Guest order lookup | S | S | S | S | S | S |
| Cancel / return / refund request by the customer | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| GST invoice download | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Login (email + password, WhatsApp OTP) | S | S | S | S | S | S |
| Account: order history | S | S | S | S | S | S |
| Account: saved addresses | S | S | S | S | S | S |
| Reorder / buy again | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Order notifications (WhatsApp / email) | S | S | S | S | S | S |
| Back-in-stock alerts | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |

### 2.6 Content, trust and support

| Feature | A | B | C | D | E | F |
|---|---|---|---|---|---|---|
| Policy pages (terms, privacy, refund, shipping) | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Contact / about page | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Contact details in footer (phone, WhatsApp, email, address, hours) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Shop-wide FAQ page | ✗ | ✗ | ✗ | ✗ | ◐ | ✗ |
| Store map / locator | ✗ | ✗ | ✗ | ✗ | ✗ | ◐ |
| Floating WhatsApp / chat button | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Delivery PIN code gate before browsing | ✗ | ✗ | ◐ | ✗ | ✗ | ✓ |

### 2.7 Promotions and social proof

| Feature | A | B | C | D | E | F |
|---|---|---|---|---|---|---|
| Hero banners / carousel | ✓ | ✓ | ✓ | ✓ | ◐ | ✗ |
| Offers page (public coupons) | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Flash deals with countdown | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| "On sale" listing / filter | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Featured / bestsellers section | ✓ | ✗ | ✓ | ◐ | ◐ | ✓ |
| New arrivals section | ✓ | ✓ | ✓ | ◐ | ◐ | ✗ |
| Loyalty points / referral | ✗ (out of scope) | ✗ | ✗ | ✗ | ✗ | ✗ |

### 2.8 Platform: SEO, performance, privacy

| Feature | A | B | C | D | E | F |
|---|---|---|---|---|---|---|
| Per-page title + meta description | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ |
| Open Graph per product (image) | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Structured data (Product / Breadcrumb / Organization JSON-LD) | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| sitemap.xml / robots.txt | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Canonical / hreflang | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Image optimisation + lazy loading | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Lazy per-layout bundles | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| PWA (manifest, install, offline) | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Accessibility foundations (skip link, ARIA, reduced motion) | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ |
| Dark mode | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Analytics | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Cookie consent | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Multi-currency | n/a (INR only, by design) | n/a | n/a | n/a | n/a | n/a |

---

## 3. Per-layout sections

Each section covers the layout's character, what is already good, and the gaps ranked **High / Medium / Low** for a small Indian shop. A gap is High when Indian shoppers expect it on every shop, or when it blocks sales or trust.

### 3.1 Layout A: `classic-retail` (Meridian Mart)

**Character.** A dense, Amazon/Flipkart-style general store. Navy two-row header, category tree beside a promo carousel, a 4-column grid with full-width "Add to cart", and a tabbed product page (Description / Specs / Reviews).

**What is good (verified):**
- Header with pill search and live suggestions on desktop and mobile, an "All categories" mega menu built from the category tree, a top-category strip, wishlist and cart badges, and an account button (`layouts/classic-retail/a-header.component.ts`).
- Home: category tree sidebar (`a-category-tree.component.ts`), banner carousel with an "up to X% off" badge worked out from real discounts, a featured strip and a new-arrivals grid (`a-home.component.ts`).
- List: breadcrumb, sub-category chips, a removable search chip, sort, pagination (24 per page) and skeletons (`a-list.component.ts`).
- Card: discount or "New" badge, wishlist heart, stars (when reviews are on), and a button that turns into a "− n in cart +" stepper capped at stock (`a-product-card.component.ts`).
- Detail: breadcrumb, gallery with thumbnails, variant buttons with unavailable values struck through, stock text, quantity stepper, heart, "n in cart · View cart", free-delivery note, SKU, an ARIA tabs component with spec tables built from data, review list, and related products (`a-detail.component.ts`).

**Missing:**

| Priority | Gap | Notes |
|---|---|---|
| High | Price range filter on the list | `CatalogStore.setPriceRange()` exists and B and C use it. A's list has only category chips and sort (`a-list.component.ts`). PROJECT_GUIDE says price range is usable by all skins, but A does not expose it. |
| High | Attribute filters (brand, availability / in stock, rating) | A dense general store is the layout where shoppers most expect a Flipkart-style facet sidebar. Brand and attribute data do not exist in the model yet (`core/models/catalog.ts`), so this needs platform work (section 4). |
| High | Delivery check by PIN code on the product page | Only a static free-shipping note is shown. `c-pincode-check.component.ts` could be reused. |
| Medium | Sticky add-to-cart bar on mobile | The buy box scrolls away on long product pages. |
| Medium | Image zoom on hover / tap (lightbox) | Only D has zoom. |
| Medium | Share button (WhatsApp first, then `navigator.share`) | Not present in any layout. |
| Medium | Recently viewed strip | Not present in any layout. |
| Medium | Q&A on the product | Not present. |
| Low | Grid / list view toggle; quick view | B's quick view (`b-quick-view.component.ts`) could be adapted. |
| Low | Colour swatches | All options render as text buttons. |

### 3.2 Layout B: `modern-editorial` (Maison Noir, Kaveri Silks)

**Character.** A minimal, lifestyle/fashion look in the style of a premium Shopify theme. Icon-only header with a search overlay and menu panel, a filter panel beside a full-bleed hero, tall 3:4 cards with a photo cross-fade and quick view, and a dark editorial product page with a photo strip and accordions. It is the layout of the most important real textile shop, Kaveri Silks.

**What is good (verified):**
- Header: search overlay with live suggestions, Home · All products · top 3 categories, wishlist badge, cart, and a menu panel with categories, account and language (`b-header.component.ts`).
- Filter panel on home and list: search with suggestions, category checkboxes, ₹ min/max price, sort, collapsible sections, "Clear filters", and a "Browse" toggle on phones (`b-filter-panel.component.ts`, `b-list.component.ts`).
- Card: hover photo swap, heart, quick view, add / in-cart stepper (`b-product-card.component.ts`). Quick-view modal with options and add to cart (`b-quick-view.component.ts`).
- Detail: breadcrumb, scroll-spy section bar, gallery strip, options, stock, stepper, heart, "n in cart", accordions (details, options, reviews list, delivery options with ETA days), and related products with quick view (`b-detail.component.ts`).

**Missing:**

| Priority | Gap | Notes |
|---|---|---|
| High | Size chart / measurement guide | Expected on any clothing or saree shop. No size-chart data or UI exists. Needs a per-product or per-category field. |
| High | Colour swatches (variant photo as swatch) | Fashion shoppers pick by colour. Today colour values are text buttons, although variant photos already exist (`ProductImage.variantId`). |
| High | Size / colour / fabric / occasion filters | A fashion list with only category and price is thin. This needs attribute facets (section 4). |
| High | Share to WhatsApp | Saree and fashion shoppers in Tamil Nadu and Kerala share products with family before buying. |
| Medium | Image zoom / full-screen lightbox | Fabric detail matters for silks. Not present. |
| Medium | Product video | Saree drape videos are common on Instagram-led shops. No video field in the model. |
| Medium | PIN code delivery check on the product page | The delivery accordion lists options and ETAs but cannot check a PIN code. |
| Medium | Breadcrumb / title on the list page | The list has a serif title and category links but no breadcrumb trail. |
| Medium | Sticky mobile add-to-cart | The section bar is sticky; the buy button is not. |
| Low | Recently viewed; "Complete the look" | Not present. |
| Low | Featured / bestsellers row on home | B home shows the hero, category cards and new arrivals only (`b-home.component.ts` does not read `featured()`). |

### 3.3 Layout C: `compact-catalog` (GreenBasket, Thottam Fresh)

**Character.** A dense, fast grocery / FMCG catalogue in the BigBasket style. Green header with SKU search and category tabs, an expandable icon nav rail, a 5-column compact grid with inline steppers and stock alerts, and a green specification product page with a printable sheet and WhatsApp bulk order.

**What is good (verified):**
- Header: SKU search with live suggestions, a category tab strip, profile, wishlist and cart badges (`c-header.component.ts`).
- Nav rail that expands and collapses (remembered per shop), with Home / All / New / Popular / Top rated (when reviews are on) / Wishlist / Cart / Account (`c-nav-rail.component.ts`).
- Home: PIN code serviceability check when `deliveryZoneCheck` is on (`c-home.component.ts`, `c-pincode-check.component.ts`), banners, category shortcuts, featured items and new arrivals.
- List: category pills, sort, ₹ min–max price row, removable search and price chips, pagination (25 per page) (`c-list.component.ts`).
- Card: heart, "Stock alert" for low or no stock, an inline Qty stepper bound to the cart, and an "Options" link for multi-variant products (`c-product-card.component.ts`).
- Detail: breadcrumb, gallery, options, stock, stepper, heart, "n in cart", a feature checklist, print-to-PDF product sheet, a WhatsApp quick/bulk order form (when `bulkQuote` is on), otherwise a PIN check plus delivery options, and related products (`c-detail.component.ts`).

**Missing:**

| Priority | Gap | Notes |
|---|---|---|
| High | Review list on the product page | Thottam Fresh has `reviews: true`, but C shows only the average ("Rated x (n)") and no reviews (`c-detail.component.ts` never reads `catalog.reviews()`). |
| High | Reorder / "Buy again" and frequent-items lists | Grocery shoppers repeat orders weekly (BigBasket "Smart basket"). Needs order history (S), then a reorder action. |
| High | PIN code check on the product page when bulk quote is on | In `c-detail.component.ts` the right column shows *either* the bulk form *or* the PIN check. GreenBasket has both flags on, so its product page never shows the PIN check. |
| High | Availability filter ("in stock only") and brand filter | These are expected in grocery. They need platform filter work. |
| Medium | Free-delivery progress bar | The cart drawer shows a text hint only (`base-cart-drawer.component.ts`). Grocery shoppers respond strongly to a "₹X more for free delivery" bar. |
| Medium | Offers strip / coupon list | `CatalogService.getPublicCoupons()` exists but no UI calls it. |
| Medium | Back-in-stock alert | The "Stock alert" label is informational only. You cannot subscribe to a restock alert. |
| Medium | Unit price (per kg / per litre) | Not in the data model. Useful for grocery comparisons. |
| Medium | "Sort by rating" shown when reviews are off | `app-skin-sort` always lists every sort, including `rating` (`shared/list-parts.component.ts` uses `PRODUCT_SORTS`). GreenBasket has reviews off. |
| Low | Share button; recently viewed | Not present. |
| Low | Grid density toggle | Not present. |

### 3.4 Layout D: `single-product-d2c` (Brewhaus)

**Character.** A cinematic, story-led D2C landing page for a hero product (coffee). Dark espresso header, a cinematic hero, an interactive hotspot story, a Standard-vs-Deluxe bundle comparison in place of a plain list, and a detail page with showcase cards and a 3D tilt/zoom viewer. **D did not get the usability pass.**

**What is good (verified):**
- Header: Home · Products · Story, language switcher, Log in / Sign up, cart badge, mobile menu (`d-header.component.ts`).
- Home: banner-driven hero carousel, a "Buy now" link to the hero product, story hotspots whose callouts come from the product description, and a collection grid (`d-home.component.ts`, `d-data.ts`).
- List: bundle "VS" comparison with feature checklists and "Buy now" (adds the item and opens the cart), then the rest of the catalogue with category pills, sort and pagination (`d-list.component.ts`). Cards have a discount badge and a round add button (`d-product-card.component.ts`).
- Detail: breadcrumb, gallery, options, stock, stepper, rating, review list, related products, free-delivery note, and the **only image zoom in the codebase** (GSAP tilt/zoom, off for reduced motion) (`d-detail.component.ts`).

**Missing:**

| Priority | Gap | Notes |
|---|---|---|
| High | Any search | No search box anywhere in D (no `catalog.search` call in `single-product-d2c/`). Small catalogues need it less, but accessory and bean SKUs grow. Add the header search with `app-search-suggest`. |
| High | Sticky "Buy now" bar on mobile | D is a long-scroll story layout, so a persistent CTA is the main conversion tool of D2C sites. Not present. |
| High | Social proof on home (ratings, review snippets, "x sold") | D2C landing pages rely on testimonials. Reviews exist but are shown only on the product page. |
| Medium | Wishlist | Off for Brewhaus by config, but D has no heart or badge at all, so a D shop that wants a wishlist cannot have one. |
| Medium | Price filter; search chips | Not on the D list. |
| Medium | Cart feedback on the product page ("n in cart · View cart") | A, B and C have it. D does not. |
| Medium | Product video in the story / hero | Fits this layout best of all six. No video field. |
| Medium | Subscribe-and-save on consumables (beans) | Common on D2C coffee sites. Overlaps with E's model. |
| Low | Quantity stepper on cards; share; recently viewed | Not present. |
| Low | FAQ block on product (brewing, shipping) | E has a data-driven FAQ (`e-detail.component.ts`) that could be shared. |

### 3.5 Layout E: `subscription-service` (CrateCraft)

**Character.** Plans and repeat deliveries. A "How it works" stepper, plan tier cards, a "Build your box" configurator in place of the product list, and a detail page with a data-driven FAQ, a delivery-schedule calendar and trust cards. **E did not get the usability pass.**

**What is good (verified):**
- Header: Home · Build your box · Plans, language, Log in / Sign up, cart, mobile menu (`e-header.component.ts`).
- Home: 3-step stepper, plan cards (crates by price, middle one "Recommended"), build-your-box CTA, banner band (`e-home.component.ts`, `e-data.ts`).
- Configurator: box size, frequency with price, item preferences saved as the cart-line note, `?box=` preselect (`e-list.component.ts`).
- Detail: breadcrumb, options, stock, rating stars, FAQ answers built from product/shop data, a delivery calendar from the chosen frequency and ETA, and trust cards including a WhatsApp support link (`e-detail.component.ts`).

**Missing:**

| Priority | Gap | Notes |
|---|---|---|
| High | Real recurring subscriptions | A "subscription" today is a single cart line for a crate variant (`frequency` option). There is no recurring order, auto-renew, Razorpay Subscriptions / e-mandate, pause, skip or cancel. The calendar is only a preview. For a subscription shop this is the core product. |
| High | Subscription management in the account | Next delivery date, skip next, change frequency, pause, cancel. Depends on the item above. |
| High | Configurator only sees the first 24 products | E uses `listPageSize: 24` with no pagination (`subscription-service/index.ts`), so crates and preferences beyond 24 products never appear. |
| Medium | Product gallery | The detail page shows one 180 px photo (`buy.images()[0]`), with no thumbnails or zoom. |
| Medium | Review list / testimonials | Only stars are shown. Subscription sites lean heavily on testimonials. |
| Medium | Search and a browsable catalogue of add-ons | No search, sort or category browsing. Fine for 3 crates, not for a growing range. |
| Medium | Shop-wide FAQ page | The FAQ exists only per product. A `/faq` page reusing it would help. |
| Low | Related / other plans on the detail page | Not present. |
| Low | Wishlist | n/a for this model in most cases. |

### 3.6 Layout F: `hyperlocal-quick-commerce` (QuickBite)

**Character.** A Swiggy/Blinkit-style hyperlocal app. "Deliver to your location" PIN code hero, category bubbles, ETA pills, an OpenStreetMap strip, a two-pane scroll-spy menu with quick-add cards, and the product page as a modifier drawer (sizes, extras, sides, notes) over the dimmed menu. **F did not get the usability pass.**

**What is good (verified):**
- Header: Home · Products · Categories, Log in / Sign up, language, cart badge (`f-header.component.ts`).
- Home: PIN code serviceability hero, category bubbles, ETA pills from shipping options, a lazy OSM map from `contact.geo`, and popular items as quick-add cards (`f-home.component.ts`, `f-data.ts`).
- List: search field, filtered chips with "show all", a sticky category scroll-spy (desktop) or pill bar (mobile), horizontal quick cards with ETA, stars, discount, and a stepper once in the cart (`f-list.component.ts`, `f-quick-card.component.ts`).
- Detail drawer: options, extras and sides as real cart lines, special notes (300 chars), quantity, and an "Add items · ₹total" button fixed at the bottom of the drawer (`f-detail.component.ts`).

**Missing:**

| Priority | Gap | Notes |
|---|---|---|
| High | Menu capped at 60 items with no pagination | `listPageSize: 60` equals `MAX_PAGE_SIZE` (`core/data/catalog.service.ts`), and F renders no pagination. A shop with more than 60 products silently hides the rest. The count line will show the true total, which makes the gap visible to shoppers. |
| High | Search in the header with suggestions | Search exists only on the list page, without suggestions. Quick-commerce apps put search first. |
| High | Shop open/closed status and "orders accepted until" | `contact.hours` is shown only in the footer. A hyperlocal food shop needs an "Open now / Closed, opens 7 am" banner and should block ordering when closed. |
| Medium | Floating cart bar ("3 items · ₹450 · View cart") | Standard in Swiggy and Blinkit. Today only the header badge exists. |
| Medium | Product description, photos and reviews | The drawer shows a 2-line description clamp, one photo, and stars only. |
| Medium | Hero banners / offers | F home does not use `catalog.banners()`. There is no offers strip. |
| Medium | Sort / veg-non-veg or dietary filter | Not present. Food shops in India commonly need a veg filter (needs a product attribute). |
| Low | Wishlist / favourites | Off for QuickBite by config, and F has no UI for it. |
| Low | Breadcrumbs | Not needed in drawer navigation. |

---

## 4. Shared and platform-wide gaps (one fix covers all six)

These live in shared code (`core/`, `features/`, `layouts/shared/`, `server.ts`) or the data model. Fixing them once fixes every layout.

### 4.1 Legal and trust (blocking for payments)

1. **Policy pages are missing.** There are no routes for terms, privacy, refund/cancellation, or shipping/delivery (`app.routes.ts`), and the footer links to none (`layouts/shared/skin-footer.component.ts`). Razorpay requires these pages to activate a live merchant account, and the checkout text already says "By placing this order you agree to the shop's terms, privacy and refund policies" (`i18n/en/storefront.json`, `checkout.terms`) without linking to anything. Needs per-shop `LocalizedText` content in config (or a `pages` table), a shared `/policies/:slug` page and footer links.
2. **No contact / about page.** The footer has contact details, but there is no page with a map, hours and a contact form. `contact.mapEmbedUrl` is configured for Kaveri Silks and Thottam Fresh but **never rendered** (no reference in `src/app/layouts` or `src/app/features`).
3. **No floating WhatsApp button.** For small Tamil Nadu and Kerala shops this is the single most-used support channel. `contact.whatsapp` already exists. Today it appears only as a footer link, C's quick order and E's support card.
4. **No GSTIN / business details** in config or footer. These are also needed for the planned GST invoice.

### 4.2 SEO

5. **No structured data.** No `application/ld+json` anywhere. Add `Product` (price in INR, availability, aggregateRating), `BreadcrumbList`, and `Organization` / `LocalBusiness` (address, geo, hours from config).
6. **No sitemap.xml or robots.txt.** `public/` holds only `shops/`, and `server.ts` has no such routes. The sitemap must be generated per shop and per host.
7. **Meta is partial.** `ThemeService.apply()` sets shop-level title, description and `og:*`. `ProductDetailPage` sets the product title and description only. Missing: per-product `og:image` / `og:title` (WhatsApp link previews use these), per-category list titles, `canonical`, and `hreflang`. Language is chosen by cookie and `?lang=` does not switch it (PROJECT_GUIDE section 2), so Tamil and Malayalam pages cannot be indexed separately.

### 4.3 Catalogue and discovery

8. **Attribute filters.** `CatalogQuery` supports only search, category, sort, page, min and max (`core/stores/catalog-query.ts`). There is no brand field, no facet counts, no in-stock filter, and no rating filter. The model has `flags.sale` and `ProductListQuery.onSale`, but no UI uses them. Variant options (size, colour) could drive size and colour facets without new tables.
9. **Review submission.** The DB supports verified-purchase reviews (PROJECT_GUIDE section 9), but no UI lets a customer write one. Without it, review sections stay empty for real shops.
10. **Recently viewed.** Not present. It can be a small `localStorage` store, like `WishlistStore`.
11. **Share button.** Not present (`navigator.share` is not used anywhere). Use WhatsApp deep link first, then native share.
12. **Search is text-match only.** Typo tolerance and transliteration (for example "pattu" vs "பட்டு") are not supported. Smart or AI search is out of scope per PROJECT_GUIDE, but simple synonym or transliteration support is not AI.

### 4.4 Cart and checkout (on top of the in-progress S work)

13. **Free-delivery progress bar.** The drawer shows only a text hint (`base-cart-drawer.component.ts`). Upgrade it to a progress bar, a quick win shared by all skins.
14. **Offers in the cart.** `getPublicCoupons()` (`core/data/catalog.service.ts`) is unused, and so are the `offer` and `strip` banner placements (`Banner.placement`). Show "Available offers" in the drawer and an `/offers` page.
15. **Save for later / move to wishlist** from the cart: not present.
16. **Dedicated `/cart` page**: not present. The drawer works, but a page helps on mobile and for SEO-free deep links.
17. **Wishlist is device-only.** `WishlistStore` uses `localStorage`. The `wishlists` table exists (PROJECT_GUIDE section 9) but is not synced. The guide says Batch 3 will sync it.
18. **`features.wishlist` is ignored.** `TenantConfig.enable_wishlist` is mapped (`core/tenant/tenant-config.ts`) but never read. A, B and C always show hearts and `/wishlist` is always reachable, so a shop cannot switch the wishlist off.

### 4.5 Orders and post-purchase

19. **Cancel / return / refund requests**: planned for Batch 4, not built. Order statuses `cancelled` and `refunded` exist (`supabase/migrations/...core_tables.sql`), but customers cannot request them.
20. **GST invoice PDF**: planned, not built. No invoice code exists.
21. **Reorder / buy again**: not present in `features/account/account.page.ts` or `features/checkout/order.page.ts`.
22. **Courier tracking**: the order page has a 4-step status stepper (new → packing → shipped → delivered) but no AWB / tracking-URL field. Delivery-partner *integrations* are out of scope, but a manual "tracking link" field set by the owner is not.
23. **Back-in-stock and price-drop alerts**: not present. The WhatsApp sender and notification outbox already exist (`supabase/functions/_shared/notify.ts`), so this is mostly a subscription table plus a trigger.
24. **Order notifications (S)**: built in the backend for `order_placed` and `status_changed` via email (Resend) and WhatsApp templates. Not yet covered: abandoned-cart reminders (marketing campaigns are out of scope; decide with the owner), delivery-slot reminders, and review requests after delivery.

### 4.6 Platform quality

25. **PWA**: no manifest and no service worker. "Add to home screen" matters for repeat grocery and food shoppers on Android.
26. **Analytics + cookie consent**: none. At minimum, privacy-friendly page and conversion counts per shop for the owner dashboard (Batch 4). Consent is needed once any third-party tracker is added.
27. **Accessibility**: good foundations (skip link in `app.ts`, ARIA tabs in A, WAI-ARIA combobox in `search-suggest.component.ts`, `aria-pressed` hearts, reduced-motion handling in GSAP), but no audit has been done. Dark skins (C, D, E detail pages) use many `/55`–`/70` opacity text colours that should be checked for contrast.
28. **Dark mode**: none. Low priority for a shop storefront, since each brand already picks its own palette.
29. **Multi-currency**: not needed. `shipping.currency` is locked to `"INR"` in the schema, which is correct for this market.
30. **Admin panel**: planned (Batch 4). Many gaps above (policy content, size charts, tracking links, banners/offers, review moderation) need an admin screen before an owner can use them.

---

## 5. Recommended order of work

Effort: **S** about half a day to 1 day · **M** 2–4 days · **L** a week or more. Effort covers code plus en/ta/ml i18n keys (`npm run check:i18n` requires all three).

### Phase 1: Quick wins (mostly shared, high value)

| # | Item | Layouts | Effort |
|---|---|---|---|
| 1 | Policy pages (terms, privacy, refund, shipping) with content from config, footer links, and a checkout link to them | all | M |
| 2 | Floating WhatsApp button (from `contact.whatsapp`), with a pre-filled message on product pages | all | S |
| 3 | Product + Breadcrumb + LocalBusiness JSON-LD; per-product `og:image` / `og:title`; canonical | all | S–M |
| 4 | `robots.txt` + per-host `sitemap.xml` routes in `server.ts` | all | M |
| 5 | Share button (WhatsApp + `navigator.share`) as a shared component | all | S |
| 6 | Respect `features.wishlist` (hide hearts, badge and route when off) | A, B, C | S |
| 7 | Hide "Sort by rating" when reviews are off | A–D | S |
| 8 | Free-delivery progress bar in the cart drawer | all | S |
| 9 | Fix F's 60-item cap ("Load more" or pagination per section) and E's 24-item configurator limit | E, F | S |
| 10 | Show the PIN code check on C's product page even when bulk quote is on | C | S |
| 11 | Review list on C, E and F product pages (reuse A/D markup) | C, E, F | S |
| 12 | Render `contact.mapEmbedUrl` and hours on a contact section/page | all | S |

### Phase 2: Bring D, E and F up to the A/B/C baseline (usability pass)

| # | Item | Layouts | Effort |
|---|---|---|---|
| 13 | Header search with `app-search-suggest` | D, E, F | S each |
| 14 | Price filter row (reuse C's min–max row) | A, D, F | S each |
| 15 | "n in cart · View cart" on the product page; card steppers | D, E | S |
| 16 | Wishlist heart + header badge (behind the flag) | D, F | S |
| 17 | Product gallery with thumbnails | E, F | S |
| 18 | Hero banners / offers strip on F home | F | S |
| 19 | Floating cart bar | F (also C on mobile) | S–M |
| 20 | Open / closed status from shop hours, with ordering blocked when closed | F (useful for all) | M |
| 21 | Sticky mobile add-to-cart / "Buy now" bar | all, D first | M (shared component, per-skin styling) |

### Phase 3: Finish the shared in-progress work (Batch 3), then post-purchase

| # | Item | Layouts | Effort |
|---|---|---|---|
| 22 | Complete and security-test checkout, COD, Razorpay and guest lookup (S items) | all | (in progress) |
| 23 | Offers in the cart + `/offers` page from `getPublicCoupons()` | all | S–M |
| 24 | Wishlist sync to account (`wishlists` table) | A, B, C (+D/F if enabled) | S–M |
| 25 | Reorder / buy again from order history | all (C first) | S–M |
| 26 | Write-a-review after delivery (verified purchase) + post-delivery WhatsApp request | all | M |
| 27 | Back-in-stock alerts (subscribe + notify via existing outbox) | all (C first) | M |
| 28 | Manual tracking link / AWB field on orders | all | S (+ admin field) |
| 29 | GST invoice PDF (needs GSTIN in config) | all | M |
| 30 | Cancel / return / refund requests (Batch 4, with Razorpay refunds) | all | L |

### Phase 4: Larger items

| # | Item | Layouts | Effort |
|---|---|---|---|
| 31 | Attribute facets: in stock, brand, size, colour (from variant options), rating, on sale | A, B, C first | L |
| 32 | Colour swatches from variant photos + image zoom / lightbox shared component | A, B, C | M |
| 33 | Size chart (per category / product, admin-editable) | B (textiles), A | M |
| 34 | Real subscriptions for E: recurring orders, Razorpay Subscriptions or e-mandate, manage / pause / skip in the account | E (also D "subscribe and save") | L |
| 35 | PWA: manifest per shop + basic offline shell | all | M |
| 36 | Analytics for the owner dashboard + cookie consent if third-party tags are used | all | M |
| 37 | Product video field + player | B, D | M |
| 38 | Recently viewed, frequently bought together (from order data) | all | S / M |
| 39 | Unit price (per kg / litre) and veg / non-veg attribute | C, F | M |
| 40 | Accessibility audit (contrast on dark skins, focus order in drawers) | all | M |

**Deliberately not recommended** (out of scope per PROJECT_GUIDE section 1): loyalty points, referral programmes, marketing campaigns, delivery-partner integrations, AI / voice / visual search, multi-currency.

---

## 6. Notes and uncertainties

- **Checkout and account are uncommitted** and another process is editing them. The S cells reflect what is in the working tree today (`features/checkout/*.ts`, `features/account/*.ts`, `core/stores/checkout.store.ts`). They may change.
- **Not run in a browser.** Cells are based on templates and component code. Visual quality, responsive behaviour and real contrast were not checked.
- **Accessibility** is marked ◐ everywhere because the foundations are visible in code, but no audit or axe run was done.
- **Layout A and the usability pass:** the brief says A got a filter panel and price range. In code, A's list has category chips and sort only, with no price filter (`a-list.component.ts` does not call `setPriceRange`). The price filter was added to B and C.
- **Category navigation for E** is marked n/a because the subscription model has no category browsing by design. If a CrateCraft-style shop adds a larger add-on catalogue, this becomes a gap.
- **F "quick view"** is marked ◐ because the detail drawer opens over the list, which serves the same purpose, although it is a route change rather than a modal.
