/**
 * Browser-safe types for the per-shop config. Types only — derived from the
 * zod schema so they can never drift from validation. `import type` keeps zod
 * out of the browser bundle.
 */
import type { ShopConfigShape, SUPPORTED_LANGUAGES } from './shop-config.schema';

export type ShopConfig = ShopConfigShape;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];
export type LocalizedText = ShopConfig['name'];
export type ShippingOption = ShopConfig['shipping']['options'][number];

/** Runtime list (duplicated from the schema to avoid importing zod in the browser). */
export const LANGUAGES: readonly Language[] = ['en', 'ta', 'ml'];

/** Pick the value for `lang`, falling back to English. */
export function localize(text: LocalizedText | undefined, lang: Language): string {
  if (!text) return '';
  return text[lang] || text.en;
}
