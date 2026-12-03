/**
 * SERVER-ONLY helpers that read public shop data over Supabase's REST API with the
 * anon key (RLS applies: only ACTIVE shops are visible). Results are cached in
 * memory for a short TTL so SSR doesn't hit the database on every request.
 * Used by server.ts (domain lookup) and SupabaseShopConfigSource.
 */
import { parseShopConfig } from './shop-config.schema';
import type { LoadedShop, ShopConfigSource } from './shop-config-source';
import { isValidShopSlug } from './shop-resolver';

const TTL_MS = 60_000;
type Entry<T> = { at: number; value: T };
const shopCache = new Map<string, Entry<LoadedShop | null>>();
const domainCache = new Map<string, Entry<string | null>>();

function cached<T>(cache: Map<string, Entry<T>>, key: string): T | undefined {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  return undefined;
}

async function rest<T>(url: string, anonKey: string, path: string): Promise<T> {
  const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/${path}`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Supabase REST ${res.status} for ${path.split('?')[0]}`);
  return (await res.json()) as T;
}

export class SupabaseShopConfigSource implements ShopConfigSource {
  constructor(
    private readonly url: string,
    private readonly anonKey: string,
  ) {}

  async load(slug: string): Promise<LoadedShop | null> {
    if (!isValidShopSlug(slug)) return null;
    const hit = cached(shopCache, slug);
    if (hit !== undefined) return hit;

    const rows = await rest<Array<{ id: string; config: unknown }>>(
      this.url,
      this.anonKey,
      `shops?select=id,config&status=eq.active&slug=eq.${encodeURIComponent(slug)}&limit=1`,
    );
    // parseShopConfig throws on an invalid config — never serve half a shop.
    const value = rows[0] ? { id: rows[0].id, config: parseShopConfig(rows[0].config) } : null;
    shopCache.set(slug, { at: Date.now(), value });
    return value;
  }
}

/** Shared mode: which shop owns this host according to the shop_domains table? */
export async function lookupShopByDomain(url: string, anonKey: string, host: string): Promise<string | null> {
  if (!host || !url || !anonKey) return null;
  const hit = cached(domainCache, host);
  if (hit !== undefined) return hit;

  const rows = await rest<Array<{ shops: { slug: string } | null }>>(
    url,
    anonKey,
    `shop_domains?select=shops(slug)&domain=eq.${encodeURIComponent(host)}&limit=1`,
  );
  const slug = rows[0]?.shops?.slug;
  const value = isValidShopSlug(slug) ? slug : null;
  domainCache.set(host, { at: Date.now(), value });
  return value;
}

/** Test helper. */
export function clearSupabaseRestCache(): void {
  shopCache.clear();
  domainCache.clear();
}
