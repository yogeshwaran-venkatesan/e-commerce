/** Per-shop site files (site-files.ts): robots.txt, sitemap.xml, web app manifest, host allow-list. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseShopConfig } from './app/core/config/shop-config.schema';
import kaveri from './shops/kaveri-silks.json';
import {
  SITEMAP_MAX_URLS,
  SITEMAP_TTL_MS,
  buildManifest,
  clearSitemapCache,
  escapeXml,
  isAllowedHost,
  loadSitemapData,
  robotsTxt,
  sitemapUrls,
  sitemapXml,
} from './site-files';

const ORIGIN = 'https://kaveri.example.in';
const cfg = parseShopConfig(kaveri);

describe('isAllowedHost', () => {
  it('allows localhost, exact names and wildcard subdomains only', () => {
    expect(isAllowedHost('localhost', [])).toBe(true);
    expect(isAllowedHost('kaveri.example.in', ['kaveri.example.in'])).toBe(true);
    expect(isAllowedHost('a.shops.example.com', ['*.shops.example.com'])).toBe(true);
    expect(isAllowedHost('shops.example.com', ['*.shops.example.com'])).toBe(false);
    expect(isAllowedHost('evilshops.example.com', ['*.shops.example.com'])).toBe(false);
    expect(isAllowedHost('evil.example', ['kaveri.example.in'])).toBe(false);
    expect(isAllowedHost('', ['*'])).toBe(false);
  });
});

describe('robotsTxt', () => {
  it('disallows private areas and points to the sitemap on the same host', () => {
    const txt = robotsTxt(ORIGIN);
    for (const p of ['/admin', '/account', '/checkout', '/wishlist']) expect(txt).toContain(`Disallow: ${p}\n`);
    expect(txt).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
  });

  it('keeps the demo ?shop= override in the sitemap link', () => {
    expect(robotsTxt(ORIGIN, 'kaveri-silks')).toContain(`Sitemap: ${ORIGIN}/sitemap.xml?shop=kaveri-silks`);
  });
});

describe('sitemap', () => {
  const data = {
    categories: [{ slug: 'sarees', updatedAt: '2026-12-01T10:00:00Z' }, { slug: 'Bad Slug<', updatedAt: null }],
    products: [
      { slug: 'silk-saree', updatedAt: '2026-12-02T10:00:00Z' },
      { slug: 'silk-saree', updatedAt: null },
    ],
  };

  it('lists home, list, offers, categories and products (valid, unique slugs only)', () => {
    expect(sitemapUrls(ORIGIN, data).map((u) => u.loc)).toEqual([
      `${ORIGIN}/`,
      `${ORIGIN}/products`,
      `${ORIGIN}/offers`,
      `${ORIGIN}/products?category=sarees`,
      `${ORIGIN}/products/silk-saree`,
    ]);
  });

  it('lists published policy pages with their last change (known page slugs only)', () => {
    const urls = sitemapUrls(ORIGIN, {
      ...data,
      pages: [
        { slug: 'terms', updatedAt: '2026-12-03T10:00:00Z' },
        { slug: 'refund', updatedAt: null },
        { slug: 'secret-draft', updatedAt: null },
      ],
    });
    expect(urls.slice(-2)).toEqual([
      { loc: `${ORIGIN}/pages/terms`, lastmod: '2026-12-03T10:00:00Z' },
      { loc: `${ORIGIN}/pages/refund`, lastmod: null },
    ]);
    expect(urls.map((u) => u.loc)).not.toContain(`${ORIGIN}/pages/secret-draft`);
  });

  it('escapes XML and writes ISO lastmod', () => {
    const xml = sitemapXml(sitemapUrls(ORIGIN, data, 'kaveri-silks'));
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<loc>https://kaveri.example.in/products?category=sarees&amp;shop=kaveri-silks</loc>');
    expect(xml).toContain('<lastmod>2026-12-02T10:00:00.000Z</lastmod>');
    expect(xml).not.toMatch(/&(?!amp;|lt;|gt;|quot;|apos;)/);
  });

  it('escapes every XML special character and drops illegal control characters', () => {
    expect(escapeXml(`<a href="x">'&'\u0001</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;');
  });

  it(`caps the sitemap at ${SITEMAP_MAX_URLS} URLs`, () => {
    const many = Array.from({ length: SITEMAP_MAX_URLS + 10 }, (_, i) => ({ slug: `p-${i}-x`, updatedAt: null }));
    expect(sitemapUrls(ORIGIN, { categories: [], products: many })).toHaveLength(SITEMAP_MAX_URLS);
  });
});

describe('loadSitemapData', () => {
  const shopId = '11111111-2222-3333-4444-555555555555';
  const opts = { supabaseUrl: 'https://proj.supabase.co', anonKey: 'anon', shopId };
  const ok = (rows: unknown) => ({ ok: true, status: 200, json: async () => rows });

  beforeEach(() => clearSitemapCache());

  it('reads only active rows of this shop with the anon key, and caches per shop', async () => {
    const fetchFn = vi.fn(async (url: string) =>
      ok(
        url.includes('/categories?')
          ? [{ slug: 'sarees', updated_at: null }]
          : url.includes('/shop_pages?')
            ? [{ slug: 'terms', updated_at: '2026-12-03T10:00:00Z' }]
            : [{ slug: 'silk-saree', updated_at: '2026-12-02T10:00:00Z' }],
      ),
    );
    const now = 1_000_000;
    const data = await loadSitemapData(opts, fetchFn, now);
    expect(data).toEqual({
      categories: [{ slug: 'sarees', updatedAt: null }],
      products: [{ slug: 'silk-saree', updatedAt: '2026-12-02T10:00:00Z' }],
      pages: [{ slug: 'terms', updatedAt: '2026-12-03T10:00:00Z' }],
    });
    for (const [url, init] of fetchFn.mock.calls as unknown as Array<[string, { headers: Record<string, string> }]>) {
      expect(url).toContain(`shop_id=eq.${shopId}`);
      expect(url).toContain(url.includes('/shop_pages?') ? 'is_published=eq.true' : 'is_active=eq.true');
      expect(init.headers['apikey']).toBe('anon');
    }
    await loadSitemapData(opts, fetchFn, now + SITEMAP_TTL_MS - 1);
    expect(fetchFn).toHaveBeenCalledTimes(3);
    await loadSitemapData(opts, fetchFn, now + SITEMAP_TTL_MS + 1);
    expect(fetchFn).toHaveBeenCalledTimes(6);
  });

  it('still builds the sitemap when the policy pages cannot be read', async () => {
    const fetchFn = vi.fn(async (url: string) => (url.includes('/shop_pages?') ? { ok: false, status: 404, json: async () => ({}) } : ok([])));
    expect(await loadSitemapData(opts, fetchFn)).toEqual({ categories: [], products: [], pages: [] });
  });

  it('pages through PostgREST row limits', async () => {
    const page = (n: number, from: number) => Array.from({ length: n }, (_, i) => ({ slug: `p-${from + i}-x`, updated_at: null }));
    const fetchFn = vi.fn(async (url: string) => {
      if (url.includes('/categories?') || url.includes('/shop_pages?')) return ok([]);
      return ok(url.includes('offset=0') ? page(1000, 0) : page(5, 1000));
    });
    const data = await loadSitemapData(opts, fetchFn);
    expect(data.products).toHaveLength(1005);
  });

  it('returns nothing without a database shop id (file config mode)', async () => {
    const fetchFn = vi.fn();
    expect(await loadSitemapData({ ...opts, shopId: null }, fetchFn)).toEqual({ categories: [], products: [], pages: [] });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('buildManifest', () => {
  it('takes name, colours and icons from the shop config', () => {
    const m = buildManifest(cfg, ORIGIN);
    const lang = cfg.i18n.defaultLanguage;
    expect(m.name).toBe(cfg.name[lang] ?? cfg.name.en);
    expect(m.short_name.length).toBeLessThanOrEqual(12);
    expect(m.start_url).toBe('/');
    expect(m.display).toBe('standalone');
    expect(m.theme_color).toBe(cfg.theme.colors.primary);
    expect(m.background_color).toBe(cfg.theme.colors.background);
    expect(m.icons[0]).toEqual({ src: `${ORIGIN}${cfg.branding.logoUrl}`, sizes: 'any', type: 'image/svg+xml', purpose: 'any' });
  });

  it('keeps the demo ?shop= override in start_url', () => {
    expect(buildManifest(cfg, ORIGIN, 'kaveri-silks').start_url).toBe('/?shop=kaveri-silks');
  });
});
