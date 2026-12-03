/**
 * The Layout Layer's view of the current shop ("tenant"), in the shape the
 * Layout Layer spec defines. It is NOT a second source of truth: it is computed
 * from the validated per-shop config (ShopConfig, PROJECT_GUIDE.md §5) by the pure
 * `toTenantConfig()` below. Change a shop by changing its config — never here.
 *
 * Browser-safe: imports types only (no zod).
 */
import type { Language, ShopConfig } from '../config/shop-config.model';
import { localize } from '../config/shop-config.model';

/** Storefront skins. Kept in sync with LAYOUT_PRESETS in shop-config.schema.ts (a test checks it). */
export const LAYOUT_PRESET_IDS = [
  'classic-retail', // A
  'modern-editorial', // B
  'compact-catalog', // C
  'single-product-d2c', // D
  'subscription-service', // E
  'hyperlocal-quick-commerce', // F
] as const;

export type LayoutPreset = ShopConfig['layout']['preset'];

/** Prototype letter for each preset (used by the demo switcher and docs). */
export const PRESET_LETTER: Record<LayoutPreset, 'A' | 'B' | 'C' | 'D' | 'E' | 'F'> = {
  'classic-retail': 'A',
  'modern-editorial': 'B',
  'compact-catalog': 'C',
  'single-product-d2c': 'D',
  'subscription-service': 'E',
  'hyperlocal-quick-commerce': 'F',
};

export interface TenantTokens {
  primary: string;
  accent: string;
  surface: string;
  background: string;
  font_heading: string;
  font_body: string;
  radius_card: string;
  radius_btn: string;
}

export interface TenantFeatures {
  enable_reviews: boolean;
  enable_wishlist: boolean;
  enable_bulk_quote: boolean;
  enable_delivery_zone_check: boolean;
}

export interface TenantConfig {
  /** Shop database id (null when configs come from files: ANGADI_CONFIG_SOURCE=file). */
  tenant_id: string | null;
  slug: string;
  /** Shop name in the current language. */
  brand_name: string;
  /** Tagline in the current language. */
  tagline: string;
  logo_url: string;
  layout_preset: LayoutPreset;
  tokens: TenantTokens;
  features: TenantFeatures;
}

/** Pure adapter: validated shop config → TenantConfig for the given language. */
export function toTenantConfig(config: ShopConfig, id: string | null, lang: Language): TenantConfig {
  const t = config.theme;
  return {
    tenant_id: id,
    slug: config.slug,
    brand_name: localize(config.name, lang),
    tagline: localize(config.tagline, lang),
    logo_url: config.branding.logoUrl,
    layout_preset: config.layout.preset,
    tokens: {
      primary: t.colors.primary,
      accent: t.colors.accent,
      surface: t.colors.surface,
      background: t.colors.background,
      font_heading: t.fonts.heading,
      font_body: t.fonts.body,
      radius_card: t.radius,
      radius_btn: t.buttonRadius ?? t.radius,
    },
    features: {
      enable_reviews: config.features.reviews,
      enable_wishlist: config.features.wishlist,
      enable_bulk_quote: config.features.bulkQuote,
      enable_delivery_zone_check: config.features.deliveryZoneCheck,
    },
  };
}
