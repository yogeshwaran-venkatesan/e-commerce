/**
 * Pure helpers for choosing a product variant from option buttons
 * (size / colour / storage …). Shared by every skin's product page.
 */
import type { Product, ProductVariant } from '../models/catalog';

export type OptionSelection = Record<string, string>;

/** Start from the first in-stock variant (else the first one). */
export function initialSelection(product: Pick<Product, 'variants'>): OptionSelection {
  const v = product.variants.find((x) => x.stock.status !== 'out_of_stock') ?? product.variants[0];
  return v ? { ...v.options } : {};
}

/** The variant whose options exactly match the selection, or null. */
export function findVariant(variants: readonly ProductVariant[], selection: OptionSelection): ProductVariant | null {
  return (
    variants.find((v) => {
      const keys = Object.keys(v.options);
      return keys.length === Object.keys(selection).length && keys.every((k) => v.options[k] === selection[k]);
    }) ?? null
  );
}

/**
 * Change one option. If the exact combination does not exist, keep the new value
 * and adopt the closest existing variant that has it (so the UI never lands on
 * an impossible combination).
 */
export function selectOption(variants: readonly ProductVariant[], selection: OptionSelection, name: string, value: string): OptionSelection {
  const next = { ...selection, [name]: value };
  if (findVariant(variants, next)) return next;
  const candidates = variants.filter((v) => v.options[name] === value);
  const best =
    candidates.find((v) => v.stock.status !== 'out_of_stock') ??
    candidates[0];
  return best ? { ...best.options } : selection;
}

/** Whether choosing `value` for `name` (keeping the other choices) leads to a buyable variant. */
export function isOptionAvailable(variants: readonly ProductVariant[], selection: OptionSelection, name: string, value: string): boolean {
  const exact = findVariant(variants, { ...selection, [name]: value });
  if (exact) return exact.stock.status !== 'out_of_stock';
  return variants.some((v) => v.options[name] === value && v.stock.status !== 'out_of_stock');
}
