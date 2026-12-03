import { InjectionToken } from '@angular/core';
import type { ShopConfig } from './shop-config.model';

/** A resolved shop: its database id (null when loaded from a file) and validated config. */
export interface LoadedShop {
  id: string | null;
  config: ShopConfig;
}

/**
 * Where shop configs come from. Provided ONLY in the server app config, so the
 * browser never downloads other shops' configs (or the zod validator) — the
 * browser receives the one resolved shop through TransferState.
 *
 * Implementations MUST validate with parseShopConfig() before returning.
 *  • FileShopConfigSource      — src/shops/*.json            (ANGADI_CONFIG_SOURCE=file)
 *  • SupabaseShopConfigSource  — the `shops` table, cached   (ANGADI_CONFIG_SOURCE=database)
 */
export interface ShopConfigSource {
  /** Returns the shop for `slug`, null if no such active shop; throws if its config is invalid. */
  load(slug: string): Promise<LoadedShop | null>;
}

export const SHOP_CONFIG_SOURCE = new InjectionToken<ShopConfigSource>('SHOP_CONFIG_SOURCE');
