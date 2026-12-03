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
}

export type SkinLoader = () => Promise<LayoutSkin>;

const base: SkinLoader = () => import('./base').then((m) => m.baseSkin);

export const LAYOUT_REGISTRY: Record<LayoutPreset, SkinLoader> = {
  'classic-retail': base, // A — Step 2
  'compact-catalog': base, // C — Step 3
  'hyperlocal-quick-commerce': base, // F — Step 4
  'modern-editorial': base, // B — Step 5
  'single-product-d2c': base, // D — Step 6
  'subscription-service': base, // E — Step 7
};

export function loadSkin(preset: LayoutPreset | null | undefined): Promise<LayoutSkin> {
  const loader = (preset && Object.prototype.hasOwnProperty.call(LAYOUT_REGISTRY, preset) ? LAYOUT_REGISTRY[preset] : null) ?? base;
  return loader();
}
