/**
 * File-based shop config registry (server-only — imported from
 * app.config.server.ts). Each entry lazily imports one JSON file so a request
 * only loads the shop it needs.
 *
 * To add a shop in file mode: create src/shops/<slug>.json (validated by
 * src/app/core/config/shop-config.schema.ts), add one line below, and put its
 * assets in public/shops/<slug>/. In database mode (Batch 1+) configs live in
 * the `shops` table instead and this file is only used for seed data.
 */
import type { LoadedShop, ShopConfigSource } from '../app/core/config/shop-config-source';
import { parseShopConfig } from '../app/core/config/shop-config.schema';

const registry: Record<string, () => Promise<{ default: unknown }>> = {
  'kaveri-silks': () => import('./kaveri-silks.json'),
  'thottam-fresh': () => import('./thottam-fresh.json'),
  // Layout Layer demo brands (one per storefront preset).
  'meridian-mart': () => import('./meridian-mart.json'),
  greenbasket: () => import('./greenbasket.json'),
  quickbite: () => import('./quickbite.json'),
  'maison-noir': () => import('./maison-noir.json'),
  brewhaus: () => import('./brewhaus.json'),
  cratecraft: () => import('./cratecraft.json'),
};

export const SAMPLE_SHOP_SLUGS = Object.keys(registry);

export class FileShopConfigSource implements ShopConfigSource {
  async load(slug: string): Promise<LoadedShop | null> {
    const loader = Object.prototype.hasOwnProperty.call(registry, slug) ? registry[slug] : undefined;
    // File mode has no database id: catalog/cart/order services need ANGADI_CONFIG_SOURCE=database.
    return loader ? { id: null, config: parseShopConfig((await loader()).default) } : null;
  }
}
