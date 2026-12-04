import {
  absoluteUrl,
  breadcrumbJsonLd,
  canonicalUrl,
  normalizeOrigin,
  organizationJsonLd,
  paiseToPrice,
  productJsonLd,
  serializeJsonLd,
} from './seo-builders';
import { parseShopConfig } from '../config/shop-config.schema';
import type { Product, ProductVariant } from '../models/catalog';
import kaveri from '../../../shops/kaveri-silks.json';

const ORIGIN = 'https://kaveri.example.in';

function variant(id: string, price: number, status: ProductVariant['stock']['status'] = 'in_stock'): ProductVariant {
  return { id, sku: `SKU-${id}`, options: {}, price, stock: { quantity: status === 'out_of_stock' ? 0 : 5, lowStockThreshold: 2, status } };
}

function product(over: Partial<Product> = {}): Product {
  const v = variant('1', 129900);
  return {
    id: 'p1',
    slug: 'silk-saree',
    name: { en: 'Silk saree', ta: 'பட்டுப் புடவை' },
    categoryId: 'c1',
    price: 129900,
    compareAtPrice: null,
    discountPercent: null,
    image: { url: '/shops/kaveri-silks/saree.jpg', alt: null, variantId: null },
    secondaryImage: null,
    defaultVariant: v,
    variantCount: 1,
    flags: { featured: false, new: false, sale: false },
    rating: { average: 0, count: 0 },
    createdAt: '2026-12-01T00:00:00Z',
    description: { en: 'Handwoven.' },
    images: [
      { url: '/shops/kaveri-silks/saree.jpg', alt: null, variantId: null },
      { url: 'https://images.example.com/2.jpg', alt: null, variantId: null },
      { url: 'javascript:alert(1)', alt: null, variantId: null },
    ],
    variants: [v],
    optionGroups: [],
    category: { slug: 'sarees', name: { en: 'Sarees' } },
    ...over,
  };
}

describe('serializeJsonLd', () => {
  it('escapes characters that could close the script tag', () => {
    const out = serializeJsonLd({ name: '</script><script>alert(1)</script> & \u2028' });
    expect(out).not.toContain('<');
    expect(out).not.toContain('>');
    expect(out).not.toContain('&');
    expect(out).toContain('\\u003c/script\\u003e');
    expect(out).toContain('\\u2028');
    // Still valid JSON with the original text.
    expect(JSON.parse(out).name).toBe('</script><script>alert(1)</script> & \u2028');
  });
});

describe('origins and absolute URLs', () => {
  it('normalises http(s) origins only', () => {
    expect(normalizeOrigin('https://Shop.Example.com/')).toBe('https://shop.example.com');
    expect(normalizeOrigin('http://localhost:4200')).toBe('http://localhost:4200');
    expect(normalizeOrigin('javascript:alert(1)')).toBe('');
    expect(normalizeOrigin('')).toBe('');
  });

  it('makes site paths absolute and drops unsafe URLs', () => {
    expect(absoluteUrl(ORIGIN, '/a.jpg')).toBe(`${ORIGIN}/a.jpg`);
    expect(absoluteUrl(ORIGIN, 'https://cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
    expect(absoluteUrl(ORIGIN, '//evil.example.com/a.jpg')).toBeNull();
    expect(absoluteUrl(ORIGIN, 'data:image/png;base64,AAA')).toBeNull();
    expect(absoluteUrl(ORIGIN, null)).toBeNull();
  });
});

describe('canonicalUrl', () => {
  it('keeps the path and drops tracking and filter params', () => {
    expect(canonicalUrl({ origin: ORIGIN, url: '/products/silk-saree?utm_source=wa&fbclid=x#reviews' })).toBe(`${ORIGIN}/products/silk-saree`);
    expect(canonicalUrl({ origin: ORIGIN, url: '/' })).toBe(`${ORIGIN}/`);
  });

  it('keeps category and page>1 on the product list only', () => {
    expect(canonicalUrl({ origin: ORIGIN, url: '/products?category=sarees&sort=price_asc&q=red&page=2&utm_medium=x' })).toBe(
      `${ORIGIN}/products?category=sarees&page=2`,
    );
    expect(canonicalUrl({ origin: ORIGIN, url: '/products?page=1' })).toBe(`${ORIGIN}/products`);
    expect(canonicalUrl({ origin: ORIGIN, url: '/products?page=abc' })).toBe(`${ORIGIN}/products`);
  });

  it('removes trailing slashes and keeps the demo ?shop= override', () => {
    expect(canonicalUrl({ origin: ORIGIN, url: '/products/', shopParam: 'kaveri-silks' })).toBe(`${ORIGIN}/products?shop=kaveri-silks`);
  });

  it('has no canonical for private pages or without an origin', () => {
    for (const url of ['/admin', '/admin/orders', '/account/login', '/checkout', '/wishlist']) {
      expect(canonicalUrl({ origin: ORIGIN, url })).toBeNull();
    }
    expect(canonicalUrl({ origin: '', url: '/' })).toBeNull();
  });
});

describe('productJsonLd', () => {
  const opts = { origin: ORIGIN, lang: 'en' as const, shopName: 'Kaveri Silks', url: `${ORIGIN}/products/silk-saree` };

  it('builds a Product with an INR Offer from paise', () => {
    const ld = productJsonLd(product(), opts);
    expect(ld['@type']).toBe('Product');
    expect(ld['name']).toBe('Silk saree');
    expect(ld['sku']).toBe('SKU-1');
    expect(ld['brand']).toEqual({ '@type': 'Brand', name: 'Kaveri Silks' });
    expect(ld['image']).toEqual([`${ORIGIN}/shops/kaveri-silks/saree.jpg`, 'https://images.example.com/2.jpg']);
    expect(ld['offers']).toEqual({
      '@type': 'Offer',
      price: '1299.00',
      priceCurrency: 'INR',
      availability: 'https://schema.org/InStock',
      url: opts.url,
    });
    expect(ld['aggregateRating']).toBeUndefined();
  });

  it('uses the language, AggregateOffer for price ranges and OutOfStock when nothing is in stock', () => {
    const p = product({ variants: [variant('1', 9900, 'out_of_stock'), variant('2', 19900, 'out_of_stock')] });
    const ld = productJsonLd(p, { ...opts, lang: 'ta' });
    expect(ld['name']).toBe('பட்டுப் புடவை');
    expect(ld['offers']).toMatchObject({
      '@type': 'AggregateOffer',
      lowPrice: '99.00',
      highPrice: '199.00',
      offerCount: 2,
      availability: 'https://schema.org/OutOfStock',
    });
  });

  it('adds aggregateRating only when there are ratings', () => {
    const ld = productJsonLd(product({ rating: { average: 4.36, count: 12 } }), opts);
    expect(ld['aggregateRating']).toEqual({ '@type': 'AggregateRating', ratingValue: 4.4, reviewCount: 12, bestRating: 5, worstRating: 1 });
  });

  it('formats paise as rupees', () => {
    expect(paiseToPrice(9900)).toBe('99.00');
    expect(paiseToPrice(5)).toBe('0.05');
  });
});

describe('breadcrumbJsonLd', () => {
  it('numbers the crumbs and omits a missing url', () => {
    const ld = breadcrumbJsonLd([{ name: 'Home', url: `${ORIGIN}/` }, { name: 'Sarees' }]);
    expect(ld['itemListElement']).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: 'Sarees' },
    ]);
  });
});

describe('organizationJsonLd', () => {
  const cfg = parseShopConfig(kaveri);

  it('describes the shop as a Store from config only', () => {
    const ld = organizationJsonLd(cfg, ORIGIN, 'en', `${ORIGIN}/`);
    expect(ld['@type']).toBe('Store');
    expect(ld['name']).toBe(cfg.name.en);
    expect(ld['url']).toBe(`${ORIGIN}/`);
    expect(ld['logo']).toBe(`${ORIGIN}${cfg.branding.logoUrl}`);
    expect(ld['telephone']).toBe(cfg.contact.phone);
    expect(ld['address']).toEqual({ '@type': 'PostalAddress', streetAddress: cfg.contact.address.en, addressCountry: 'IN' });
    expect(ld['geo']).toEqual({ '@type': 'GeoCoordinates', latitude: cfg.contact.geo!.lat, longitude: cfg.contact.geo!.lng });
    expect(ld['sameAs']).toEqual([cfg.social!.instagram]);
  });

  it('leaves out geo and social when the config has none', () => {
    const bare = { ...cfg, contact: { ...cfg.contact, geo: undefined }, social: {} };
    const ld = organizationJsonLd(bare, ORIGIN, 'en', `${ORIGIN}/`);
    expect(ld['geo']).toBeUndefined();
    expect(ld['sameAs']).toBeUndefined();
  });
});
