/**
 * Per-shop site files served by server.ts: robots.txt, sitemap.xml and the web app manifest.
 * The builders are pure (tested in site-files.test.ts); `loadSitemapData` reads the public
 * catalogue over Supabase REST with the anon key (RLS applies) and caches it per shop.
 *
 * Every value written into XML is escaped; nothing admin-only is ever read or listed.
 */
import type { ShopConfig } from './app/core/config/shop-config.model';
import { localize } from './app/core/config/shop-config.model';
import { PRIVATE_PATH_PREFIXES, absoluteUrl, withShopParam } from './app/core/seo/seo-builders';

/** Sitemaps may list at most 50 000 URLs. */
export const SITEMAP_MAX_URLS = 50_000;
export const SITEMAP_TTL_MS = 10 * 60_000;

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    // Characters not allowed in XML 1.0 at all.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
}

/**
 * Same host allow-list rule Angular SSR applies to pages (ANGADI_ALLOWED_HOSTS): exact names or
 * "*.example.com" wildcards; localhost is always allowed. `host` must already be normalised.
 */
export function isAllowedHost(host: string, allowed: readonly string[]): boolean {
  if (!host) return false;
  if (host === 'localhost' || host === '127.0.0.1') return true;
  return allowed.some((entry) => {
    const a = entry.trim().toLowerCase();
    if (a.startsWith('*.')) return host.endsWith(a.slice(1)) && host.length > a.length - 1;
    return host === a;
  });
}

export function robotsTxt(origin: string, shopParam?: string | null): string {
  return [
    'User-agent: *',
    ...PRIVATE_PATH_PREFIXES.map((p) => `Disallow: ${p}`),
    'Allow: /',
    '',
    `Sitemap: ${origin}${withShopParam('/sitemap.xml', shopParam)}`,
    '',
  ].join('\n');
}

export interface SitemapData {
  categories: Array<{ slug: string; updatedAt: string | null }>;
  products: Array<{ slug: string; updatedAt: string | null }>;
  /** Published policy pages (/pages/<slug>). */
  pages?: Array<{ slug: string; updatedAt: string | null }>;
}

/** The policy page slugs the database allows (shop_pages.slug). */
const PAGE_SLUGS: readonly string[] = ['terms', 'privacy', 'refund', 'shipping', 'about'];

export interface SitemapUrl {
  loc: string;
  lastmod?: string | null;
}

const SLUG = /^[a-z0-9][a-z0-9-]{0,118}[a-z0-9]$/;

/** Home, product list, offers, categories, active products and published policy pages as absolute URLs (deduped, capped). */
export function sitemapUrls(origin: string, data: SitemapData, shopParam?: string | null): SitemapUrl[] {
  const url = (path: string) => `${origin}${withShopParam(path, shopParam)}`;
  const out: SitemapUrl[] = [{ loc: url('/') }, { loc: url('/products') }, { loc: url('/offers') }];
  for (const c of data.categories) {
    if (SLUG.test(c.slug)) out.push({ loc: url(`/products?category=${c.slug}`), lastmod: c.updatedAt });
  }
  for (const p of data.products) {
    if (SLUG.test(p.slug)) out.push({ loc: url(`/products/${p.slug}`), lastmod: p.updatedAt });
  }
  for (const pg of data.pages ?? []) {
    if (PAGE_SLUGS.includes(pg.slug)) out.push({ loc: url(`/pages/${pg.slug}`), lastmod: pg.updatedAt });
  }
  const seen = new Set<string>();
  return out.filter((u) => !seen.has(u.loc) && !!seen.add(u.loc)).slice(0, SITEMAP_MAX_URLS);
}

function lastmod(value: string | null | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function sitemapXml(urls: readonly SitemapUrl[]): string {
  const body = urls
    .slice(0, SITEMAP_MAX_URLS)
    .map((u) => {
      const mod = lastmod(u.lastmod);
      return `  <url><loc>${escapeXml(u.loc)}</loc>${mod ? `<lastmod>${mod}</lastmod>` : ''}</url>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

export interface WebManifest {
  name: string;
  short_name: string;
  description: string;
  lang: string;
  start_url: string;
  scope: string;
  display: 'standalone';
  theme_color: string;
  background_color: string;
  icons: Array<{ src: string; sizes: string; type?: string; purpose?: string }>;
}

function iconType(url: string): string | undefined {
  const ext = url.split(/[?#]/)[0].split('.').pop()?.toLowerCase();
  return { svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', ico: 'image/x-icon', jpg: 'image/jpeg', jpeg: 'image/jpeg' }[ext ?? ''];
}

/** Per-shop web app manifest from config (name, colours from theme tokens, icons from branding). */
export function buildManifest(cfg: ShopConfig, origin: string, shopParam?: string | null): WebManifest {
  const lang = cfg.i18n.defaultLanguage;
  const name = localize(cfg.name, lang);
  const shortName = name.length <= 12 ? name : name.split(/\s+/)[0].slice(0, 12) || name.slice(0, 12);
  const icons: WebManifest['icons'] = [];
  for (const src of [cfg.branding.logoUrl, cfg.branding.faviconUrl]) {
    const abs = absoluteUrl(origin, src);
    if (!abs || icons.some((i) => i.src === abs)) continue;
    const type = iconType(abs);
    icons.push({ src: abs, sizes: type === 'image/svg+xml' ? 'any' : '512x512', ...(type ? { type } : {}), purpose: 'any' });
  }
  return {
    name,
    short_name: shortName,
    description: localize(cfg.tagline, lang),
    lang,
    start_url: withShopParam('/', shopParam),
    scope: '/',
    display: 'standalone',
    theme_color: cfg.theme.colors.primary,
    background_color: cfg.theme.colors.background,
    icons,
  };
}

// ---------------------------------------------------------------------------------------------
// Catalogue for the sitemap (anon key, RLS-respecting), cached per shop.

type Fetch = (input: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

const cache = new Map<string, { at: number; value: SitemapData }>();
const PAGE = 1000;

async function restRows(url: string, anonKey: string, path: string, fetchFn: Fetch): Promise<Array<{ slug: string; updated_at: string | null }>> {
  const res = await fetchFn(`${url.replace(/\/$/, '')}/rest/v1/${path}`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Supabase REST ${res.status} for ${path.split('?')[0]}`);
  const rows = await res.json();
  return Array.isArray(rows) ? (rows as Array<{ slug: string; updated_at: string | null }>) : [];
}

/**
 * Active categories and products of one shop, and its published policy pages (a failure to read
 * the pages — e.g. before the post-purchase migration — just leaves them out). `shopId` null (file config mode, no database)
 * → empty lists, so the sitemap still lists home and the product list.
 */
export async function loadSitemapData(
  opts: { supabaseUrl: string; anonKey: string; shopId: string | null },
  fetchFn: Fetch = fetch as unknown as Fetch,
  now = Date.now(),
): Promise<SitemapData> {
  const { supabaseUrl, anonKey, shopId } = opts;
  if (!shopId || !supabaseUrl || !anonKey || !/^[0-9a-f-]{36}$/i.test(shopId)) return { categories: [], products: [], pages: [] };
  const hit = cache.get(shopId);
  if (hit && now - hit.at < SITEMAP_TTL_MS) return hit.value;
  const id = encodeURIComponent(shopId);
  // PostgREST caps each response (max_rows = 1000), so page through with offset.
  const all = async (base: string) => {
    const rows: Array<{ slug: string; updated_at: string | null }> = [];
    for (let offset = 0; offset < SITEMAP_MAX_URLS; offset += PAGE) {
      const page = await restRows(supabaseUrl, anonKey, `${base}&limit=${PAGE}&offset=${offset}`, fetchFn);
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    return rows;
  };
  const [categories, products, pages] = await Promise.all([
    all(`categories?select=slug,updated_at&shop_id=eq.${id}&is_active=eq.true&order=sort_order.asc,slug.asc`),
    all(`products?select=slug,updated_at&shop_id=eq.${id}&is_active=eq.true&order=updated_at.desc,slug.asc`),
    restRows(supabaseUrl, anonKey, `shop_pages?select=slug,updated_at&shop_id=eq.${id}&is_published=eq.true&order=slug.asc&limit=20`, fetchFn).catch(
      () => [] as Array<{ slug: string; updated_at: string | null }>,
    ),
  ]);
  const value: SitemapData = {
    categories: categories.map((r) => ({ slug: r.slug, updatedAt: r.updated_at })),
    products: products.map((r) => ({ slug: r.slug, updatedAt: r.updated_at })),
    pages: pages.map((r) => ({ slug: r.slug, updatedAt: r.updated_at })),
  };
  cache.set(shopId, { at: now, value });
  return value;
}

/** Test helper. */
export function clearSitemapCache(): void {
  cache.clear();
}
