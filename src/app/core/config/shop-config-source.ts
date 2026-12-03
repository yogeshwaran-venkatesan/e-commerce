import { InjectionToken } from '@angular/core';
import type { ShopConfig } from './shop-config.model';

/**
 * Where shop configs come from. Provided ONLY in the server app config, so the
 * browser never downloads other shops' configs (or the zod validator) — the
 * browser receives the one resolved config through TransferState.
 *
 * Implementations MUST validate with parseShopConfig() before returning.
 *
 * Batch 0: FileShopConfigSource (src/shops/*.json).
 * Batch 1: a Supabase-backed source reading the `shops` table is added and
 *          selected with ANGADI_CONFIG_SOURCE=database.
 */
export interface ShopConfigSource {
  /** Returns the validated config for `slug`, null if no such shop; throws if the config is invalid. */
  load(slug: string): Promise<ShopConfig | null>;
}

export const SHOP_CONFIG_SOURCE = new InjectionToken<ShopConfigSource>('SHOP_CONFIG_SOURCE');
