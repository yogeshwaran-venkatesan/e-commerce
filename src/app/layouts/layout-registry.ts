/**
 * Preset registry — the ONE map from a shop's `layout.preset` to the components
 * that render it (PROJECT_GUIDE.md §5a "How to add a layout preset").
 *
 * Each entry lazily imports a skin bundle, so a shop only downloads its own
 * layout. Presets whose skin is not built yet use the neutral `base` skin, so
 * every shop always renders real data. Adding a layout = create
 * src/app/layouts/<preset>/index.ts exporting a LayoutSkin, then point its
 * entry here. No other file changes.
 */
import type { Type } from '@angular/core';
import type { LayoutPreset } from '../core/tenant/tenant-config';

export interface LayoutSkin {
  /** 'base' or the preset id — used for debugging/analytics only. */
  id: string;
  header: Type<unknown>;
  footer: Type<unknown>;
  home: Type<unknown>;
  list: Type<unknown>;
  detail: Type<unknown>;
  /** Products per list page, chosen to fill this skin's grid (e.g. 4-col → 24, 5-col → 25). */
  listPageSize: number;
  /**
   * The detail page also needs the product list (Layout F keeps the list visible,
   * dimmed, behind its modifier drawer). The detail route then loads both.
   */
  detailLoadsList?: boolean;
  /**
   * This skin's product card (input `product: ProductSummary`), used by shared pages such as
   * the wishlist so they look like the rest of the shop. Falls back to the base card.
   */
  card?: Type<unknown>;
  /**
   * The home page opens with a hero: the shell then shows the shop's `strip` banners as a
   * thin promo bar above the header on home (when there are any).
   */
  heroHome?: boolean;
}

export type SkinLoader = () => Promise<LayoutSkin>;

const base: SkinLoader = () => import('./base').then((m) => m.baseSkin);

export const LAYOUT_REGISTRY: Record<LayoutPreset, SkinLoader> = {
  'classic-retail': () => import('./classic-retail').then((m) => m.aSkin), // A
  'modern-editorial': () => import('./modern-editorial').then((m) => m.bSkin), // B
  'compact-catalog': () => import('./compact-catalog').then((m) => m.cSkin), // C
  'single-product-d2c': () => import('./single-product-d2c').then((m) => m.dSkin), // D
  'subscription-service': () => import('./subscription-service').then((m) => m.eSkin), // E
  'hyperlocal-quick-commerce': () => import('./hyperlocal-quick-commerce').then((m) => m.fSkin), // F
};

export function loadSkin(preset: LayoutPreset | null | undefined): Promise<LayoutSkin> {
  const loader = (preset && Object.prototype.hasOwnProperty.call(LAYOUT_REGISTRY, preset) ? LAYOUT_REGISTRY[preset] : null) ?? base;
  return loader();
}
