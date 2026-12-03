/**
 * Resolves WHICH shop a request belongs to. Pure function (no Angular, no Node
 * APIs) so it is unit-tested and reusable from server.ts and Edge Functions.
 *
 * Separate mode: always ANGADI_SHOP_ID.
 * Shared mode, in priority order:
 *   1. Exact host match in ANGADI_DOMAIN_MAP ({"shop.example.com":"kaveri-silks"})
 *   2. The `shop_domains` table (database config mode; looked up by server.ts)
 *   3. Subdomain of ANGADI_BASE_DOMAIN (kaveri-silks.angadi.example → kaveri-silks)
 *   4. Demo override (?shop=slug or angadi_shop cookie) — only if ANGADI_ALLOW_SHOP_OVERRIDE=true
 *   5. ANGADI_DEFAULT_SHOP_ID
 */

export type TenancyMode = 'separate' | 'shared';

export interface ShopResolverEnv {
  ANGADI_TENANCY_MODE?: string;
  ANGADI_SHOP_ID?: string;
  ANGADI_DOMAIN_MAP?: string;
  ANGADI_BASE_DOMAIN?: string;
  ANGADI_DEFAULT_SHOP_ID?: string;
  ANGADI_ALLOW_SHOP_OVERRIDE?: string;
}

export interface ShopResolveInput {
  /** Host header, may include a port. */
  host: string | null | undefined;
  /** Value of ?shop= on the request URL, if any. */
  queryShop?: string | null;
  /** Value of the angadi_shop cookie, if any. */
  cookieShop?: string | null;
  /** Shared mode: the shop that owns this host in the shop_domains table (looked up by server.ts). */
  dbDomainSlug?: string | null;
  env: ShopResolverEnv;
}

export type ShopResolveSource = 'env' | 'domain-map' | 'domain-db' | 'subdomain' | 'override' | 'default';

export interface ShopResolveResult {
  slug: string;
  source: ShopResolveSource;
}

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])$/;

export function isValidShopSlug(value: unknown): value is string {
  return typeof value === 'string' && SLUG.test(value);
}

export function getTenancyMode(env: ShopResolverEnv): TenancyMode {
  const mode = (env.ANGADI_TENANCY_MODE ?? 'separate').trim().toLowerCase();
  if (mode !== 'separate' && mode !== 'shared') {
    throw new Error(`ANGADI_TENANCY_MODE must be "separate" or "shared" (got "${mode}")`);
  }
  return mode;
}

/** Lowercase, strip port and trailing dot. Returns '' for missing/garbage hosts. */
export function normalizeHost(host: string | null | undefined): string {
  if (!host) return '';
  const h = host.trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  return /^[a-z0-9.-]{1,253}$/.test(h) ? h : '';
}

/** Parses ANGADI_DOMAIN_MAP; invalid entries are rejected loudly (misconfig must not silently serve the wrong shop). */
export function parseDomainMap(raw: string | undefined): Record<string, string> {
  if (!raw || !raw.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('ANGADI_DOMAIN_MAP must be a JSON object like {"shop.example.com":"shop-slug"}');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('ANGADI_DOMAIN_MAP must be a JSON object');
  }
  const map: Record<string, string> = {};
  for (const [domain, slug] of Object.entries(parsed as Record<string, unknown>)) {
    const host = normalizeHost(domain);
    if (!host || !isValidShopSlug(slug)) {
      throw new Error(`ANGADI_DOMAIN_MAP has an invalid entry: "${domain}" → ${JSON.stringify(slug)}`);
    }
    map[host] = slug;
  }
  return map;
}

export function resolveShop(input: ShopResolveInput): ShopResolveResult | null {
  const { env } = input;
  const mode = getTenancyMode(env);

  if (mode === 'separate') {
    const slug = env.ANGADI_SHOP_ID?.trim();
    if (!isValidShopSlug(slug)) {
      throw new Error('Separate mode requires ANGADI_SHOP_ID to be set to a valid shop slug');
    }
    return { slug, source: 'env' };
  }

  const host = normalizeHost(input.host);

  const mapped = parseDomainMap(env.ANGADI_DOMAIN_MAP)[host];
  if (mapped) return { slug: mapped, source: 'domain-map' };

  if (isValidShopSlug(input.dbDomainSlug)) return { slug: input.dbDomainSlug, source: 'domain-db' };

  const base = normalizeHost(env.ANGADI_BASE_DOMAIN);
  if (base && host.endsWith(`.${base}`)) {
    const sub = host.slice(0, -(base.length + 1));
    if (isValidShopSlug(sub)) return { slug: sub, source: 'subdomain' };
  }

  if (env.ANGADI_ALLOW_SHOP_OVERRIDE === 'true') {
    if (isValidShopSlug(input.queryShop)) return { slug: input.queryShop, source: 'override' };
    if (isValidShopSlug(input.cookieShop)) return { slug: input.cookieShop, source: 'override' };
  }

  const fallback = env.ANGADI_DEFAULT_SHOP_ID?.trim();
  if (isValidShopSlug(fallback)) return { slug: fallback, source: 'default' };

  return null;
}
