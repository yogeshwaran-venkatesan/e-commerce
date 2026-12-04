/**
 * Pure SEO builders (no Angular, no Node APIs) — JSON-LD structured data, canonical URLs and
 * absolute URLs. Used by SeoService in the app; unit-tested in seo-builders.spec.ts.
 *
 * Everything that ends up inside <script type="application/ld+json"> goes through
 * `serializeJsonLd()`, which escapes `<`, `>`, `&` and the JS line separators so DB-supplied
 * text (product names, descriptions) can never close the script tag or break out of it.
 */
import type { Language, ShopConfig } from '../config/shop-config.model';
import { localize } from '../config/shop-config.model';
import type { Product } from '../models/catalog';

export type JsonLd = Record<string, unknown>;

/** JSON for an inline ld+json script: `<` `>` `&` U+2028 U+2029 escaped as \uXXXX. */
export function serializeJsonLd(data: JsonLd | JsonLd[]): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** `https://host` or `http://host[:port]` only; anything else → ''. Trailing slash removed. */
export function normalizeOrigin(origin: string | null | undefined): string {
  if (!origin) return '';
  try {
    const u = new URL(origin);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    return u.origin;
  } catch {
    return '';
  }
}

/** `/path` → origin + path; `https://…` kept; anything else (javascript:, data:, //x) → null. */
export function absoluteUrl(origin: string, url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^https:\/\//i.test(url)) return url;
  if (url.startsWith('/') && !url.startsWith('//') && origin) return origin + url;
  return null;
}

/** Query params that may appear in a canonical URL, per path. Everything else (utm_*, fbclid, sort, q…) is dropped. */
const CANONICAL_PARAMS: Record<string, readonly string[]> = {
  '/products': ['category', 'page'],
};

/** Paths that are never canonical / indexable (also disallowed in robots.txt). */
export const PRIVATE_PATH_PREFIXES = ['/admin', '/account', '/checkout', '/wishlist'] as const;

export function isPrivatePath(path: string): boolean {
  return PRIVATE_PATH_PREFIXES.some((p) => path === p || path.startsWith(p + '/'));
}

export interface CanonicalOptions {
  /** The shop's public origin (https://shop.example.com). */
  origin: string;
  /** Router URL: path + optional query + optional fragment. */
  url: string;
  /** Demo deployments resolved by ?shop=: keep it so the URL still points to this shop. */
  shopParam?: string | null;
}

/** Absolute canonical URL without tracking params, or null for private pages / no origin. */
export function canonicalUrl(o: CanonicalOptions): string | null {
  const origin = normalizeOrigin(o.origin);
  if (!origin) return null;
  const [beforeHash] = o.url.split('#');
  const [rawPath, rawQuery = ''] = beforeHash.split('?');
  let path = rawPath || '/';
  if (!path.startsWith('/')) path = '/' + path;
  if (path.length > 1) path = path.replace(/\/+$/, '');
  if (isPrivatePath(path)) return null;

  const incoming = new URLSearchParams(rawQuery);
  const out = new URLSearchParams();
  for (const key of CANONICAL_PARAMS[path] ?? []) {
    const value = incoming.get(key);
    if (!value) continue;
    if (key === 'page' && (value === '1' || !/^[1-9][0-9]{0,4}$/.test(value))) continue;
    out.set(key, value);
  }
  if (o.shopParam) out.set('shop', o.shopParam);
  const qs = out.toString();
  return `${origin}${path}${qs ? '?' + qs : ''}`;
}

/** Appends ?shop= (demo override) to a site path. */
export function withShopParam(path: string, shopParam?: string | null): string {
  if (!shopParam) return path;
  return `${path}${path.includes('?') ? '&' : '?'}shop=${encodeURIComponent(shopParam)}`;
}

/** Rupees with two decimals from integer paise, e.g. 129900 → "1299.00". */
export function paiseToPrice(paise: number): string {
  return (Math.max(0, Math.round(paise)) / 100).toFixed(2);
}

export interface ProductLdOptions {
  origin: string;
  lang: Language;
  shopName: string;
  /** Canonical product URL. */
  url: string;
}

/** schema.org Product (+ Offer / AggregateOffer, + AggregateRating only when there are ratings). */
export function productJsonLd(p: Product, o: ProductLdOptions): JsonLd {
  const images = [...p.images.map((i) => i.url), p.image?.url]
    .map((u) => absoluteUrl(o.origin, u))
    .filter((u): u is string => !!u);
  const uniqueImages = [...new Set(images)];
  const variants = p.variants.length ? p.variants : p.defaultVariant ? [p.defaultVariant] : [];
  const inStock = variants.some((v) => v.stock.status !== 'out_of_stock');
  const availability = `https://schema.org/${inStock ? 'InStock' : 'OutOfStock'}`;
  const prices = variants.map((v) => v.price).filter((n) => Number.isFinite(n));
  const low = prices.length ? Math.min(...prices) : p.price;
  const high = prices.length ? Math.max(...prices) : p.price;

  const offers: JsonLd =
    low === high
      ? { '@type': 'Offer', price: paiseToPrice(low), priceCurrency: 'INR', availability, url: o.url }
      : {
          '@type': 'AggregateOffer',
          lowPrice: paiseToPrice(low),
          highPrice: paiseToPrice(high),
          offerCount: variants.length,
          priceCurrency: 'INR',
          availability,
          url: o.url,
        };

  const ld: JsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: localize(p.name, o.lang),
    url: o.url,
    brand: { '@type': 'Brand', name: o.shopName },
    offers,
  };
  if (uniqueImages.length) ld['image'] = uniqueImages;
  const description = p.description ? localize(p.description, o.lang).slice(0, 5000) : '';
  if (description) ld['description'] = description;
  const sku = p.defaultVariant?.sku ?? p.variants[0]?.sku;
  if (sku) ld['sku'] = sku;
  if (p.rating.count > 0 && p.rating.average > 0) {
    ld['aggregateRating'] = {
      '@type': 'AggregateRating',
      ratingValue: Math.round(p.rating.average * 10) / 10,
      reviewCount: p.rating.count,
      bestRating: 5,
      worstRating: 1,
    };
  }
  return ld;
}

export interface Crumb {
  name: string;
  /** Absolute URL; the last crumb may omit it (the current page). */
  url?: string | null;
}

export function breadcrumbJsonLd(crumbs: readonly Crumb[]): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      ...(c.url ? { item: c.url } : {}),
    })),
  };
}

/**
 * Site-wide Store (a LocalBusiness subtype, which is also an Organization) from shop config:
 * name, url, logo, contact, address, geo and social profiles. Opening hours are free text in
 * the config, which schema.org's `openingHours` format does not accept, so they are left out.
 */
export function organizationJsonLd(cfg: ShopConfig, origin: string, lang: Language, homeUrl: string): JsonLd {
  const ld: JsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Store',
    name: localize(cfg.name, lang),
    url: homeUrl,
  };
  const description = localize(cfg.tagline, lang);
  if (description) ld['description'] = description;
  const logo = absoluteUrl(origin, cfg.branding.logoUrl);
  if (logo) {
    ld['logo'] = logo;
    ld['image'] = absoluteUrl(origin, cfg.branding.ogImageUrl) ?? logo;
  }
  if (cfg.contact.phone) ld['telephone'] = cfg.contact.phone;
  if (cfg.contact.email) ld['email'] = cfg.contact.email;
  const address = localize(cfg.contact.address, lang);
  if (address) ld['address'] = { '@type': 'PostalAddress', streetAddress: address, addressCountry: 'IN' };
  if (cfg.contact.geo) ld['geo'] = { '@type': 'GeoCoordinates', latitude: cfg.contact.geo.lat, longitude: cfg.contact.geo.lng };
  const sameAs = Object.values(cfg.social ?? {}).filter((u): u is string => typeof u === 'string' && /^https:\/\//.test(u));
  if (sameAs.length) ld['sameAs'] = sameAs;
  if (cfg.shipping.currency) ld['currenciesAccepted'] = cfg.shipping.currency;
  return ld;
}
